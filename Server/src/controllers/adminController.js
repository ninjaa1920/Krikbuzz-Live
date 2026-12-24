import { Match } from "../models/Match.js";
import {
  bowlNextBall,
  startSimulator,
  stopSimulator,
  resetMatch,
  isSimulatorRunning,
} from "../services/ballSimulator.js";

// GET /api/admin/matches/:matchId/status — check match state and if auto-bowler is running
export async function getMatchAdminStatus(req, res, next) {
  try {
    const { matchId } = req.params;

    const match = await Match.findById(matchId).lean();
    if (!match) {
      return res.status(404).json({ error: "Match not found" });
    }

    return res.json({
      matchId: match._id,
      running: isSimulatorRunning(match._id),
      status: match.status,
      cycle: match.cycle,
      currentInnings: match.currentInnings,
      currentOver: match.currentOver,
      lastSeq: match.lastSeq,
    });
  } catch (err) {
    return next(err);
  }
}

// POST /api/admin/matches/:matchId/start — start automatic ball bowling
export async function startMatchSimulation(req, res, next) {
  try {
    const { matchId } = req.params;
    const { intervalMs } = req.body || {};

    let interval = 3000;
    if (intervalMs !== undefined) {
      const parsed = Number(intervalMs);
      if (!Number.isInteger(parsed) || parsed < 1000 || parsed > 60000) {
        return res.status(400).json({
          error: "intervalMs must be an integer between 1000 and 60000",
        });
      }
      interval = parsed;
    }

    const match = await Match.findById(matchId)
      .select("_id status cycle")
      .lean();

    if (!match) {
      return res.status(404).json({ error: "Match not found" });
    }

    if (match.status === "completed") {
      return res.status(400).json({
        error: "Match is already completed. Reset the match to start a new cycle.",
      });
    }

    const started = startSimulator(match._id, interval);

    if (!started) {
      return res.json({
        matchId: match._id,
        running: true,
        message: "Simulator is already running",
      });
    }

    return res.json({
      matchId: match._id,
      running: true,
      intervalMs: interval,
      message: "Simulator started",
    });
  } catch (err) {
    return next(err);
  }
}

// POST /api/admin/matches/:matchId/pause — pause automatic ball bowling
export async function pauseMatchSimulation(req, res, next) {
  try {
    const { matchId } = req.params;

    const match = await Match.findById(matchId)
      .select("_id status cycle")
      .lean();

    if (!match) {
      return res.status(404).json({ error: "Match not found" });
    }

    const stopped = stopSimulator(match._id);

    return res.json({
      matchId: match._id,
      running: false,
      message: stopped ? "Simulator paused" : "Simulator was already paused",
    });
  } catch (err) {
    return next(err);
  }
}

// POST /api/admin/matches/:matchId/bowl — manually bowl one ball (or start 2nd innings)
export async function bowlSingleBall(req, res, next) {
  try {
    const { matchId } = req.params;

    const outcome = await bowlNextBall(matchId);

    if (outcome.skipped) {
      if (outcome.reason === "busy") {
        return res.status(409).json({
          error: "Match is currently bowling a ball, try again shortly",
        });
      }
      return res.status(400).json({
        error: "Match is already completed. Reset the match to play again.",
      });
    }

    return res.json(outcome);
  } catch (err) {
    return next(err);
  }
}

// POST /api/admin/matches/:matchId/reset — stop simulator and start a fresh cycle
export async function resetMatchSimulation(req, res, next) {
  try {
    const { matchId } = req.params;

    const match = await resetMatch(matchId);

    return res.json({
      matchId: match._id,
      running: false,
      match,
      message: `Match reset to cycle ${match.cycle}`,
    });
  } catch (err) {
    return next(err);
  }
}