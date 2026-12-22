import { Router } from "express";
import { requireAuth } from "../auth.js";
import { runAgent } from "../agent.js";

const router = Router();
router.use(requireAuth);

router.post("/", async (req, res) => {
  const messages = req.body?.messages;
  const last = Array.isArray(messages) ? messages[messages.length - 1] : null;
  if (!last || last.role !== "user" || typeof last.content !== "string" || last.content.length > 2000) {
    return res.status(400).json({ error: "INVALID_INPUT", message: "messages must end with a user message (max 2000 chars)" });
  }

  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
  });
  const emit = (event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);

  try {
    await runAgent({ user: req.user, token: req.headers.authorization.slice(7), messages, emit });
  } catch (e) {
    console.error(e);
        console.error("CHAT ERROR:", e);
    emit("error", { message: e?.status === 429 ? "Genie has reached its AI request limit. Please try again later." : "Genie ran into a problem. Please try again." });
  }
  res.end();
});

export default router;