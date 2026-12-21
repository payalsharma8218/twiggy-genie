import { Router } from "express";
import Restaurant from "../models/Restaurant.js";
import Dish from "../models/Dish.js";
import { requireAuth } from "../auth.js";
import { distanceKm, travelMinutes, userLocation } from "../geo.js";

const router = Router();
router.use(requireAuth);

const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// GET /api/restaurants?cuisine=&veg=true&maxPrice=300&minRating=4&maxEta=40&q=&city=
router.get("/", async (req, res) => {
  const { cuisine, veg, minRating, maxPrice, maxEta, q, city } = req.query;

  const rFilter = {};
  const useCity = city || req.user.city;
  if (useCity) rFilter.city = useCity;
  if (cuisine) rFilter.cuisine = new RegExp(escapeRegex(cuisine), "i");
  if (q) rFilter.name = new RegExp(escapeRegex(q), "i");
  if (minRating) rFilter.rating = { $gte: Number(minRating) };

  const restaurants = await Restaurant.find(rFilter).lean();
  const ids = restaurants.map((r) => r.id);

  // dish-level filters (veg / price) ke hisaab se har restaurant ka summary
  const dishMatch = { restaurant_id: { $in: ids } };
  if (veg === "true") dishMatch.veg_type = "veg";
  if (maxPrice) dishMatch.price = { $lte: Number(maxPrice) };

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

  const loc = await userLocation(req.user, city);

  let results = restaurants
    .filter((r) => statMap.has(r.id)) // jisme match karne wali dish ho
    .map((r) => {
      const s = statMap.get(r.id);
      const km = loc ? distanceKm(loc.lat, loc.lng, r.lat, r.lng) : null;
      const eta = Math.round(s.avgPrep + (km != null ? travelMinutes(km) : 15));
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
        eta_minutes: eta,
        min_price: s.minPrice,
        matching_dishes: s.matchingDishes,
      };
    });

  if (maxEta) results = results.filter((r) => r.eta_minutes <= Number(maxEta));
  results.sort((a, b) => a.eta_minutes - b.eta_minutes);

  res.json({ count: results.length, restaurants: results.slice(0, 30) });
});

// GET /api/restaurants/R001/menu
router.get("/:id/menu", async (req, res) => {
  const restaurant = await Restaurant.findOne({ id: req.params.id }).lean();
  if (!restaurant) return res.status(404).json({ error: "Restaurant not found" });

  const dishes = await Dish.find({ restaurant_id: restaurant.id }).lean();
  const loc = await userLocation(req.user);
  const km = loc ? distanceKm(loc.lat, loc.lng, restaurant.lat, restaurant.lng) : null;
  const travel = km != null ? travelMinutes(km) : 15;

  res.json({
    restaurant: {
      id: restaurant.id,
      name: restaurant.name,
      cuisine: restaurant.cuisine,
      city: restaurant.city,
      rating: restaurant.rating,
      is_open: restaurant.is_open,
      open_hours: restaurant.open_hours,
      description: restaurant.description,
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
  });
});

export default router;