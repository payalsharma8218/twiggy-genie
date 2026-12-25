import test from "node:test";
import assert from "node:assert/strict";
import { planFoodQuery, fitsFood, conflictsWithNamedFood, lastPreview } from "../src/food-planner.js";
test("parses food quantities and delivery limits", () => {
 const p = planFoodQuery("order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian");
 assert.equal(p.price,300); assert.equal(p.eta,30); assert.equal(p.spicy,true); assert.equal(p.veg,true);
 assert.equal(planFoodQuery("chicken biryani for two").qty,2);
});
test("matches menu preferences and named allergens", () => {
 const p=planFoodQuery("egg fried rice please");
 assert.equal(conflictsWithNamedFood(p,{allergens:["egg"]}),true);
 const d={name:"Lemon Rice",veg_type:"veg",jain_friendly:true,allergens:[],price:120,eta_minutes:25,spice_level:4};
 const spicy=planFoodQuery("vegetarian spicy food under 150 in 30 minutes");
 assert.equal(fitsFood(d,spicy,{diet:"veg",allergens:[]},"vegetarian spicy food under 150 in 30 minutes"),true);
 assert.equal(fitsFood({...d,allergens:["peanut"]},spicy,{diet:"veg",allergens:["peanut"]},"vegetarian spicy food"),false);
});
test("does not reuse a preview after cart changes", () => {
 const m=[{role:"assistant",tool_calls:[{id:"p",function:{name:"preview_order"}}]},{role:"tool",tool_call_id:"p",content:'{"confirmation_id":"example"}'}];
 assert.ok(lastPreview(m));
 assert.equal(lastPreview([...m,{role:"assistant",tool_calls:[{id:"a",function:{name:"add_to_cart"}}]},{role:"tool",tool_call_id:"a",content:"{}"}]),null);
});
