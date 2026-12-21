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

export default router;