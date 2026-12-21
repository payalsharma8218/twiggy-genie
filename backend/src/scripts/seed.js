import "../db.js";
import fs from "fs";
import mongoose from "mongoose";
import { connectDB } from "../db.js";
import Restaurant from "../models/Restaurant.js";
import Dish from "../models/Dish.js";

// data folder se JSON file padhne ka chhota function
function readJson(fileName) {
  const text = fs.readFileSync(
    new URL(`../../../data/${fileName}`, import.meta.url),
    "utf-8"
  );
  return JSON.parse(text.replace(/^\uFEFF/, ""));
}

await connectDB();

// purana data hatao, taaki seed baar baar chala sakein
await Restaurant.deleteMany({});
await Dish.deleteMany({});

await Restaurant.insertMany(readJson("restaurants.json"));
await Dish.insertMany(readJson("dishes.json"));

console.log("Restaurants:", await Restaurant.countDocuments());
console.log("Dishes:", await Dish.countDocuments());

await mongoose.disconnect();