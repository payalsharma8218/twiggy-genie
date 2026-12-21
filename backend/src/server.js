import "dotenv/config";
import express from "express";
import cors from "cors";
import { connectDB } from "./db.js";
import evalRoutes from "./routes/eval.js";
import authRoutes from "./routes/auth.js";
import restaurantRoutes from "./routes/restaurants.js";

const app = express();
app.use(cors());
app.use(express.json());

app.get("/health", (req, res) => res.json({ ok: true }));
app.use("/api/eval", evalRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/restaurants", restaurantRoutes);

await connectDB();
const port = process.env.PORT || 4000;
app.listen(port, () => console.log(`Server running on http://localhost:${port}`));