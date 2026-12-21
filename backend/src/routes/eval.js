import { Router } from "express";
import { z } from "zod";
import User from "../models/User.js";
import { signToken } from "../auth.js";

const router = Router();

const profileSchema = z.object({
  diet: z.enum(["veg", "jain", "eggetarian", "nonveg"]),
  allergens: z.array(z.string()).default([]),
  city: z.string(),
  budget: z.number().positive().default(500),
});

router.post("/token", async (req, res) => {
  const parsed = profileSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid profile", details: parsed.error.issues });
  }

  const { diet, allergens, city, budget } = parsed.data;
  const user = await User.create({
    name: "eval-user",
    diet,
    allergens: allergens.map((a) => a.trim().toLowerCase()),
    city,
    budget,
  });

  res.json({ token: signToken(user._id.toString()) });
});

export default router;