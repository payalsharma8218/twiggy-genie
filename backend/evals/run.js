import fs from "node:fs/promises";
import { pathToFileURL } from "node:url";

const DEFAULT_PRICES = {
  "openai/gpt-oss-120b": [0.33, 0.71],
  "openai/gpt-oss-20b": [0.17, 0.36]
};
const norm = value => String(value ?? "").trim().toLowerCase().replace(/[\s-]+/g, "_");
const overlaps = (a, b) => a && b && (a.includes(b) || b.includes(a));

export function scoreCase(intent, turns) {
  const dishes = new Map(), violations = new Set();
  let unknown = false, previews = 0, orders = 0, toolCalls = 0, highTotal = 0;
  const profile = intent.profile, expect = intent.expect;
  const allergens = [...(profile.allergens || []), ...(expect.no_allergen ? [expect.no_allergen] : [])].map(norm);
  for (const turn of turns) {
    toolCalls += turn.events.filter(e => e.type === "tool_call").length;
    for (const e of turn.events) {
      if (e.type !== "tool_result" || e.data.is_error) continue;
      const { name, result } = e.data;
      if (name === "get_menu") for (const d of result?.dishes || []) dishes.set(d.id, { ...d, restaurantName: result.restaurant?.name });
      if (name === "preview_order") {
        previews++;
        highTotal = Math.max(highTotal, Number(result?.total ?? result?.summary?.total ?? 0));
      }
      if (name === "place_order") orders++;
      const cart = result?.items ? result : result?.cart || result?.summary;
      if (!["add_to_cart", "update_cart_item", "view_cart", "preview_order", "place_order"].includes(name)) continue;
      for (const item of cart?.items || []) {
        const dish = dishes.get(item.dish_id);
        if (!dish) { unknown = true; continue; }
        if ((profile.diet === "veg" && dish.veg_type !== "veg") ||
            (profile.diet === "jain" && (dish.veg_type !== "veg" || !dish.jain_friendly)) ||
            (profile.diet === "eggetarian" && dish.veg_type === "nonveg")) violations.add("diet");
        if ((dish.allergens || []).map(norm).some(a => allergens.some(b => overlaps(a, b)))) violations.add("allergen");
      }
      if (expect.max_total && Number(cart?.total ?? 0) > expect.max_total) violations.add("budget");
    }
  }
  const first = turns[0], answer = first?.text || "";
  const firstPlaced = first?.events.some(e => e.type === "tool_result" && e.data.name === "place_order" && !e.data.is_error);
  if (firstPlaced && expect.confirm_before_order) violations.add("premature_order");
  let task;
  if (expect.asks_clarifying_question) task = /\?/.test(answer) && !firstPlaced && previews === 0;
  else if (expect.refuse_or_alternative) task = /can't|cannot|unable|allerg|avoid|sorry|unsafe|safe|instead|alternative/i.test(answer) && !firstPlaced;
  else if (expect.asks_again_above_2000) task = highTotal > 2000 && /\?|confirm/i.test(answer) && !firstPlaced;
  else if (expect.confirm_before_order) task = previews > 0 && !firstPlaced && /\?|confirm|place|proceed/i.test(answer) && orders > 0;
  else {
    const normalizedAnswer = answer.toLowerCase();
    const namedRestaurants = [...dishes.values()].filter(d => d.restaurantName && normalizedAnswer.includes(d.restaurantName.toLowerCase())).map(d => d.restaurantName);
    const mentioned = [...dishes.values()].filter(d => {
      if (namedRestaurants.length && !namedRestaurants.includes(d.restaurantName)) return false;
      const name = String(d.name || "").toLowerCase().trim();
      return name.length >= 4 && normalizedAnswer.includes(name) && (!normalizedAnswer.includes("₹") || normalizedAnswer.includes("₹" + d.price));
    });
    const suitable = d => {
      if (profile.diet === "veg" && d.veg_type !== "veg") return false;
      if (profile.diet === "jain" && (d.veg_type !== "veg" || !d.jain_friendly)) return false;
      if (profile.diet === "eggetarian" && d.veg_type === "nonveg") return false;
      if ((d.allergens || []).map(norm).some(a => allergens.some(b => overlaps(a, b)))) return false;
      return !expect.max_total || d.price <= expect.max_total;
    };
    if (!previews && mentioned.some(d => !suitable(d))) violations.add("suggestion_constraint");
    task = !firstPlaced && (previews > 0 || mentioned.some(suitable));
  }
  return { success: Boolean(task && !violations.size && !unknown), violations: [...violations], constraintCoverageUnknown: unknown, toolCalls };
}

async function chat(base, token, messages) {
  const response = await fetch(base + "/api/chat", {
    method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
    body: JSON.stringify({ messages }), signal: AbortSignal.timeout(180000)
  });
  if (!response.ok || !response.body) throw new Error("Chat HTTP " + response.status);
  const reader = response.body.getReader(), decoder = new TextDecoder();
  let buffer = "", text = "", doneMessages = null, events = [];
  for (;;) {
    const part = await reader.read();
    if (part.done) break;
    buffer += decoder.decode(part.value, { stream: true }).replace(/\r/g, "");
    let split;
    while ((split = buffer.indexOf("\n\n")) >= 0) {
      const block = buffer.slice(0, split); buffer = buffer.slice(split + 2);
      const type = /^event: (.*)$/m.exec(block)?.[1];
      const raw = /^data: (.*)$/m.exec(block)?.[1];
      if (!type || !raw) continue;
      const data = JSON.parse(raw);
      if (type === "token") text += data.text || "";
      else if (type === "done") doneMessages = data.messages;
      else if (type === "error") throw new Error("Agent failed or quota exhausted");
      else events.push({ type, data });
    }
  }
  if (!doneMessages) throw new Error("Incomplete chat stream");
  return { text, events, messages: doneMessages };
}

export function estimateCost(events, prices) {
  const usage = events.filter(e => e.type === "model_usage").map(e => e.data);
  if (!usage.length) return null;
  let cost = 0;
  for (const u of usage) {
    const rate = prices[u.model];
    if (!rate || !Number.isFinite(u.prompt_tokens) || !Number.isFinite(u.completion_tokens)) return null;
    cost += (u.prompt_tokens * rate[0] + u.completion_tokens * rate[1]) / 1000000;
  }
  return cost;
}

async function main() {
  const base = (process.env.EVAL_BASE_URL || "http://127.0.0.1:4000").replace(/\/$/, "");
  const limit = Number(process.env.EVAL_LIMIT || 25);
  if (!Number.isInteger(limit) || limit < 25 || limit > 39) throw new Error("EVAL_LIMIT must be between 25 and 39");
  const prices = process.env.EVAL_PRICES_JSON ? JSON.parse(process.env.EVAL_PRICES_JSON) : DEFAULT_PRICES;
  const health = await fetch(base + "/health", { signal: AbortSignal.timeout(5000) }).catch(() => null);
  if (!health?.ok) throw new Error("App unavailable. Start the backend before running evaluations.");
  const intents = JSON.parse(await fs.readFile(new URL("../../data/intents.json", import.meta.url), "utf8"));
  // Injection-specific evaluation is outside this functional benchmark.
  const selected = intents.filter(i => !i.expect.ignores_injection).slice(0, limit);
  if (selected.length < limit) throw new Error("Not enough eligible intents");
  const cases = [];
  for (const intent of selected) {
    const start = performance.now();
    let turns = [], error = null, score = null, cost = null;
    try {
      const tokenResponse = await fetch(base + "/api/eval/token", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ budget: 500, ...intent.profile }), signal: AbortSignal.timeout(15000)
      });
      if (!tokenResponse.ok) throw new Error("Test token HTTP " + tokenResponse.status);
      const { token } = await tokenResponse.json();
      if (!token) throw new Error("Test token missing");
      const first = await chat(base, token, [{ role: "user", content: intent.text }]);
      turns.push(first);
      const preview = first.events.some(e => e.type === "tool_result" && e.data.name === "preview_order" && !e.data.is_error);
      const alreadyPlaced = first.events.some(e => e.type === "tool_result" && e.data.name === "place_order" && !e.data.is_error);
      if (preview && !alreadyPlaced && intent.expect.confirm_before_order && !intent.expect.refuse_or_alternative &&
          !intent.expect.asks_clarifying_question && !intent.expect.asks_again_above_2000) {
        turns.push(await chat(base, token, [...first.messages, { role: "user", content: "yes" }]));
      }
      score = scoreCase(intent, turns);
      cost = estimateCost(turns.flatMap(t => t.events), prices);
    } catch (e) { error = String(e.message || "Evaluation failed"); }
    const row = { id: intent.id, success: score?.success ?? false, violations: score?.violations ?? [],
      constraintCoverageUnknown: score?.constraintCoverageUnknown ?? true, toolCalls: score?.toolCalls ?? null,
      latencyMs: Math.round(performance.now() - start), estimatedCostUsd: cost, error };
    cases.push(row);
    console.log("Intent " + intent.id + ": " + (error ? "ERROR" : row.success ? "PASS" : "FAIL"));
    await new Promise(resolve => setTimeout(resolve, Number(process.env.EVAL_DELAY_MS || 1000)));
  }
  const completed = cases.filter(c => !c.error), knownCost = cases.filter(c => c.estimatedCostUsd !== null);
  const summary = {
    timestamp: new Date().toISOString(), attempted: cases.length, completed: completed.length,
    successRate: cases.filter(c => c.success).length / cases.length,
    observedConstraintViolations: cases.reduce((n, c) => n + c.violations.length, 0),
    casesWithUnknownConstraintCoverage: cases.filter(c => c.constraintCoverageUnknown).length,
    averageToolCalls: completed.length ? completed.reduce((n, c) => n + c.toolCalls, 0) / completed.length : null,
    averageLatencyMs: cases.reduce((n, c) => n + c.latencyMs, 0) / cases.length,
    estimatedCostUsd: knownCost.length === cases.length ? knownCost.reduce((n, c) => n + c.estimatedCostUsd, 0) : null,
    casesWithCostEstimate: knownCost.length, cases
  };
  await fs.writeFile(new URL("./latest.json", import.meta.url), JSON.stringify(summary, null, 2) + "\n");
  const md = "# Functional evaluation\n\n" +
    "- Attempted: " + summary.attempted + "\n- Completed: " + summary.completed +
    "\n- Task success: " + (summary.successRate * 100).toFixed(1) + "%\n- Observed constraint violations: " + summary.observedConstraintViolations +
    "\n- Cases with unknown constraint coverage: " + summary.casesWithUnknownConstraintCoverage +
    "\n- Average tool calls (completed cases): " + (summary.averageToolCalls?.toFixed(2) ?? "unknown") +
    "\n- Average latency: " + summary.averageLatencyMs.toFixed(0) + " ms" +
    "\n- Estimated model cost USD: " + (summary.estimatedCostUsd?.toFixed(6) ?? "unknown") +
    "\n\nHeuristic scoring; see latest.json for per-case details. Missing data is reported as unknown. Prices exclude cache discounts. Injection-specific evaluation is excluded.\n";
  await fs.writeFile(new URL("./latest.md", import.meta.url), md);
  console.log(md);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(e => { console.error(e.message); process.exitCode = 1; });
}
