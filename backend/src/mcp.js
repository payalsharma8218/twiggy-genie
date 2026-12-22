import { registerCommerceTool } from "./tool-output-schemas.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";
import { AppError, viewCart, addToCart, setQuantity, previewOrder, placeOrder, trackOrder, cancelOrder } from "./services/commerce.js";
import { searchRestaurants, getMenu } from "./services/catalog.js";

const text = (data, isError = false) => ({
  content: [{ type: "text", text: JSON.stringify(data) }],
  ...(isError ? { isError: true } : {}),
});

// har tool ka result/error ek jaisa banata hai
const run = (fn) => async (args) => {
  try {
    return text(await fn(args));
  } catch (e) {
    if (e instanceof AppError) return text({ error: e.code, message: e.message }, true);
    console.error(e);
    return text({ error: "INTERNAL", message: "Something went wrong" }, true);
  }
};

function buildServer(user) {
  const server = new McpServer({ name: "twiggy", version: "1.0.0" });

  registerCommerceTool(server,
    "search_restaurants",
    "Search open and closed restaurants in the user's city. Filter by cuisine, dish name, veg only, max dish price (Rs), min rating and max delivery ETA (minutes). Results are sorted by ETA.",
    {
      cuisine: z.string().optional(),
      dish: z.string().optional().describe("part of a dish name, e.g. paneer"),
      veg: z.boolean().optional().describe("true = only restaurants that have veg dishes"),
      max_price: z.number().optional(),
      min_spice: z.number().int().min(1).max(5).optional().describe("Minimum spice level, use 4 for spicy"),
      min_rating: z.number().optional(),
      max_eta: z.number().optional().describe("max delivery time in minutes"),
      name: z.string().optional().describe("part of the restaurant name"),
      city: z.string().optional(),
    },
    run((a) =>
      searchRestaurants(user, {
        cuisine: a.cuisine,
        dish: a.dish,
        veg: a.veg,
        maxPrice: a.max_price,
        minSpice: a.min_spice,
        minRating: a.min_rating,
        maxEta: a.max_eta,
        q: a.name,
        city: a.city,
      })
    )
  );

  registerCommerceTool(server,
    "get_menu",
    "Get a restaurant's menu with veg type, Jain-friendly flag, allergens, price and ETA for each dish.",
    { restaurant_id: z.string().describe("e.g. R001") },
    run((a) => getMenu(user, a.restaurant_id))
  );

  registerCommerceTool(server,
    "add_to_cart",
    "Add a dish to the cart. Fails if the dish breaks the user's diet or allergens, the restaurant is closed, or the cart has another restaurant's items.",
    { dish_id: z.string().describe("e.g. D0001"), quantity: z.number().int().min(1).max(10).default(1) },
    run((a) => addToCart(user, a.dish_id, a.quantity))
  );

  registerCommerceTool(server,
    "update_cart_item",
    "Change the quantity of a dish already in the cart. Quantity 0 removes it.",
    { dish_id: z.string(), quantity: z.number().int().min(0).max(10) },
    run((a) => setQuantity(user, a.dish_id, a.quantity))
  );

  registerCommerceTool(server,"view_cart", "Show the current cart, total, ETA and any problems.", {}, run(() => viewCart(user)));

  registerCommerceTool(server,
    "preview_order",
    "Create an order summary and a confirmation_id. Show the summary to the user. Order can only be placed with this id, after the user clearly says yes.",
    {},
    run(() => previewOrder(user))
  );

  registerCommerceTool(server,
    "place_order",
    "Place the order using the confirmation_id from preview_order. If the total is above Rs 2000, ask the user to confirm again and then set confirm_high_value to true.",
    { confirmation_id: z.string(), confirm_high_value: z.boolean().optional() },
    run((a) => placeOrder(user, a.confirmation_id, a.confirm_high_value === true))
  );

  registerCommerceTool(server,
    "track_order",
    "Get the current status of an order: PLACED, ACCEPTED, PREPARING, OUT_FOR_DELIVERY or DELIVERED.",
    { order_id: z.string() },
    run((a) => trackOrder(user, a.order_id))
  );

  registerCommerceTool(server,
    "cancel_order",
    "Cancel an order. Only possible while the status is PLACED or ACCEPTED.",
    { order_id: z.string() },
    run((a) => cancelOrder(user, a.order_id))
  );

  return server;
}

// stateless: har request pe naya server, user token se aata hai
export async function mcpHandler(req, res) {
  const server = buildServer(req.user);
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  res.on("close", () => {
    transport.close();
    server.close();
  });
  await server.connect(transport);
  await transport.handleRequest(req, res, req.body);
}