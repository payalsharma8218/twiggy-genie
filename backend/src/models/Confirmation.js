import mongoose from "mongoose";

const confirmationSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    confirmation_id: { type: String, required: true, unique: true },
    cart_hash: String,
    total: Number,
    expiresAt: Date,
    used: { type: Boolean, default: false },
  },
  { timestamps: true }
);

export default mongoose.model("Confirmation", confirmationSchema);