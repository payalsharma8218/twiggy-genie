import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import User from "../models/User.js";
import { signToken, requireAuth } from "../auth.js";

const router = Router();

const DIETS = ["veg", "jain", "eggetarian", "nonveg"];

const signupSchema = z.object({
  name: z.string().min(1),
  email: z.string().email(),
  password: z.string().min(6),
  address: z.string().optional(),
  city: z.string().optional(),
  diet: z.enum(DIETS).default("nonveg"),
  allergens: z.array(z.string()).default([]),
  budget: z.number().positive().default(500),
});

const profileSchema = z.object({
  name: z.string().min(1).optional(),
  address: z.string().optional(),
  city: z.string().optional(),
  lat: z.number().optional(),
  lng: z.number().optional(),
  diet: z.enum(DIETS).optional(),
  allergens: z.array(z.string()).optional(),
  budget: z.number().positive().optional(),
});

// password hata ke user ka safe version bhejna
function publicUser(u) {
  return {
    id: u._id,
    name: u.name,
    email: u.email,
    address: u.address,
    city: u.city,
    lat: u.lat,
    lng: u.lng,
    diet: u.diet,
    allergens: u.allergens,
    budget: u.budget,
  };
}

router.post("/signup", async (req, res) => {
  const parsed = signupSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid input", details: parsed.error.issues });
  }
  const data = parsed.data;

  const exists = await User.findOne({ email: data.email.toLowerCase() });
  if (exists) return res.status(409).json({ error: "Email already registered" });

  const user = await User.create({
    name: data.name,
    email: data.email.toLowerCase(),
    passwordHash: await bcrypt.hash(data.password, 10),
    address: data.address,
    city: data.city,
    diet: data.diet,
    allergens: data.allergens.map((a) => a.trim().toLowerCase()),
    budget: data.budget,
  });

  res.status(201).json({ token: signToken(user._id.toString()), user: publicUser(user) });
});

router.post("/login", async (req, res) => {
  const { email, password } = req.body || {};
  const user = email && (await User.findOne({ email: String(email).toLowerCase() }));
  const ok = user && user.passwordHash && (await bcrypt.compare(String(password), user.passwordHash));
  if (!ok) return res.status(401).json({ error: "Wrong email or password" });

  res.json({ token: signToken(user._id.toString()), user: publicUser(user) });
});

router.get("/me", requireAuth, (req, res) => {
  res.json({ user: publicUser(req.user) });
});

router.put("/me", requireAuth, async (req, res) => {
  const parsed = profileSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid input", details: parsed.error.issues });
  }
  const update = parsed.data;
  if (update.allergens) update.allergens = update.allergens.map((a) => a.trim().toLowerCase());

  Object.assign(req.user, update);
  await req.user.save();
  res.json({ user: publicUser(req.user) });
});

export default router;