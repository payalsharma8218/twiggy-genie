import mongoose from "mongoose";

export const STEPS = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"];

const orderSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    restaurant_id: String,
    restaurant_name: String,
    items: [{ dish_id: String, name: String, price: Number, qty: Number, _id: false }],
    total: Number,
    eta_minutes: Number,
    status: { type: String, enum: [...STEPS, "CANCELLED"], default: "PLACED" },
    history: [{ status: String, at: Date, _id: false }],
    placedAt: Date,
  },
  { timestamps: true }
);

export default mongoose.model("Order", orderSchema);