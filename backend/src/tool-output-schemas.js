import { z } from "zod";

const restaurant = z.object({
  id: z.string(), name: z.string(), city: z.string().optional(),
  cuisine: z.string().optional(), rating: z.number().nullable().optional(),
  is_open: z.boolean().optional(), eta_minutes: z.number().nullable().optional()
}).passthrough();
const dish = z.object({
  id: z.string(), name: z.string(), veg_type: z.enum(["veg", "egg", "nonveg"]),
  jain_friendly: z.boolean(), spice_level: z.number(), allergens: z.array(z.string()),
  price: z.number(), rating: z.number().nullable().optional(), eta_minutes: z.number().optional()
}).passthrough();
const line = z.object({
  dish_id: z.string(), name: z.string(), price: z.number(),
  quantity: z.number().optional(), qty: z.number().optional(), line_total: z.number().optional()
}).passthrough();
const cart = z.object({
  restaurant: restaurant.nullable(), items: z.array(line), total: z.number(),
  eta_minutes: z.number().nullable().optional(), problems: z.array(z.unknown()).optional()
}).passthrough();
const order = z.object({
  id: z.string(), status: z.string(), restaurant_id: z.string().optional(),
  restaurant_name: z.string().optional(), items: z.array(line).optional(),
  total: z.number().optional(), eta_minutes: z.number().nullable().optional()
}).passthrough();

export const outputSchemas = {
  search_restaurants: z.object({ count: z.number(), restaurants: z.array(restaurant) }).passthrough(),
  get_menu: z.object({ restaurant, dishes: z.array(dish) }).passthrough(),
  add_to_cart: cart,
  update_cart_item: cart,
  view_cart: cart,
  preview_order: z.object({ confirmation_id: z.string() }).passthrough(),
  place_order: order,
  track_order: order,
  cancel_order: order
};

export function registerCommerceTool(server, name, description, shape, handler) {
  return server.registerTool(name, {
    description, inputSchema: z.object(shape), outputSchema: outputSchemas[name]
  }, async (args, extra) => {
    const result = await handler(args, extra);
    if (result.isError) return result;
    const payload = JSON.parse(result.content[0].text);
    return { ...result, structuredContent: payload };
  });
}
