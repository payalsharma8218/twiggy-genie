import test from "node:test";
import assert from "node:assert/strict";
import { failedReadTool } from "../src/agent.js";
test("recovers only argument errors for preview and cart reads", () => {
  const error = { message: "Failed to parse tool call arguments as JSON", error: { failed_generation: '{"name": "preview_order", "arguments": {""}"}' } };
  assert.equal(failedReadTool(error), "preview_order");
  assert.equal(failedReadTool({ ...error, error: { failed_generation: '{"name": "place_order"}' } }), null);
  assert.equal(failedReadTool({ message: "Other error" }), null);
});
