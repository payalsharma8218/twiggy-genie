import Restaurant from "../models/Restaurant.js";
import Dish from "../models/Dish.js";
import { distanceKm, travelMinutes, userLocation } from "../geo.js";
import { AppError } from "./commerce.js";

const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export async function searchRestaurants(user, f = {}) {
  const { cuisine, veg, minRating, maxPrice, maxEta, minSpice, q, dish, city } = f;

  const rFilter = {};
  const useCity = city || user.city;
  if (useCity) rFilter.city = useCity;
  if (cuisine) rFilter.cuisine = new RegExp(escapeRegex(cuisine), "i");
  if (q) rFilter.name = new RegExp(escapeRegex(q), "i");
  if (minRating) rFilter.rating = { $gte: Number(minRating) };

  const restaurants = await Restaurant.find(rFilter).lean();
  const ids = restaurants.map((r) => r.id);

  const dishMatch = { restaurant_id: { $in: ids } };
  if (veg === true) dishMatch.veg_type = "veg";
  if (maxPrice) dishMatch.price = { $lte: Number(maxPrice) };
  if (minSpice != null) dishMatch.spice_level = { $gte: Number(minSpice) };
  if (dish) dishMatch.name = new RegExp(escapeRegex(dish), "i");

  const stats = await Dish.aggregate([
    { $match: dishMatch },
    {
      $group: {
        _id: "$restaurant_id",
        avgPrep: { $avg: "$prep_minutes" },
        minPrice: { $min: "$price" },
        matchingDishes: { $sum: 1 },
      },
    },
  ]);
  const statMap = new Map(stats.map((s) => [s._id, s]));
  const loc = await userLocation(user, city);

  let results = restaurants
    .filter((r) => statMap.has(r.id))
    .map((r) => {
      const s = statMap.get(r.id);
      const km = loc ? distanceKm(loc.lat, loc.lng, r.lat, r.lng) : null;
      return {
        id: r.id,
        name: r.name,
        city: r.city,
        cuisine: r.cuisine,
        rating: r.rating,
        is_open: r.is_open,
        open_hours: r.open_hours,
        price_band: r.price_band,
        distance_km: km != null ? Math.round(km * 10) / 10 : null,
        eta_minutes: Math.round(s.avgPrep + (km != null ? travelMinutes(km) : 15)),
        min_price: s.minPrice,
        matching_dishes: s.matchingDishes,
      };
    });

  if (maxEta) results = results.filter((r) => r.eta_minutes <= Number(maxEta));
  results.sort((a, b) => a.eta_minutes - b.eta_minutes);
  return { count: results.length, restaurants: results.slice(0, 15) };
}

export async function getMenu(user, restaurantId) {
  const restaurant = await Restaurant.findOne({ id: String(restaurantId) }).lean();
  if (!restaurant) throw new AppError("RESTAURANT_NOT_FOUND", "Restaurant not found", 404);

  const dishes = await Dish.find({ restaurant_id: restaurant.id }).lean();
  const loc = await userLocation(user);
  const km = loc ? distanceKm(loc.lat, loc.lng, restaurant.lat, restaurant.lng) : null;
  const travel = km != null ? travelMinutes(km) : 15;

  return {
    restaurant: {
      id: restaurant.id,
      name: restaurant.name,
      cuisine: restaurant.cuisine,
      city: restaurant.city,
      rating: restaurant.rating,
      is_open: restaurant.is_open,
      open_hours: restaurant.open_hours,
    },
    dishes: dishes.map((d) => ({
      id: d.id,
      name: d.name,
      veg_type: d.veg_type,
      jain_friendly: d.jain_friendly,
      spice_level: d.spice_level,
      allergens: d.allergens,
      price: d.price,
      rating: d.rating,
      eta_minutes: d.prep_minutes + travel,
    })),
  };
}