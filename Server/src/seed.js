import "dotenv/config";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import { connectDB } from "./config/db.js";
import { User } from "./models/User.js";
import { Match } from "./models/Match.js";

async function seed() {
  const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD;

  if (!adminEmail || !adminPassword) {
    throw new Error("ADMIN_EMAIL and ADMIN_PASSWORD must be set in Server/.env");
  }

  await connectDB();

  // 1. Seed the admin account (skip if it already exists)
  const existingAdmin = await User.findOne({ email: adminEmail });

  if (existingAdmin) {
    console.log(`Admin already exists (${adminEmail}) — skipping.`);
  } else {
    const passwordHash = await bcrypt.hash(adminPassword, 10);

    await User.create({
      name: "Krikbuzz Admin",
      email: adminEmail,
      passwordHash,
      role: "admin",
    });

    console.log(`Created admin user: ${adminEmail}`);
  }

  // 2. Seed the initial "demo" match (atomic upsert, won't overwrite live progress)
  const matchResult = await Match.updateOne(
    { _id: "demo" },
    {
      $setOnInsert: {
        _id: "demo",
        title: "IND vs AUS — Live T5 Demo",
        teamA: "IND",
        teamB: "AUS",
        battingTeam: "IND",
        bowlingTeam: "AUS",
        totalOvers: 5,
        status: "live",
        cycle: 1,
        lastSeq: 0,
        currentInnings: 1,
        currentOver: 0,
        inningsSummaries: [],
      },
    },
    { upsert: true, runValidators: true }
  );

  if (matchResult.upsertedCount > 0) {
    console.log('Created demo match (_id: "demo").');
  } else {
    console.log('Demo match (_id: "demo") already exists — skipping.');
  }
}

try {
  await seed();
} catch (err) {
  console.error("Seed failed:", err.message);
  process.exitCode = 1;
} finally {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
    console.log("Disconnected from MongoDB.");
  }
}