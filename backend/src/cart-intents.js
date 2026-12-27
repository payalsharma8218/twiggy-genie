const quantities = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const normalize = text => String(text || "").toLowerCase().replace(/\([^)]*\)/g, "").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
const quantityOf = text => quantities[text] ?? (/^\d+$/.test(text) ? Number(text) : null);

export function cartIntent(text, previousAssistant = "") {
  const q = normalize(text);
  if (/^(?:show|view|display)(?: me)?(?: my| the| current| my current| the current)? (?:cart|basket)$/.test(q)) return { type: "view" };
  if (/^(?:keep|leave) (?:(?:both|all|the|my|my current|the current|current|original|my original) )?(?:items|dishes|cart)(?: unchanged)?$/.test(q)) return { type: "view" };
  const amount = "(one|two|three|four|five|six|seven|eight|nine|ten|[0-9]+)";
  let match = new RegExp("^(?:make|set|change) (?:it|that|the quantity) (?:to )?" + amount + "$").exec(q);
  if (match) return { type: "edit", quantity: quantityOf(match[1]), target: "" };
  match = new RegExp("^(?:make|set|change) (.+?) (?:to )?" + amount + "$").exec(q);
  if (match) return { type: "edit", quantity: quantityOf(match[2]), target: match[1] };
  match = /^(?:remove|delete) (.+?)(?: from (?:my|the) cart)?$/.exec(q);
  if (match) return { type: "edit", quantity: 0, target: match[1] };
  match = /Which item should I change to (\d+)\?/i.exec(previousAssistant);
  if (match && q) return { type: "edit", quantity: Number(match[1]), target: q };
  return null;
}

export function chooseCartItem(items, target) {
  if (!target) return items.length === 1 ? items[0] : null;
  const q = normalize(target);
  const matches = items.filter(item => {
    const name = normalize(item.name);
    return name && (name === q || name.includes(q) || q.includes(name));
  });
  return matches.length === 1 ? matches[0] : null;
}

export function cartSummary(cart, { preview = true } = {}) {
  return [
    preview ? "Order preview" : "Current cart",
    cart.restaurant?.name || "",
    ...(cart.items || []).map(item => item.name + " × " + item.quantity + " · ₹" + item.line_total),
    "Total ₹" + cart.total,
    ...(cart.eta_minutes != null ? ["Estimated delivery: " + cart.eta_minutes + " min"] : []),
    ...(preview ? ["Would you like to place this order?"] : [])
  ].filter(Boolean).join("\n");
}
export function swapIntent(text) {
  const q = normalize(text);
  const match = /^(?:swap|replace) (.+?) (?:for|with) (?:something |a )?(less spicy|cheaper|less expensive)(?: dish| option)?$/.exec(q);
  return match ? { target: match[1], preference: match[2] === "less spicy" ? "spice" : "price" } : null;
}

export function chooseReplacement(original, dishes, profile, preference) {
  const normalizeAllergen = value => String(value).toLowerCase().trim().replace(/[\s-]+/g, "_");
  const allergens = (profile.allergens || []).map(normalizeAllergen).filter(Boolean);
  return dishes.filter(dish => {
    if (dish.id === original.id) return false;
    if (profile.diet === "veg" && dish.veg_type !== "veg") return false;
    if (profile.diet === "jain" && (dish.veg_type !== "veg" || !dish.jain_friendly)) return false;
    if (profile.diet === "eggetarian" && dish.veg_type === "nonveg") return false;
    if ((dish.allergens || []).map(normalizeAllergen).some(a => allergens.some(b => a.includes(b) || b.includes(a)))) return false;
    return preference === "spice" ? dish.spice_level < original.spice_level : dish.price < original.price;
  }).sort((a, b) => preference === "spice"
    ? a.spice_level - b.spice_level || a.price - b.price
    : a.price - b.price || b.rating - a.rating)[0] || null;
}
