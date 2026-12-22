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
    token = data.token; history = []; foodProfile = data.user;
    el("auth").hidden = true; el("workspace").hidden = false;
    el("account").replaceChildren(node("span", "", data.user.name));
    const out = node("button", "plain", "Sign out");
    out.onclick = () => {
      if (busy) return;
      clearMoodFinder(); stopTracking(); drawOrder(null); token = ""; history = []; el("messages").replaceChildren(); el("account").replaceChildren();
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
  beginToolActivity();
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
        } else if (event === "tool_call") { reply = null; recordToolActivity(data.name, data.id, "running"); }

        else if (event === "tool_result") recordToolActivity(data.name, data.id, data.is_error ? "failed" : "done");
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
let trackedId = "", trackerTimer = null, trackingVersion = 0, trackingStream = null;
function stopTracking() {
  trackingVersion++;
  if (trackingStream) { trackingStream.abort(); trackingStream = null; }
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
  const finished = s => s === "DELIVERED" || s === "CANCELLED";
  if (finished(order.status)) return;
  let last = order.status;
  async function connect() {
    if (!token || version !== trackingVersion) return;
    trackingStream = new AbortController();
    try {
      const response = await fetch("/api/orders/" + encodeURIComponent(order.id) + "/events", {
        headers: headers(), signal: trackingStream.signal, cache: "no-store"
      });
      if (!response.ok || !response.body) throw new Error("Tracking unavailable");
      const reader = response.body.getReader(), decoder = new TextDecoder();
      let buf = "";
      while (version === trackingVersion) {
        const part = await reader.read();
        if (part.done) break;
        buf += decoder.decode(part.value, { stream: true });
        let i;
        while ((i = buf.indexOf("\n\n")) >= 0) {
          const block = buf.slice(0, i); buf = buf.slice(i + 2);
          const event = /^event: (.*)$/m.exec(block)?.[1];
          const raw = /^data: (.*)$/m.exec(block)?.[1];
          if (event !== "order_status" || !raw) continue;
          const updated = JSON.parse(raw);
          if (version !== trackingVersion) return;
          drawOrder(updated);
          if (updated.status !== last) {
            last = updated.status;
            const label = orderStages.find(([s]) => s === last)?.[1] || last;
            message("genie", "Order update: " + label + ".");
          }
          if (finished(updated.status)) return;
        }
      }
    } catch {
      if (version !== trackingVersion) return;
    }
    if (version === trackingVersion && !finished(last)) trackerTimer = setTimeout(connect, 8000);
  }
  connect();
}
async function loadLatestOrder() {
  const session = token, version = trackingVersion;
  const response = await fetch("/api/orders", { headers: headers(), cache: "no-store" });
  if (!response.ok || token !== session || version !== trackingVersion) return;
  const data = await response.json();
  if (token !== session || version !== trackingVersion) return;
  startTracking(data.orders?.[0] || null);
}

let foodProfile = null, moodVersion = 0;
const menuCache = new Map();
const moodConfig = {
  spicy: { icon: "🌶️", matches: d => d.spice_level >= 4 },
  budget: { icon: "💰", maxPrice: 200, matches: () => true },
  quick: { icon: "⚡", matches: d => d.eta_minutes <= 35 },
  veg: { icon: "🥬", matches: d => d.veg_type === "veg" }
};
function fitsFoodProfile(dish, profile) {
  if (!profile) return false;
  if (profile.diet === "veg" && dish.veg_type !== "veg") return false;
  if (profile.diet === "jain" && (dish.veg_type !== "veg" || !dish.jain_friendly)) return false;
  if (profile.diet === "eggetarian" && dish.veg_type === "nonveg") return false;
  const norm = s => String(s).trim().toLowerCase().replace(/[\s-]+/g, "_");
  const allergens = (profile.allergens || []).map(norm).filter(Boolean);
  return !(dish.allergens || []).map(norm).some(d => d && allergens.some(a => d.includes(a) || a.includes(d)));
}
async function moodJson(url) {
  const r = await fetch(url, { headers: headers() });
  if (!r.ok) throw new Error("Menu unavailable");
  return r.json();
}
async function moodMenu(id) {
  if (menuCache.has(id)) return menuCache.get(id);
  const menu = await moodJson("/api/restaurants/" + encodeURIComponent(id) + "/menu");
  menuCache.set(id, menu);
  return menu;
}
async function addMoodDish(dish, button) {
  if (busy) return;
  button.disabled = true;
  const status = el("moodStatus");
  try {
    const r = await fetch("/api/cart/items", { method: "POST", headers: headers(), body: JSON.stringify({ dish_id: dish.id, quantity: 1 }) });
    const cart = await r.json();
    if (!r.ok) throw new Error(cart.message || "Could not add this dish.");
    renderCart(cart);
    status.textContent = dish.name + " added to your cart.";
  } catch (err) { status.textContent = err.message; }
  finally { button.disabled = false; }
}
async function showMood(mood) {
  if (!foodProfile || !moodConfig[mood]) return;
  const version = ++moodVersion, session = token, config = moodConfig[mood];
  const root = el("moodResults"), status = el("moodStatus");
  document.querySelectorAll("[data-mood]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.mood === mood)));
  root.replaceChildren(); status.textContent = "Finding dishes…";
  try {
    const limit = Math.min(Number(foodProfile.budget) || 500, config.maxPrice || Infinity);
    const results = await moodJson("/api/restaurants?maxPrice=" + encodeURIComponent(limit));
    const restaurants = (results.restaurants || []).filter(r => r.is_open).slice(0, 8);
    const menus = await Promise.all(restaurants.map(r => moodMenu(r.id).catch(() => null)));
    if (version !== moodVersion || token !== session) return;
    const dishes = menus.filter(m => m?.restaurant?.is_open).flatMap(m =>
      (m.dishes || []).filter(d => d.price <= limit && fitsFoodProfile(d, foodProfile) && config.matches(d))
        .map(d => ({ ...d, restaurant: m.restaurant.name }))
    ).sort((a, b) => mood === "quick" ? a.eta_minutes - b.eta_minutes : mood === "budget" ? a.price - b.price : b.rating - a.rating).slice(0, 6);
    status.textContent = dishes.length ? "Showing " + dishes.length + " picks within ₹" + limit + "." : "No matching dishes found in the menus checked. Try another mood.";
    for (const dish of dishes) {
      const card = node("article", "moodDish");
      card.append(node("div", "dishArt", config.icon), node("strong", "", dish.name),
        node("small", "", dish.restaurant), node("small", "", "₹" + dish.price + " · ★ " + dish.rating + " · " + dish.eta_minutes + " min"));
      const button = node("button", "", "Add to cart"); button.type = "button";
      button.onclick = () => addMoodDish(dish, button);
      card.append(button); root.append(card);
    }
  } catch {
    if (version === moodVersion) status.textContent = "Could not load suggestions. Please try again.";
  }
}
document.querySelectorAll("[data-mood]").forEach(b => b.addEventListener("click", () => showMood(b.dataset.mood)));
function clearMoodFinder() {
  foodProfile = null; moodVersion++; menuCache.clear();
  el("moodResults").replaceChildren(); el("moodStatus").textContent = "Choose a mood to see suggestions.";
  document.querySelectorAll("[data-mood]").forEach(b => b.setAttribute("aria-pressed", "false"));
}

function beginToolActivity() {
  el("toolActivityList").replaceChildren();
  el("toolActivityTitle").textContent = "Tool activity";
}
function recordToolActivity(name, id, state) {
  const list = el("toolActivityList");
  let row = Array.from(list.children).find(n => n.dataset.callId === String(id));
  if (!row) {
    row = node("li", "");
    row.dataset.callId = String(id);
    list.append(row);
  }
  const label = String(name || "Tool").replace(/_/g, " ");
  row.textContent = label + " · " + state;
  el("toolActivityTitle").textContent = "Tool activity (" + list.children.length + ")";
}
