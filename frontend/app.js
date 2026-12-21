const el = id => document.getElementById(id);
let token = "", history = [], signup = false, busy = false;
const headers = () => ({ "Content-Type": "application/json", Authorization: "Bearer " + token });
function node(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
}
function message(role, text) {
  const n = node("div", "bubble " + role, text);
  el("messages").append(n);
  el("messages").scrollTop = el("messages").scrollHeight;
  return n;
}
function renderCart(cart) {
  const root = el("cartContent");
  root.replaceChildren();
  if (!cart?.items?.length) { root.textContent = "Your cart is empty."; return; }
  root.append(node("p", "", cart.restaurant?.name || "Restaurant"));
  for (const item of cart.items) {
    const row = node("div", "cartRow");
    row.append(node("span", "", item.name + " × " + item.quantity), node("strong", "", "₹" + item.line_total));
    root.append(row);
  }
  root.append(node("p", "", "Total ₹" + cart.total));
  if (cart.eta_minutes != null) root.append(node("p", "", "ETA " + cart.eta_minutes + " min"));
}
async function refreshCart() {
  const r = await fetch("/api/cart", { headers: headers() });
  if (r.ok) renderCart(await r.json());
}
el("toggleAuth").onclick = () => {
  signup = !signup; el("signupFields").hidden = !signup;
  el("authSubmit").textContent = signup ? "Create account" : "Sign in";
  el("toggleAuth").textContent = signup ? "Already have an account? Sign in" : "Create an account";
  el("authError").textContent = "";
};
el("authForm").onsubmit = async e => {
  e.preventDefault();
  const form = e.target, f = new FormData(form);
  const body = { email: f.get("email"), password: f.get("password") };
  if (signup) Object.assign(body, { name: f.get("name"), city: f.get("city"), address: f.get("address"), diet: f.get("diet"), allergens: String(f.get("allergens")).split(",").map(s => s.trim()).filter(Boolean), budget: Number(f.get("budget")) });
  try {
    const r = await fetch("/api/auth/" + (signup ? "signup" : "login"), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = await r.json();
    if (!r.ok) throw new Error(data.message || data.error || "Sign in failed");
    token = data.token; history = [];
    el("auth").hidden = true; el("workspace").hidden = false;
    el("account").replaceChildren(node("span", "", data.user.name));
    const out = node("button", "plain", "Sign out");
    out.onclick = () => {
      if (busy) return;
      stopTracking(); drawOrder(null); token = ""; history = []; el("messages").replaceChildren(); el("account").replaceChildren();
      el("workspace").hidden = true; el("auth").hidden = false; form.reset();
    };
    el("account").append(out);
    message("genie", "Hi! What would you like to eat today?");
    await refreshCart();
    await loadLatestOrder().catch(() => {});
  } catch (err) { el("authError").textContent = err.message; }
};
el("chatForm").onsubmit = async e => {
  e.preventDefault();
  const q = el("prompt").value.trim();
  if (!q || busy) return;
  busy = true; el("send").disabled = true; el("prompt").value = "";
  message("user", q);
  let reply = null, done = false;
  try {
    const r = await fetch("/api/chat", { method: "POST", headers: headers(), body: JSON.stringify({ messages: [...history, { role: "user", content: q }] }) });
    if (!r.ok) throw new Error("Chat request failed (" + r.status + ")");
    const reader = r.body.getReader(), decoder = new TextDecoder();
    let buf = "";
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      buf += decoder.decode(part.value, { stream: true });
      let i;
      while ((i = buf.indexOf("\n\n")) >= 0) {
        const block = buf.slice(0, i); buf = buf.slice(i + 2);
        const event = /^event: (.*)$/m.exec(block)?.[1], raw = /^data: (.*)$/m.exec(block)?.[1];
        if (!raw) continue;
        const data = JSON.parse(raw);
        if (event === "token") {
          if (!reply) reply = message("genie", "");
          reply.textContent += data.text;
          el("messages").scrollTop = el("messages").scrollHeight;
        } else if (event === "tool_call") { reply = null; }

        else if (event === "cart") renderCart(data);
        else if (event === "order") startTracking(data);
        else if (event === "done") { history = data.messages; done = true; if (reply) formatReply(reply); }
        else if (event === "error") throw new Error(data.message);
      }
    }
    if (!done) throw new Error("Chat ended early. Check your cart before retrying.");
  } catch (err) { message("genie", err.message); }
  finally { busy = false; el("send").disabled = false; await refreshCart().catch(() => {}); el("prompt").focus(); }
};
function formatReply(element) {
  const value = element.textContent;
  const parts = value.split(/(\*\*[^*]+\*\*)/g);
  element.replaceChildren();
  for (const part of parts) {
    if (part.startsWith("**") && part.endsWith("**")) {
      const strong = document.createElement("strong");
      strong.textContent = part.slice(2, -2);
      element.append(strong);
    } else element.append(document.createTextNode(part.replace(/^[-*] /gm, "• ")));
  }
}
document.querySelectorAll("[data-prompt]").forEach(button => {
  button.addEventListener("click", () => {
    const input = document.getElementById("prompt");
    input.value = button.dataset.prompt;
    input.focus();
  });
});

const orderStages = [
  ["PLACED", "Order placed"],
  ["ACCEPTED", "Accepted"],
  ["PREPARING", "Preparing"],
  ["OUT_FOR_DELIVERY", "Out for delivery"],
  ["DELIVERED", "Delivered"]
];
let trackedId = "", trackerTimer = null, trackingVersion = 0;
function stopTracking() {
  trackingVersion++;
  trackedId = "";
  if (trackerTimer !== null) clearTimeout(trackerTimer);
  trackerTimer = null;
}
function drawOrder(order) {
  const root = el("trackerContent");
  root.replaceChildren();
  if (!order) {
    root.append(node("p", "trackerEmpty", "Your latest order will appear here after you place it."));
    return;
  }
  root.append(node("div", "trackerRestaurant", order.restaurant_name || "Twiggy order"));
  root.append(node("div", "trackerMeta", "Order #" + String(order.id).slice(-6) + " · ₹" + order.total));
  if (order.status === "CANCELLED") {
    root.append(node("p", "trackerCancelled", "Order cancelled"));
    return;
  }
  const current = orderStages.findIndex(([status]) => status === order.status);
  const list = node("ol", "trackerSteps");
  orderStages.forEach(([status, label], index) => {
    const step = node("li", index < current ? "complete" : index === current ? "current" : "");
    if (index === current) step.setAttribute("aria-current", "step");
    step.append(node("span", "stepDot", index < current ? "✓" : String(index + 1)), node("span", "", label));
    list.append(step);
  });
  root.append(list);
  if (order.eta_minutes != null && current < orderStages.length - 1) {
    root.append(node("div", "trackerMeta", "Estimated delivery · " + order.eta_minutes + " min"));
  }
}
function startTracking(order) {
  stopTracking();
  if (!order?.id) { drawOrder(null); return; }
  trackedId = order.id;
  const version = trackingVersion;
  drawOrder(order);
  const finished = status => status === "DELIVERED" || status === "CANCELLED";
  async function poll() {
    if (!token || version !== trackingVersion) return;
    try {
      const response = await fetch("/api/orders/" + encodeURIComponent(trackedId), { headers: headers(), cache: "no-store" });
      if (!response.ok) throw new Error("Tracker unavailable");
      const updated = await response.json();
      if (version !== trackingVersion) return;
      drawOrder(updated);
      if (finished(updated.status)) return;
    } catch {
      if (version !== trackingVersion) return;
      const root = el("trackerContent");
      if (!root.querySelector(".trackerRetry")) root.append(node("p", "trackerRetry", "Updating paused. Retrying shortly."));
    }
    if (version === trackingVersion) trackerTimer = setTimeout(poll, 8000);
  }
  if (!finished(order.status)) trackerTimer = setTimeout(poll, 8000);
}
async function loadLatestOrder() {
  const session = token, version = trackingVersion;
  const response = await fetch("/api/orders", { headers: headers(), cache: "no-store" });
  if (!response.ok || token !== session || version !== trackingVersion) return;
  const data = await response.json();
  if (token !== session || version !== trackingVersion) return;
  startTracking(data.orders?.[0] || null);
}
