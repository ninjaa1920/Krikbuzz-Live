import "dotenv/config";
import http from "http";
import express from "express";
import cors from "cors";
import mongoose from "mongoose";
import { connectDB } from "./config/db.js";
import { Match } from "./models/Match.js";
import authRouter from "./routes/auth.js";
import matchesRouter from "./routes/matches.js";
import predictionsRouter from "./routes/predictions.js";
import chatRouter from "./routes/chat.js";
import adminRouter from "./routes/admin.js";
import { initWebSocket } from "./services/socketServer.js";
import { resetMatch, startSimulator } from "./services/ballSimulator.js";

const app = express();
const server = http.createServer(app);

const PORT = Number(process.env.PORT) || 4000;
const DEMO_MATCH_ID = process.env.DEMO_MATCH_ID || "demo";
const AUTO_START_DEMO = process.env.AUTO_START_DEMO !== "false";
const SIMULATOR_INTERVAL_MS = Math.max(
  1000,
  Number(process.env.SIMULATOR_INTERVAL_MS) || 2500
);

const allowedOrigins = (process.env.CLIENT_ORIGIN || "http://localhost:5173")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

// Global middleware
app.use(
  cors({
    origin: allowedOrigins,
    credentials: true,
  })
);
app.use(express.json());

// Health check (matches required contract { "status": "ok" })
app.get("/api/health", (_req, res) => {
  const isDbConnected = mongoose.connection.readyState === 1;

  res.status(isDbConnected ? 200 : 503).json({
    status: isDbConnected ? "ok" : "error",
    ok: isDbConnected,
    db: isDbConnected ? "connected" : "disconnected",
  });
});

// Routes
app.use("/api/auth", authRouter);
app.use("/api/matches", matchesRouter);
app.use("/api/matches", predictionsRouter);
app.use("/api/matches", chatRouter);
app.use("/api/admin", adminRouter);

// 404 fallback (keep below all routes)
app.use((req, res) => {
  res.status(404).json({
    error: `Route not found: ${req.method} ${req.originalUrl}`,
  });
});

// Global error handler
app.use((err, _req, res, _next) => {
  console.error("Server error:", err.message);
  res.status(err.status || 500).json({
    error: err.status ? err.message : "Internal server error",
  });
});

async function startDemoSimulatorIfPresent() {
  if (!AUTO_START_DEMO) return;

  try {
    const demoMatch = await Match.findById(DEMO_MATCH_ID)
      .select("_id status")
      .lean();

    if (!demoMatch) {
      console.warn(
        `Demo match "${DEMO_MATCH_ID}" not found; skipping simulator auto-start.`
      );
      return;
    }

    if (demoMatch.status === "completed") {
      await resetMatch(DEMO_MATCH_ID);
    }

    startSimulator(DEMO_MATCH_ID, SIMULATOR_INTERVAL_MS);
    console.log(
      `Demo simulator auto-started (${DEMO_MATCH_ID}, every ${SIMULATOR_INTERVAL_MS}ms)`
    );
  } catch (err) {
    console.error("Failed to auto-start demo simulator:", err.message);
  }
}

async function startServer() {
  try {
    await connectDB();
    initWebSocket(server);
    server.listen(PORT, () => {
      console.log(`Server listening on http://localhost:${PORT}`);
      console.log(`WebSocket listening on ws://localhost:${PORT}/ws`);
      startDemoSimulatorIfPresent();
    });
  } catch (err) {
    console.error("Failed to start server:", err.message);
    process.exit(1);
  }
}

startServer();