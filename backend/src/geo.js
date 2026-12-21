import Restaurant from "./models/Restaurant.js";

// do jagah ke beech seedhi doori (km), haversine formula
export function distanceKm(lat1, lng1, lat2, lng2) {
  const toRad = (d) => (d * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// travel time: 5 min pickup + 4 min har km
export function travelMinutes(km) {
  return Math.round(5 + km * 4);
}

// user ki location: profile mein lat/lng ho toh wahi, warna uske city ke restaurants ka beech ka point
export async function userLocation(user, cityOverride) {
  if (!cityOverride && user.lat != null && user.lng != null) {
    return { lat: user.lat, lng: user.lng };
  }
  const city = cityOverride || user.city;
  if (!city) return null;
  const list = await Restaurant.find({ city }, "lat lng").lean();
  if (!list.length) return null;
  return {
    lat: list.reduce((s, r) => s + r.lat, 0) / list.length,
    lng: list.reduce((s, r) => s + r.lng, 0) / list.length,
  };
}