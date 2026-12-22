import test from "node:test";
import assert from "node:assert/strict";
import { swapIntent, chooseReplacement } from "../src/cart-intents.js";
test("recognizes less spicy and cheaper swaps", () => {
  assert.deepEqual(swapIntent("Swap paneer for something less spicy"), { target: "paneer", preference: "spice" });
  assert.deepEqual(swapIntent("Replace Rasmalai with a cheaper dish"), { target: "rasmalai", preference: "price" });
});
test("replacement respects preferences and improves requested attribute", () => {
  const original = { id: "D1", price: 200, spice_level: 4 };
  const dishes = [
    { id: "D2", price: 100, spice_level: 1, veg_type: "nonveg", allergens: [] },
    { id: "D3", price: 120, spice_level: 2, veg_type: "veg", allergens: ["peanut"] },
    { id: "D4", price: 150, spice_level: 3, veg_type: "veg", allergens: [] }
  ];
  assert.equal(chooseReplacement(original, dishes, { diet: "veg", allergens: ["peanut"] }, "spice").id, "D4");
});
