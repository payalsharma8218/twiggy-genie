import test from "node:test";
import assert from "node:assert/strict";
import { cartIntent, chooseCartItem, cartSummary } from "../src/cart-intents.js";

test("recognizes explicit cart edits", () => {
  assert.deepEqual(cartIntent("Make it two"), { type: "edit", quantity: 2, target: "" });
  assert.deepEqual(cartIntent("Remove Rasmalai from my cart"), { type: "edit", quantity: 0, target: "rasmalai" });
  assert.deepEqual(cartIntent("Make Rasmalai three"), { type: "edit", quantity: 3, target: "rasmalai" });
  assert.equal(cartIntent("Order two vegetarian dishes"), null);
});
test("ambiguous items require a choice", () => {
  const items = [{ name: "Rasmalai" }, { name: "Fruit Custard" }];
  assert.equal(chooseCartItem(items, ""), null);
  assert.equal(chooseCartItem(items, "fruit custard"), items[1]);
  assert.deepEqual(cartIntent("Rasmalai", "Which item should I change to 2?"), { type: "edit", quantity: 2, target: "rasmalai" });
});
test("summary includes total and asks for confirmation", () => {
  assert.match(cartSummary({ items: [], total: 250 }), /₹250[\s\S]*\?/);
});

test("keeping the current cart only views it", () => {
  assert.deepEqual(cartIntent("Keep my current cart"), { type: "view" });
  assert.deepEqual(cartIntent("Keep my cart"), { type: "view" });
});

test("viewing a cart does not request order confirmation", () => {
  const summary = cartSummary({ restaurant: { name: "Test Kitchen" }, items: [{ name: "Dosa", quantity: 2, line_total: 200 }], total: 200 }, { preview: false });
  assert.match(summary, /^Current cart/);
  assert.match(summary, /Dosa × 2/);
  assert.doesNotMatch(summary, /place this order|Order preview/);
});
