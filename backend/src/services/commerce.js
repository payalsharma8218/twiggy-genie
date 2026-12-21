import crypto from "crypto";
import mongoose from "mongoose";
import Restaurant from "../models/Restaurant.js";
import Dish from "../models/Dish.js";
import Cart from "../models/Cart.js";
import Order, { STEPS } from "../models/Order.js";
import Confirmation from "../models/Confirmation.js";
import { distanceKm, travelMinutes, userLocation } from "../geo.js";

export const HIGH_VALUE_LIMIT = 2000;
const MAX_QTY = 10;
const CONFIRMATION_MINUTES = 10;
const STAGE_SECONDS = Number(process.env.SIM_STAGE_SECONDS || 20);

export class AppError extends Error {
  constructor(code, message, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

// routes mein try/catch baar baar na likhna pade
export const handle = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (e) {
    if (e instanceof AppError) return res.status(e.status).json({ error: e.code, message: e.message });
    console.error(e);
    res.status(500).json({ error: "INTERNAL", message: "Something went wrong" });
  }
};

// ---------- GUARDRAILS ----------
const norm = (s) => String(s).trim().toLowerCase().replace(/[\s-]+/g, "_");

// conservative match: "nut" bhi "tree_nut" aur "peanut" dono ko rokega
export function allergenConflicts(userAllergens = [], dishAllergens = []) {
  const found = [];
  for (const da of dishAllergens) {
    const d = norm(da);
    for (const ua of userAllergens) {
      const u = norm(ua);
      if (!u || !d) continue;
      if (d === u || d.includes(u) || u.includes(d)) {
        found.push(da);
        break;
      }
    }
  }
  return found;
}

export function dietProblem(diet, dish) {
  if (diet === "veg" && dish.veg_type !== "veg")
    return `${dish.name} is ${dish.veg_type}, but your diet is veg`;
  if (diet === "jain" && (dish.veg_type !== "veg" || !dish.jain_friendly))
    return `${dish.name} is not Jain-friendly`;
  if (diet === "eggetarian" && dish.veg_type === "nonveg")
    return `${dish.name} is non-veg, but your diet is eggetarian`;
  return null;
}

function findProblems(user, restaurant, rows) {
  const problems = [];
  if (!restaurant) {
    problems.push({ code: "RESTAURANT_NOT_FOUND", message: "Restaurant not found" });
    return problems;
  }
  if (!restaurant.is_open) {
    problems.push({ code: "RESTAURANT_CLOSED", message: `${restaurant.name} is closed right now` });
  }
  for (const { dish } of rows) {
    const d = dietProblem(user.diet, dish);
    if (d) problems.push({ code: "DIET_VIOLATION", dish_id: dish.id, message: d });
    const hits = allergenConflicts(user.allergens, dish.allergens);
    if (hits.length) {
      problems.push({
        code: "ALLERGEN_CONFLICT",
        dish_id: dish.id,
        message: `${dish.name} contains ${hits.join(", ")}, which you are allergic to`,
      });
    }
  }
  return problems;
}

function assertAllowed(user, restaurant, rows) {
  const [first] = findProblems(user, restaurant, rows);
  if (first) {
    const status = first.code === "RESTAURANT_CLOSED" ? 409 : 422;
    throw new AppError(first.code, first.message, status);
  }
}

// ---------- CART ----------
async function loadCart(user) {
  const cart = await Cart.findOne({ user: user._id });
  if (!cart || !cart.items.length) return { cart, restaurant: null, rows: [] };
  const restaurant = await Restaurant.findOne({ id: cart.restaurant_id }).lean();
  const dishes = await Dish.find({ id: { $in: cart.items.map((i) => i.dish_id) } }).lean();
  const byId = new Map(dishes.map((d) => [d.id, d]));
  const rows = cart.items
    .filter((i) => byId.has(i.dish_id))
    .map((i) => ({ dish: byId.get(i.dish_id), qty: i.qty }));
  return { cart, restaurant, rows };
}

async function summarize(user, restaurant, rows) {
  const total = rows.reduce((s, r) => s + r.dish.price * r.qty, 0);
  let eta = null;
  if (restaurant && rows.length) {
    const loc = await userLocation(user);
    const km = loc ? distanceKm(loc.lat, loc.lng, restaurant.lat, restaurant.lng) : null;
    const travel = km != null ? travelMinutes(km) : 15;
    eta = Math.max(...rows.map((r) => r.dish.prep_minutes)) + travel;
  }
  return { total, eta };
}

const lineItems = (rows) =>
  rows.map(({ dish, qty }) => ({
    dish_id: dish.id,
    name: dish.name,
    price: dish.price,
    quantity: qty,
    line_total: dish.price * qty,
  }));

export async function viewCart(user) {
  const { restaurant, rows } = await loadCart(user);
  const { total, eta } = await summarize(user, restaurant, rows);
  return {
    restaurant: restaurant ? { id: restaurant.id, name: restaurant.name, is_open: restaurant.is_open } : null,
    items: lineItems(rows),
    total,
    eta_minutes: eta,
    requires_extra_confirmation: total > HIGH_VALUE_LIMIT,
    problems: findProblems(user, restaurant, rows),
  };
}

function checkQty(quantity, min) {
  const qty = Number(quantity);
  if (!Number.isInteger(qty) || qty < min || qty > MAX_QTY) {
    throw new AppError("INVALID_QUANTITY", `Quantity must be a whole number from ${min} to ${MAX_QTY}`);
  }
  return qty;
}

export async function addToCart(user, dishId, quantity = 1) {
  if (typeof dishId !== "string") throw new AppError("INVALID_INPUT", "dish_id must be a string");
  const qty = checkQty(quantity, 1);

  const dish = await Dish.findOne({ id: dishId }).lean();
  if (!dish) throw new AppError("DISH_NOT_FOUND", "Dish not found", 404);
  const restaurant = await Restaurant.findOne({ id: dish.restaurant_id }).lean();

  assertAllowed(user, restaurant, [{ dish }]); // allergen, diet, closed: code mein

  let cart = await Cart.findOne({ user: user._id });
  if (!cart) cart = new Cart({ user: user._id, items: [] });
  if (cart.items.length && cart.restaurant_id !== dish.restaurant_id) {
    throw new AppError(
      "DIFFERENT_RESTAURANT",
      "Your cart has items from another restaurant. Clear the cart first.",
      409
    );
  }
  cart.restaurant_id = dish.restaurant_id;

  const existing = cart.items.find((i) => i.dish_id === dish.id);
  const newQty = (existing ? existing.qty : 0) + qty;
  if (newQty > MAX_QTY) throw new AppError("INVALID_QUANTITY", `Max ${MAX_QTY} of one dish`);
  if (existing) existing.qty = newQty;
  else cart.items.push({ dish_id: dish.id, qty });

  await cart.save();
  return viewCart(user);
}

export async function setQuantity(user, dishId, quantity) {
  if (typeof dishId !== "string") throw new AppError("INVALID_INPUT", "dish_id must be a string");
  const qty = checkQty(quantity, 0);
  const cart = await Cart.findOne({ user: user._id });
  const item = cart && cart.items.find((i) => i.dish_id === dishId);
  if (!item) throw new AppError("NOT_IN_CART", "That dish is not in your cart", 404);

  if (qty === 0) cart.items = cart.items.filter((i) => i.dish_id !== dishId);
  else item.qty = qty;
  if (!cart.items.length) cart.restaurant_id = undefined;
  await cart.save();
  return viewCart(user);
}

export async function clearCart(user) {
  await Cart.deleteOne({ user: user._id });
  return viewCart(user);
}

// ---------- PREVIEW -> PLACE (confirmation id yahan code mein hai) ----------
function cartHash(restaurantId, rows) {
  const data = JSON.stringify([restaurantId, rows.map((r) => [r.dish.id, r.qty, r.dish.price]).sort()]);
  return crypto.createHash("sha256").update(data).digest("hex");
}

export async function previewOrder(user) {
  const { cart, restaurant, rows } = await loadCart(user);
  if (!rows.length) throw new AppError("CART_EMPTY", "Your cart is empty", 409);
  assertAllowed(user, restaurant, rows);
  const { total, eta } = await summarize(user, restaurant, rows);

  // purane unused confirmations bekaar kar do
  await Confirmation.updateMany({ user: user._id, used: false }, { used: true });
  const conf = await Confirmation.create({
    user: user._id,
    confirmation_id: crypto.randomUUID(),
    cart_hash: cartHash(cart.restaurant_id, rows),
    total,
    expiresAt: new Date(Date.now() + CONFIRMATION_MINUTES * 60 * 1000),
  });

  const high = total > HIGH_VALUE_LIMIT;
  return {
    confirmation_id: conf.confirmation_id,
    expires_at: conf.expiresAt,
    restaurant: { id: restaurant.id, name: restaurant.name },
    items: lineItems(rows),
    total,
    eta_minutes: eta,
    requires_extra_confirmation: high,
    note: high
      ? `Total is above Rs ${HIGH_VALUE_LIMIT}. Ask the user to confirm again explicitly, then call place_order with confirm_high_value=true.`
      : "Show this summary to the user and place the order only after they clearly say yes.",
  };
}

const orderView = (o) => ({
  id: o._id.toString(),
  status: o.status,
  restaurant_id: o.restaurant_id,
  restaurant_name: o.restaurant_name,
  items: o.items,
  total: o.total,
  eta_minutes: o.eta_minutes,
  placed_at: o.placedAt,
  history: o.history,
});

export async function placeOrder(user, confirmationId, confirmHighValue = false) {
  if (!confirmationId) {
    throw new AppError("INVALID_CONFIRMATION", "confirmation_id is required. Call preview_order first.", 403);
  }
  const conf = await Confirmation.findOne({ confirmation_id: String(confirmationId), user: user._id });
  if (!conf) throw new AppError("INVALID_CONFIRMATION", "Unknown confirmation id. Call preview_order first.", 403);
  if (conf.used) throw new AppError("CONFIRMATION_USED", "This confirmation was already used or replaced. Preview the order again.", 409);
  if (conf.expiresAt < new Date()) throw new AppError("CONFIRMATION_EXPIRED", "This confirmation expired. Preview the order again.", 410);

  const { cart, restaurant, rows } = await loadCart(user);
  if (!rows.length) throw new AppError("CART_EMPTY", "Your cart is empty", 409);
  if (cartHash(cart.restaurant_id, rows) !== conf.cart_hash) {
    throw new AppError("CART_CHANGED", "The cart changed after the preview. Preview the order again.", 409);
  }
  assertAllowed(user, restaurant, rows); // order se pehle phir check

  const { total, eta } = await summarize(user, restaurant, rows);
  if (total > HIGH_VALUE_LIMIT && confirmHighValue !== true) {
    throw new AppError(
      "HIGH_VALUE_CONFIRMATION_REQUIRED",
      `Total Rs ${total} is above Rs ${HIGH_VALUE_LIMIT}. Ask the user to confirm again, then retry with confirm_high_value=true.`,
      409
    );
  }

  // ek confirmation sirf ek baar chalega
  const claimed = await Confirmation.findOneAndUpdate({ _id: conf._id, used: false }, { used: true });
  if (!claimed) throw new AppError("CONFIRMATION_USED", "This confirmation was already used.", 409);

  const now = new Date();
  const order = await Order.create({
    user: user._id,
    restaurant_id: restaurant.id,
    restaurant_name: restaurant.name,
    items: rows.map(({ dish, qty }) => ({ dish_id: dish.id, name: dish.name, price: dish.price, qty })),
    total,
    eta_minutes: eta,
    status: "PLACED",
    history: [{ status: "PLACED", at: now }],
    placedAt: now,
  });
  await Cart.deleteOne({ user: user._id });
  return orderView(order);
}

// ---------- ORDER LIFECYCLE SIMULATOR ----------
// timer nahi, padhte waqt hisaab lagate hain. Isse server restart ya deploy pe bhi sahi chalta hai.
async function advance(order) {
  if (order.status === "CANCELLED" || order.status === "DELIVERED") return order;
  const elapsed = (Date.now() - order.placedAt.getTime()) / 1000;
  const target = Math.min(Math.floor(elapsed / STAGE_SECONDS), STEPS.length - 1);
  let idx = STEPS.indexOf(order.status);
  if (idx >= target) return order;
  while (idx < target) {
    idx += 1;
    order.status = STEPS[idx];
    order.history.push({ status: STEPS[idx], at: new Date(order.placedAt.getTime() + idx * STAGE_SECONDS * 1000) });
  }
  await order.save();
  return order;
}

async function findOrder(user, id) {
  if (!mongoose.isValidObjectId(id)) throw new AppError("ORDER_NOT_FOUND", "Order not found", 404);
  const order = await Order.findOne({ _id: id, user: user._id }); // sirf apna order
  if (!order) throw new AppError("ORDER_NOT_FOUND", "Order not found", 404);
  return advance(order);
}

export async function trackOrder(user, id) {
  return orderView(await findOrder(user, id));
}

export async function listOrders(user) {
  const orders = await Order.find({ user: user._id }).sort({ createdAt: -1 }).limit(20);
  const out = [];
  for (const o of orders) out.push(orderView(await advance(o)));
  return out;
}

export async function cancelOrder(user, id) {
  const order = await findOrder(user, id);
  if (!["PLACED", "ACCEPTED"].includes(order.status)) {
    throw new AppError("ORDER_NOT_CANCELLABLE", `Order is already ${order.status}, so it cannot be cancelled`, 409);
  }
  order.status = "CANCELLED";
  order.history.push({ status: "CANCELLED", at: new Date() });
  await order.save();
  return orderView(order);
}