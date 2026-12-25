import { Match } from "../models/Match.js";
import { Ball } from "../models/Ball.js";
import { answerMatchQuestion } from "../services/aiService.js";
import {
  bowlNextBall,
  isSimulatorRunning,
  resetMatch,
  startSimulator,
  stopSimulator,
} from "../services/ballSimulator.js";

function formatOvers(legalBalls) {
  return `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
}

function computeResultFromScores(match, scores) {
  if (match.status !== "completed") return null;

  const inn1 = scores.find((s) => s.innings === 1);
  const inn2 = scores.find((s) => s.innings === 2);
  if (!inn1 || !inn2) return null;

  if (inn2.runs > inn1.runs) {
    const wicketsLeft = Math.max(0, 10 - inn2.wickets);
    return `${match.teamB} won by ${wicketsLeft} ${wicketsLeft === 1 ? "wicket" : "wickets"}`;
  }
  if (inn2.runs === inn1.runs) {
    return "Match tied";
  }
  const margin = inn1.runs - inn2.runs;
  return `${match.teamA} won by ${margin} ${margin === 1 ? "run" : "runs"}`;
}

export async function listMatches(_req, res, next) {
  try {
    const matches = await Match.find().sort({ _id: 1 }).lean();
    return res.json({ matches });
  } catch (err) {
    return next(err);
  }
}

export async function getMatchById(req, res, next) {
  try {
    const { matchId } = req.params;

    const match = await Match.findById(matchId).lean();
    if (!match) {
      return res.status(404).json({ error: "Match not found" });
    }

    const [scoreStats, recentBalls] = await Promise.all([
      Ball.aggregate([
        { $match: { matchId: match._id, cycle: match.cycle } },
        {
          $group: {
            _id: "$innings",
            runs: { $sum: "$totalRuns" },
            wickets: { $sum: { $cond: ["$isWicket", 1, 0] } },
            legalBalls: { $sum: { $cond: ["$isLegal", 1, 0] } },
          },
        },
        { $sort: { _id: 1 } },
      ]),
      Ball.find({ matchId: match._id, cycle: match.cycle })
        .sort({ seq: -1 })
        .limit(18)
        .lean(),
    ]);

    const scores = scoreStats.map((item) => ({
      innings: item._id,
      runs: item.runs,
      wickets: item.wickets,
      legalBalls: item.legalBalls,
      overs: formatOvers(item.legalBalls),
      runRate:
        item.legalBalls > 0
          ? ((item.runs / item.legalBalls) * 6).toFixed(2)
          : "0.00",
    }));

    const innings1 = scores.find((s) => s.innings === 1);
    const target =
      innings1 && (match.status === "innings_break" || match.currentInnings === 2)
        ? innings1.runs + 1
        : null;
    const result = computeResultFromScores(match, scores);

    return res.json({
      match,
      scores,
      recentBalls,
      target,
      result,
    });
  } catch (err) {
    return next(err);
  }
}

// GET /api/matches/:matchId/balls?since=<seq>
export async function getMatchBalls(req, res, next) {
  try {
    const { matchId } = req.params;

    const match = await Match.findById(matchId).select("_id cycle").lean();
    if (!match) {
      return res.status(404).json({ error: "Match not found" });
    }

    const filter = { matchId: match._id };
    let hasSince = false;

    if (req.query.since !== undefined) {
      const since = Number(req.query.since);
      if (!Number.isInteger(since) || since < 0) {
        return res
          .status(400)
          .json({ error: "since must be a non-negative integer" });
      }
      filter.seq = { $gt: since };
      hasSince = true;
    }

    if (req.query.cycle !== undefined) {
      const cycle = Number(req.query.cycle);
      if (!Number.isInteger(cycle) || cycle < 1) {
        return res
          .status(400)
          .json({ error: "cycle must be a positive integer" });
      }
      filter.cycle = cycle;
    } else if (!hasSince) {
      filter.cycle = match.cycle;
    }

    if (req.query.innings !== undefined) {
      const innings = Number(req.query.innings);
      if (innings !== 1 && innings !== 2) {
        return res.status(400).json({ error: "innings must be 1 or 2" });
      }
      filter.innings = innings;
    }

    if (req.query.over !== undefined) {
      const over = Number(req.query.over);
      if (!Number.isInteger(over) || over < 1) {
        return res
          .status(400)
          .json({ error: "over must be a positive integer" });
      }
      filter.over = over;
    }

    let limit = hasSince ? 500 : 50;
    const maxLimit = hasSince ? 1000 : 200;
    if (req.query.limit !== undefined) {
      const parsedLimit = Number(req.query.limit);
      if (!Number.isInteger(parsedLimit) || parsedLimit < 1) {
        return res
          .status(400)
          .json({ error: "limit must be a positive integer" });
      }
      limit = Math.min(parsedLimit, maxLimit);
    }

    const balls = await Ball.find(filter)
      .sort({ seq: hasSince ? 1 : -1 })
      .limit(limit)
      .lean();

    return res.json({
      matchId: match._id,
      cycle: filter.cycle ?? match.cycle,
      count: balls.length,
      balls,
    });
  } catch (err) {
    return next(err);
  }
}

function buildMatchFacts(match, balls) {
  const scoresByInnings = new Map();
  const battersMap = new Map();
  const bowlersMap = new Map();

  let fours = 0;
  let sixes = 0;
  let extrasTotal = 0;
  let wides = 0;
  let noBalls = 0;
  let byes = 0;
  let legByes = 0;

  for (const b of balls) {
    const inn = b.innings;
    const s = scoresByInnings.get(inn) || {
      innings: inn,
      team: inn === 1 ? match.teamA : match.teamB,
      runs: 0,
      wickets: 0,
      legalBalls: 0,
    };
    s.runs += b.totalRuns || 0;
    if (b.isWicket) s.wickets += 1;
    if (b.isLegal) s.legalBalls += 1;
    scoresByInnings.set(inn, s);

    if (b.runsOffBat === 4) fours += 1;
    if (b.runsOffBat === 6) sixes += 1;

    extrasTotal += b.extras || 0;
    if (b.extraType === "wide") wides += b.extras || 1;
    else if (b.extraType === "no_ball") noBalls += b.extras || 1;
    else if (b.extraType === "bye") byes += b.extras || 0;
    else if (b.extraType === "leg_bye") legByes += b.extras || 0;

    const battingTeam = inn === 1 ? match.teamA : match.teamB;
    const bowlingTeam = inn === 1 ? match.teamB : match.teamA;

    if (b.batter) {
      const key = `${battingTeam}:${b.batter}`;
      const bt = battersMap.get(key) || {
        name: b.batter,
        team: battingTeam,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
      };
      bt.runs += b.runsOffBat || 0;
      if (b.extraType !== "wide") bt.balls += 1;
      if (b.runsOffBat === 4) bt.fours += 1;
      if (b.runsOffBat === 6) bt.sixes += 1;
      battersMap.set(key, bt);
    }

    if (b.bowler) {
      const key = `${bowlingTeam}:${b.bowler}`;
      const bw = bowlersMap.get(key) || {
        name: b.bowler,
        team: bowlingTeam,
        wickets: 0,
        runsConceded: 0,
        legalBalls: 0,
      };
      if (b.extraType !== "bye" && b.extraType !== "leg_bye") {
        bw.runsConceded += b.totalRuns || 0;
      }
      if (b.isLegal) bw.legalBalls += 1;
      if (b.isWicket && b.wicketType !== "run_out") bw.wickets += 1;
      bowlersMap.set(key, bw);
    }
  }

  const scores = [...scoresByInnings.values()]
    .sort((a, b) => a.innings - b.innings)
    .map((s) => ({
      ...s,
      overs: formatOvers(s.legalBalls),
      runRate:
        s.legalBalls > 0
          ? ((s.runs / s.legalBalls) * 6).toFixed(2)
          : "0.00",
    }));

  const batters = [...battersMap.values()].sort(
    (a, b) => b.runs - a.runs || a.balls - b.balls
  );

  const bowlers = [...bowlersMap.values()]
    .map((bw) => ({ ...bw, overs: formatOvers(bw.legalBalls) }))
    .sort((a, b) => b.wickets - a.wickets || a.runsConceded - b.runsConceded);

  const inn1 = scores.find((s) => s.innings === 1);
  const target =
    inn1 && (match.status === "innings_break" || match.currentInnings === 2)
      ? inn1.runs + 1
      : null;

  const result = computeResultFromScores(match, scores);

  const recentBalls = balls.slice(-6).map((b) => ({
    seq: b.seq,
    innings: b.innings,
    overBall: `${b.over}.${b.ballInOver}`,
    bowler: b.bowler,
    batter: b.batter,
    outcome: b.outcome,
    totalRuns: b.totalRuns,
    isWicket: b.isWicket,
  }));

  return {
    matchId: match._id,
    cycle: match.cycle,
    teams: { teamA: match.teamA, teamB: match.teamB },
    status: match.status,
    totalOvers: match.totalOvers,
    currentInnings: match.currentInnings,
    battingTeam: match.battingTeam,
    bowlingTeam: match.bowlingTeam,
    scores,
    target,
    result,
    topScorer: batters[0] || null,
    topWicketTaker: bowlers.find((bw) => bw.wickets > 0) || null,
    batters: batters.slice(0, 10),
    bowlers: bowlers.slice(0, 10),
    boundaries: { fours, sixes },
    extras: { total: extrasTotal, wides, noBalls, byes, legByes },
    recentBalls,
  };
}

// POST /api/matches/:matchId/ask — grounded AI Q&A strictly from stored data
export async function askTheMatch(req, res, next) {
  try {
    const { matchId } = req.params;
    const { question } = req.body || {};

    if (typeof question !== "string") {
      return res.status(400).json({ error: "question is required" });
    }

    const cleanQuestion = question.trim();
    if (!cleanQuestion) {
      return res.status(400).json({ error: "question cannot be empty" });
    }
    if (cleanQuestion.length > 400) {
      return res
        .status(400)
        .json({ error: "question cannot exceed 400 characters" });
    }

    const match = await Match.findById(matchId).lean();
    if (!match) {
      return res.status(404).json({ error: "Match not found" });
    }

    const balls = await Ball.find({ matchId: match._id, cycle: match.cycle })
      .sort({ seq: 1 })
      .lean();

    const facts = buildMatchFacts(match, balls);
    const answer = await answerMatchQuestion(cleanQuestion, facts);

    return res.json({
      matchId: match._id,
      cycle: match.cycle,
      answer,
    });
  } catch (err) {
    return next(err);
  }
}

// POST /api/matches/:matchId/simulate (admin only)
export async function simulateMatch(req, res, next) {
  try {
    const { matchId } = req.params;
    const { action, intervalMs } = req.body || {};

    const match = await Match.findById(matchId).select("_id status").lean();
    if (!match) {
      return res.status(404).json({ error: "Match not found" });
    }

    if (action === "pause" || action === "stop") {
      stopSimulator(match._id);
      return res.json({ ok: true, matchId: match._id, running: false });
    }

    if (action === "reset") {
      const reset = await resetMatch(match._id);
      return res.json({
        ok: true,
        matchId: match._id,
        running: false,
        match: reset,
      });
    }

    if (action === "start") {
      startSimulator(match._id, intervalMs);
      return res.json({
        ok: true,
        matchId: match._id,
        running: isSimulatorRunning(match._id),
      });
    }

    if (action === "bowl") {
      const result = await bowlNextBall(match._id);
      return res.json({
        ok: true,
        matchId: match._id,
        running: isSimulatorRunning(match._id),
        ...result,
      });
    }

    // Default contract call: bowl 1 ball immediately and ensure simulator is running
    const result = await bowlNextBall(match._id);
    if (!isSimulatorRunning(match._id) && result?.reason !== "completed") {
      startSimulator(match._id, intervalMs);
    }

    return res.json({
      ok: true,
      matchId: match._id,
      running: isSimulatorRunning(match._id),
      ...result,
    });
  } catch (err) {
    return next(err);
  }
}