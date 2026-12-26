# Twiggy Genie

Twiggy Genie is a food-ordering demo with a commerce API, a Streamable HTTP MCP server and a web chat that uses the same MCP tools.

[Open the live website](https://twiggy-genie-7k5n.onrender.com/) · [Architecture](ARCHITECTURE.md)

## Features

- Restaurant and dish catalogue for six cities, with search, prices and delivery estimates
- User profiles, carts, order previews and simulated order status
- Genie streaming chat, an expandable tool activity panel, a live cart and order updates
- Food Mood Finder for browsing spicy, budget, quick and vegetarian options without an AI call
- Optional voice dictation and read-aloud in supported browsers. Dictation requires microphone permission and may use the browser speech service. Review the text before sending.

### Hinglish food requests

Genie recognizes common Roman Hindi phrases such as “300 rupaye ke andar teekha shakahari khana mangao” and “do dosa mangao”. Budget, delivery time and dietary filters use the same food planner as English requests. Phrase coverage is limited and ambiguous requests may need clarification.

## Run locally

Use Node.js 22 or newer and MongoDB. From the repository root:

```powershell
cd backend
npm ci
```

The `backend/.env.example` file lists non-sensitive application defaults. Create `backend/.env` for your local settings. The application also requires `MONGODB_URI`, `JWT_SECRET` and `GROQ_API_KEY` from your own environment. Optional settings include `PORT` (default 4000), `GROQ_MODEL` and `GROQ_FALLBACK_MODEL`.

Seed a **fresh development database** with the supplied catalogue. The seed script replaces existing restaurant and dish records.

```powershell
npm run seed
npm start
```

Open http://localhost:4000. Sign up or log in to use Genie. The chat needs a working Groq quota. The Mood Finder does not call the model. When AI quota is unavailable, chat can show basic restaurant search results or the live cart without placing an order.

## MCP

The endpoint is `/mcp` on the same server, using Streamable HTTP. The tools are `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order` and `cancel_order`. `update_cart_item` is also available for edits.

For a test user, send a JSON POST to `/api/eval/token`:

```powershell
$profile = @{ diet = "veg"; allergens = @("peanut"); city = "Bengaluru"; budget = 500 } | ConvertTo-Json
$test = Invoke-RestMethod -Method Post -Uri "http://localhost:4000/api/eval/token" -ContentType "application/json" -Body $profile
```

Use the returned `token` as the bearer token for the MCP client. The token endpoint creates a fresh test user. The MCP URL locally is `http://localhost:4000/mcp`.

## Evaluations

With the backend running, run from `backend`:

```powershell
npm run eval
```

The runner executes 25 sample intents by default and writes `evals/latest.json` and `evals/latest.md`. Set `EVAL_LIMIT` to 25–39 to change the count. Set `EVAL_BASE_URL` to target another running instance. Each case creates a test user and may place a simulated order. Model calls consume quota and may incur charges on a paid plan.

Metrics include task success, observed food-constraint violations, unknown coverage, tool calls, latency and estimated model cost. Scoring is heuristic and excludes the injection-specific intent. Missing usage or pricing yields an unknown cost. Estimates use list prices without cache discounts and can be overridden with `EVAL_PRICES_JSON`.

**Results:** The first 25-case run completed 6 cases, with 5 passing (20% of attempts). 19 cases failed due to model quota errors. Observed violations were 0, with 19 cases having unknown coverage. Average tool calls were 1.00 per completed case and average latency was 1,445 ms. Cost was unknown. See `backend/evals/first-run.md` and `backend/evals/first-run.json`. A second run was stopped after repeated quota errors. These numbers do not establish full constraint coverage.

### Most recent 25-intent run

The local run completed 25 intents. 22 passed (88%), with 0 observed constraint violations, 2.32 average tool calls and 1,129 ms average latency. Estimated cost is unknown. See `backend/evals/latest.json` and `backend/evals/latest.md`.

Three cases failed to find a matching available dish for paneer biryani in Pune, chicken biryani in Delhi, or a dessert under ₹150 in Mumbai. These results cover a limited set of intents and do not establish complete safety coverage.

### Latest local functional checks

- 15 unit tests passed.
- The MCP client connected over Streamable HTTP, listed nine tools and retrieved a restaurant menu.
- A spicy vegetarian request reached an order preview.
## Tests

```powershell
cd backend
npm test
```

## Deployment

The Node service serves the frontend and API together. From the repository root, use `npm ci --prefix backend` to build and `node backend/src/server.js` to start. Supply the environment values through the hosting provider. The `android` directory contains a WebView companion project and a GitHub Actions APK build workflow.



## Test login

Open the local or live website and sign up with a test account, then log in using that account. Each account has its own profile and cart. For MCP evaluation, use the fresh test-user token endpoint shown in the MCP section.

## Feature status

- Implemented — catalogue search, profiles, carts, previews, order placement, cancellation and simulated tracking.
- Implemented — web chat, live cart, Food Mood Finder and basic Hinglish phrase recognition.
- Limited — voice input depends on browser support. Model-backed chat depends on available Groq quota. Hinglish support covers a limited set of phrases.
- Evaluation — the recorded 25-intent run passed 22 cases. See the evaluation reports for limitations.

## AI usage log

- AI assistance was used during implementation of the commerce API, MCP integration and Genie interface.
- AI assistance also helped diagnose chat response-size issues, improve cart handling and add Hinglish parsing and tests.
- The project owner ran the GitHub push and Render deployment steps with guidance. Review the code and be prepared to explain the implementation during the walkthrough.
