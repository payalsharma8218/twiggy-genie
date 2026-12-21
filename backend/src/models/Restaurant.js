import mongoose from "mongoose";

const restaurantSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true }, // R001
  name: String,
  city: { type: String, index: true },
  cuisine: String,
  description: String,
  lat: Number,
  lng: Number,
  rating: Number,
  open_hours: String,
  is_open: Boolean,
  price_band: Number,
});

export default mongoose.model("Restaurant", restaurantSchema);