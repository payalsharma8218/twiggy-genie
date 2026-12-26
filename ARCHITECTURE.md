# Architecture

## System diagram

```mermaid
flowchart TD
  Web[Genie web UI] -->|Chat and SSE| Genie[Genie agent]
  Genie -->|Streamable HTTP| MCP[MCP endpoint]
  Client[External MCP client] --> MCP
  MCP --> Commerce[Commerce services]
  API[REST API] --> Commerce
  Web --> API
  Commerce --> DB[(MongoDB)]
  Commerce --> Sim[Order status simulator]
  Sim --> DB
```

## Components

- **Commerce API** — Express routes expose restaurants, menus, carts, profiles and orders. MongoDB stores the catalogue and user-owned records.
- **MCP server** — the Streamable HTTP endpoint at `/mcp` exposes commerce tools with input and output schemas. Genie connects to the same endpoint.
- **Genie** — the server streams model text and tool events to the browser using SSE. The web interface renders a cart, an expandable activity list and a food discovery panel.

## Order flow

1. Genie searches the catalogue and reads a menu.
2. Cart changes use the commerce tools.
3. A preview returns the order summary and a confirmation ID.
4. The user reviews the summary before requesting placement.
5. The order simulator advances through PLACED, ACCEPTED, PREPARING, OUT_FOR_DELIVERY and DELIVERED.

The confirmation ID ties the order request to the reviewed cart. Keeping the decision in the commerce layer makes it consistent across the web agent and other MCP clients.

## Status updates

The simulator derives the current stage from elapsed time since placement. The order event endpoint streams changes to the browser over SSE. The web page reconnects after a dropped connection and shows status updates in the chat and tracker.

## Evaluation

The functional runner creates a fresh test profile per case, sends the intent through the same chat endpoint and records tool events, elapsed time and model usage. It checks observed menu and cart data against food constraints. Results are heuristic and incomplete metadata is reported as unknown. Injection-specific evaluation is excluded from this runner.


## Data model

- Restaurant stores its catalogue ID, city, cuisine, coordinates, rating and opening information.
- Dish references a restaurant ID and stores price, preparation time, dietary type, spice level and allergens.
- User stores the profile and preferences. Cart belongs to one user and contains dish IDs and quantities for one restaurant.
- Confirmation records the reviewed cart for order placement. Order stores the user, restaurant, item snapshot, total, ETA and status history.

## Trade-offs

- A single Node service hosts the web UI, API and MCP endpoint for simpler deployment. Independent scaling would require splitting these components.
- The planner handles common food requests directly to reduce model calls. Less familiar phrasing may need the model or a clarification.
- Order progress is simulated from elapsed time. It does not represent a real delivery partner.
- One restaurant per cart simplifies delivery estimates and totals. Switching restaurants requires a user decision.
- Evaluation scoring is heuristic and covers a limited set of intents, so the reported success rate is not a guarantee.
