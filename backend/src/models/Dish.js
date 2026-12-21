import mongoose from "mongoose";

const dishSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true }, // D0001
  restaurant_id: { type: String, index: true },
  name: String,
  veg_type: { type: String, enum: ["veg", "egg", "nonveg"] },
  jain_friendly: Boolean,
  spice_level: Number,
  allergens: [String],
  price: Number,
  prep_minutes: Number,
  rating: Number,
});

export default mongoose.model("Dish", dishSchema);