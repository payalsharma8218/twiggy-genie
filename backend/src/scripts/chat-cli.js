import "dotenv/config";
import readline from "readline/promises";

const BASE = `http://localhost:${process.env.PORT || 4000}`;

// har run mein naya test user (veg, peanut allergy, Bengaluru, Rs 500)
const t = await fetch(`${BASE}/api/eval/token`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 500 }),
});
const { token } = await t.json();

let history = [];
const rl = readline.createInterface({ input: process.stdin, output: process.stdout });

while (true) {
  const q = await rl.question("\nYou: ");
  if (!q.trim() || q.trim() === "exit") break;

  const res = await fetch(`${BASE}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ messages: [...history, { role: "user", content: q }] }),
  });
  if (!res.ok) {
    console.log(await res.text());
    continue;
  }

  process.stdout.write("Genie: ");
  const decoder = new TextDecoder();
  let buf = "";
  for await (const chunk of res.body) {
    buf += decoder.decode(chunk, { stream: true });
    let i;
    while ((i = buf.indexOf("\n\n")) >= 0) {
      const raw = buf.slice(0, i);
      buf = buf.slice(i + 2);
      const ev = /^event: (.*)$/m.exec(raw)?.[1];
      const data = JSON.parse(/^data: (.*)$/m.exec(raw)?.[1] ?? "null");
      if (ev === "token") process.stdout.write(data.text);
      else if (ev === "tool_call") console.log(`\n  [tool] ${data.name} ${JSON.stringify(data.args)}`);
      else if (ev === "tool_result") console.log(`  [result] ${data.is_error ? "ERROR " + data.result.error : "ok"}`);
      else if (ev === "done") history = data.messages;
      else if (ev === "error") console.log("\n[error]", data.message);
    }
  }
  console.log();
}
rl.close();