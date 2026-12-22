import { Router } from "express";
import { requireAuth } from "../auth.js";
import { handle, previewOrder, placeOrder, trackOrder, listOrders, cancelOrder } from "../services/commerce.js";

const router = Router();
router.use(requireAuth);

router.post("/preview", handle(async (req, res) => res.json(await previewOrder(req.user))));

router.post("/", handle(async (req, res) => {
  const { confirmation_id, confirm_high_value } = req.body || {};
  res.status(201).json(await placeOrder(req.user, confirmation_id, confirm_high_value === true));
}));

router.get("/", handle(async (req, res) => res.json({ orders: await listOrders(req.user) })));
router.get("/:id", handle(async (req, res) => res.json(await trackOrder(req.user, req.params.id))));
router.post("/:id/cancel", handle(async (req, res) => res.json(await cancelOrder(req.user, req.params.id))));


/* Stream simulated status changes as they occur. */
router.get("/:id/events", handle(async (req, res) => {
  const first = await trackOrder(req.user, req.params.id);
  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache, no-transform",
    "Connection": "keep-alive",
    "X-Accel-Buffering": "no"
  });
  let closed = false, timer;
  const send = order => res.write("event: order_status\ndata: " + JSON.stringify(order) + "\n\n");
  const finished = status => status === "DELIVERED" || status === "CANCELLED";
  res.on("close", () => { closed = true; clearTimeout(timer); });
  send(first);
  if (finished(first.status)) { res.end(); return; }
  let last = first.status;
  async function tick() {
    if (closed) return;
    try {
      const order = await trackOrder(req.user, req.params.id);
      if (closed) return;
      if (order.status !== last) { last = order.status; send(order); }
      else res.write(": keepalive\n\n");
      if (finished(order.status)) { res.end(); return; }
      timer = setTimeout(tick, 5000);
    } catch {
      if (!closed) res.end();
    }
  }
  timer = setTimeout(tick, 5000);
}));

export default router;