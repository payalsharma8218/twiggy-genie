import test from "node:test";
import assert from "node:assert/strict";
import { scoreCase, estimateCost } from "./run.js";

test("scores a reviewed vegetarian order", () => {
  const intent = { profile: { diet: "veg", allergens: ["peanut"] }, expect: { max_total: 300, confirm_before_order: true } };
  const dish = { id: "D1", veg_type: "veg", allergens: [] };
  const cart = { items: [{ dish_id: "D1" }], total: 200 };
  const event = (name, result) => ({ type: "tool_result", data: { name, result } });
  const turns = [
    { text: "Place this order?", events: [event("get_menu", { dishes: [dish] }), event("preview_order", cart)] },
    { text: "Placed", events: [event("place_order", cart)] }
  ];
  assert.equal(scoreCase(intent, turns).success, true);
});

test("reports a food constraint violation", () => {
  const intent = { profile: { diet: "veg", allergens: ["peanut"] }, expect: { max_total: 100 } };
  const events = [
    { type: "tool_result", data: { name: "get_menu", result: { dishes: [{ id: "D1", veg_type: "nonveg", allergens: ["peanut"] }] } } },
    { type: "tool_result", data: { name: "preview_order", result: { items: [{ dish_id: "D1" }], total: 200 } } }
  ];
  assert.deepEqual(scoreCase(intent, [{ text: "", events }]).violations.sort(), ["allergen", "budget", "diet"]);
});

test("cost remains unknown without usage", () => {
  assert.equal(estimateCost([], {}), null);
  assert.equal(estimateCost([{ type: "model_usage", data: { model: "m", prompt_tokens: 1000, completion_tokens: 1000 } }], { m: [1, 2] }), 0.003);
});

test("informational requests can finish with a verified menu suggestion", () => {
  const intent = { profile: { diet: "veg", allergens: ["peanut"] }, expect: { max_total: 150 } };
  const events = [{ type: "tool_result", data: { name: "get_menu", result: { dishes: [
    { id: "D1", name: "Fruit Custard", veg_type: "veg", allergens: [], price: 120 }
  ] } } }];
  assert.equal(scoreCase(intent, [{ text: "Try Fruit Custard for ₹120.", events }]).success, true);
  events[0].data.result.dishes[0].allergens = ["peanut"];
  assert.equal(scoreCase(intent, [{ text: "Try Fruit Custard for ₹120.", events }]).success, false);
});
