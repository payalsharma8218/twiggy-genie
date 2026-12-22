import test from "node:test";
import assert from "node:assert/strict";
import { handleCartIntent } from "../src/agent.js";

function fixture(items) {
  const events = [], calls = [];
  const cart = { restaurant: { name: "Dosa Junction" }, items, total: 296, eta_minutes: 35 };
  const mcp = { async callTool({ name, arguments: args }) {
    calls.push({ name, args });
    let result = cart;
    if (name === "update_cart_item") result = { ...cart, items: [{ ...items[0], quantity: args.quantity }] };
    if (name === "preview_order") result = { ...cart, confirmation_id: "example" };
    return { content: [{ type: "text", text: JSON.stringify(result) }] };
  } };
  return { mcp, events, calls, emit: (type, data) => events.push({ type, data }) };
}
test("cart edit uses the matching item and shows a preview", async () => {
  const f = fixture([{ dish_id: "D1", name: "Rasmalai", quantity: 1, line_total: 148 }]);
  assert.equal(await handleCartIntent({ ...f, messages: [{ role: "user", content: "Make it two" }] }), true);
  assert.deepEqual(f.calls.map(c => c.name), ["view_cart", "update_cart_item", "preview_order"]);
  assert.deepEqual(f.calls[1].args, { dish_id: "D1", quantity: 2 });
  assert.ok(f.events.some(e => e.type === "token" && e.data.text.includes("Order preview")));
});
test("ambiguous edit asks which item", async () => {
  const f = fixture([{ dish_id: "D1", name: "Rasmalai" }, { dish_id: "D2", name: "Fruit Custard" }]);
  await handleCartIntent({ ...f, messages: [{ role: "user", content: "Make it two" }] });
  assert.deepEqual(f.calls.map(c => c.name), ["view_cart"]);
  assert.ok(f.events.some(e => e.type === "token" && e.data.text.includes("Which item")));
});
