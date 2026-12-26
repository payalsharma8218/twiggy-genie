const words = s => String(s || "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter(Boolean);
const singular = s => s.replace(/(?:ies|s)$/, m => m === "ies" ? "y" : "");
const foods = new Set("biryani curry rice dosa idli vada paneer chicken fish prawn shrimp egg noodles roti naan thali pulao soup sandwich pizza burger pasta kheer halwa jalebi rasmalai custard gulab jamun".split(" "));
const cuisines = ["Chinese", "South Indian", "North Indian", "Seafood", "Street Food"];
const desserts = /\b(kheer|halwa|jalebi|rasmalai|custard|jamun|pudding|ice cream|cake)\b/i;
const numbers = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const aliases = { shellfish: ["prawn","shrimp","crab","lobster"], egg: ["egg"], peanut: ["peanut","groundnut"], dairy: ["milk","paneer","cream","cheese","butter","yogurt","curd","ghee"], gluten: ["wheat","flour","bread","naan","roti"], soy: ["soy","soya","tofu"] };
const canonical = s => String(s).toLowerCase().replace(/[\s-]+/g, "_").replace(/s$/, "");
// Normalize common Roman Hindi food requests before applying the same filters.
export function normalizeFoodText(query) {
  return String(query || "").toLowerCase()
    .replace(/\b(?:bina|without)\s+(?:moongfali|mungfali|mumphali)\b/g, "without peanut")
    .replace(/\b(?:moongfali|mungfali|mumphali)\s+ke bina\b/g, "without peanut")
    .replace(/\b(\d+)\s*(?:rupaye|rupay|rs)?\s*ke (?:andar|neeche)\b/g, "under $1")
    .replace(/\b(\d+)\s*(?:minutes?|mins?|minute)\s*(?:mein|me)\b/g, "$1 minutes")
    .replace(/\b(?:mangao|mangwao|mangwana|mangwanaa)\b/g, "order")
    .replace(/\b(?:teekha|tikha|teekhi|tikhha)\b/g, "spicy")
    .replace(/\b(?:shakahari|shakaharii)\b/g, "vegetarian")
    .replace(/\bkhana\b/g, "food")
    .replace(/\b(?:do|teen)\b(?=\s+(?:dosa|idli|biryani|roti|naan|thali)\b)/g, n => n === "do" ? "two" : "three");
}

export function planFoodQuery(query) {
  const q = normalizeFoodText(query);
  if (/^(yes|confirm|place (?:it|the order)|haan|ha|ok|okay)[.! ]*$/.test(q.trim())) return { type: "confirm" };
  if (/\b(swap|replace|remove|change|make it|show my cart|track|cancel)\b/.test(q)) return null;
  if (/^(something nice|order food|food|hungry|surprise me)[.! ]*$/.test(q.trim())) return { type: "clarify" };
  const tokens = words(q).map(singular);
  const terms = tokens.filter(t => foods.has(t));
  const dessert = /\bdesserts?\b/.test(q);
  const generic = /\b(vegetarian|veg|jain|dinner|lunch|food|spicy|dessert)\b/.test(q);
  if (!terms.length && !generic) return null;
  const price = /(?:under|below|budget(?: of)?|₹|rs\.?)\s*₹?\s*(\d+)/i.exec(q);
  const eta = /(\d+)\s*(?:minutes?|mins?)\b/.exec(q);
  const quantity = /\bfor (two|three|four|\d+)\b/.exec(q) || /\b(?:order|get me)\s+(\d+|two|three|four|five|six|seven|eight|nine|ten)\b/.exec(q) || /\b(two|three)\s+(?:dosa|idli|biryani|roti|naan|thali)\b/.exec(q);
  const qty = quantity ? (numbers[quantity[1]] || Number(quantity[1])) : 1;
  const cuisine = cuisines.find(c => new RegExp("\\b" + c.toLowerCase() + "\\b").test(q));
  return { type: "food", terms: [...new Set(terms)], dessert, qty, cuisine,
    order: /\b(order|get me|i want|please|for two|for three)\b/.test(q),
    veg: /\b(veg|vegetarian|jain)\b/.test(q), jain: /\bjain\b/.test(q),
    spicy: /\b(spicy|teekha)\b/.test(q), light: /\blight\b/.test(q),
    price: price ? Number(price[1]) : null, eta: eta ? Number(eta[1]) : null };
}
export function fitsFood(dish, plan, user, query) {
  query = normalizeFoodText(query);
  if ((plan.veg || ["veg","jain"].includes(user.diet)) && dish.veg_type !== "veg") return false;
  if ((plan.jain || user.diet === "jain") && !dish.jain_friendly) return false;
  if (user.diet === "eggetarian" && dish.veg_type === "nonveg") return false;
  const extra = Object.keys(aliases).filter(a => new RegExp("(?:no|without|allergic to)\\s+" + a + "s?\\b", "i").test(query));
  const allergens = [...(user.allergens || []), ...extra].map(canonical);
  if ((dish.allergens || []).some(a => allergens.some(b => canonical(a).includes(b) || b.includes(canonical(a))))) return false;
  if (plan.price && dish.price * plan.qty > plan.price) return false;
  if (plan.eta && dish.eta_minutes > plan.eta) return false;
  if (plan.spicy && dish.spice_level < 4) return false;
  const name = String(dish.name).toLowerCase();
  if (plan.dessert && !desserts.test(name)) return false;
  return plan.terms.every(t => words(name).map(singular).includes(t));
}
export function conflictsWithNamedFood(plan, user) {
  return (user.allergens || []).map(canonical).some(a =>
    [a, ...(aliases[a] || [])].some(t => plan.terms.includes(singular(t))));
}
export function lastPreview(messages) {
  const names = new Map();
  let preview = null;
  for (const m of messages) {
    for (const call of m.tool_calls || []) names.set(call.id, call.function?.name);
    if (m.role === "tool") {
      const name = names.get(m.tool_call_id);
      if (name === "preview_order") {
        try { const p = JSON.parse(m.content); if (p.confirmation_id) preview = p; } catch {}
      } else if (["add_to_cart","update_cart_item","place_order"].includes(name)) preview = null;
    }
  }
  return preview;
}
