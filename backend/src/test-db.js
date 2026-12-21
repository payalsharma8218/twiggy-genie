import dns from "dns";
dns.setServers(["8.8.8.8", "1.1.1.1"]);
import "dotenv/config";
import mongoose from "mongoose";

try {
  await mongoose.connect(process.env.MONGODB_URI);
  console.log("MongoDB connected!");
} catch (err) {
  console.log("Connection failed:", err.message);
}
await mongoose.disconnect();
