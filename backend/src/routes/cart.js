import { Router } from "express";
import { requireAuth } from "../auth.js";
import { handle, viewCart, addToCart, setQuantity, clearCart } from "../services/commerce.js";

const router = Router();
router.use(requireAuth);

router.get("/", handle(async (req, res) => res.json(await viewCart(req.user))));

router.post("/items", handle(async (req, res) => {
  const { dish_id, quantity = 1 } = req.body || {};
  res.status(201).json(await addToCart(req.user, dish_id, quantity));
}));

router.put("/items/:dishId", handle(async (req, res) => {
  res.json(await setQuantity(req.user, req.params.dishId, (req.body || {}).quantity));
}));

router.delete("/", handle(async (req, res) => res.json(await clearCart(req.user))));

export default router;