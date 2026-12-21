import mongoose from "mongoose";

const userSchema = new mongoose.Schema(
  {
    name: String,
    email: { type: String, unique: true, sparse: true },
    passwordHash: String,
    address: String,
    lat: Number,
    lng: Number,
    city: String,
    diet: {
      type: String,
      enum: ["veg", "jain", "eggetarian", "nonveg"],
      default: "nonveg",
    },
    allergens: { type: [String], default: [] },
    budget: { type: Number, default: 500 },
  },
  { timestamps: true }
);

export default mongoose.model("User", userSchema);