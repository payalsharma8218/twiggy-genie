import mongoose from "mongoose";

const cartSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, unique: true },
    restaurant_id: String,
    items: [{ dish_id: String, qty: Number, _id: false }],
  },
  { timestamps: true }
);

export default mongoose.model("Cart", cartSchema);