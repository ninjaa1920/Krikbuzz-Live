import { Match } from "../models/Match.js";
import { Ball } from "../models/Ball.js";
import {
  Prediction,
  getRunsBucket,
  scoreBucketPrediction,
} from "../models/Prediction.js";
import { broadcastToMatch } from "./socketServer.js";
import {
  generateBallCommentary,
  generateInningsHighlights,
} from "./aiService.js";

const DEMO_MATCH_ID = process.env.DEMO_MATCH_ID || "demo";
const AUTO_LOOP_DEMO = process.env.AUTO_LOOP_DEMO !== "false";
const LOOP_DELAY_MS = Math.max(2000, Number(process.env.LOOP_DELAY_MS) || 5000);
const DEFAULT_INTERVAL_MS = 2500;
const COMMENTARY_COOLDOWN_MS = 15_000;

// Active timers & runtime tracking
const timers = new Map();
const loopTimers = new Map();
const intervalByMatch = new Map();
const busyMatches = new Set();
let lastCommentaryCallAt = 0;

const TEAM_PLAYERS = {
  IND: [
    "Rohit",
    "Gill",
    "Virat",
    "Surya",
    "Hardik",
    "Jadeja",
    "Bumrah",
    "Shami",
    "Kuldeep",
    "Siraj",
    "Pant",
  ],
  AUS: [
    "Warner",
    "Head",
    "Smith",
    "Maxwell",
    "Marsh",
    "Inglis",
    "Cummins",
    "Starc",
    "Zampa",
    "Hazlewood",
    "Stoinis",
  ],
};

const WICKET_TYPES = ["bowled", "caught", "lbw", "run_out"];

function getTeamPlayers(teamCode) {
  return (
    TEAM_PLAYERS[teamCode] || [
      `${teamCode} Player 1`,
      `${teamCode} Player 2`,
      `${teamCode} Player 3`,
      `${teamCode} Player 4`,
      `${teamCode} Player 5`,
      `${teamCode} Player 6`,
    ]
  );
}

function formatOvers(legalBalls) {
  return `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
}

function pickRandomBall() {
  const r = Math.random();

  if (r < 0.22) {
    return {
      isLegal: true,
      runsOffBat: 0,
      extras: 0,
      totalRuns: 0,
      extraType: "none",
      isWicket: false,
      wicketType: "none",
      outcome: "0",
      text: "Dot ball! Tight line and length.",
    };
  }
  if (r < 0.5) {
    return {
      isLegal: true,
      runsOffBat: 1,
      extras: 0,
      totalRuns: 1,
      extraType: "none",
      isWicket: false,
      wicketType: "none",
      outcome: "1",
      text: "Pushed into the gap for a quick single.",
    };
  }
  if (r < 0.64) {
    return {
      isLegal: true,
      runsOffBat: 2,
      extras: 0,
      totalRuns: 2,
      extraType: "none",
      isWicket: false,
      wicketType: "none",
      outcome: "2",
      text: "Placed wide of the fielder, they come back for two.",
    };
  }
  if (r < 0.67) {
    return {
      isLegal: true,
      runsOffBat: 3,
      extras: 0,
      totalRuns: 3,
      extraType: "none",
      isWicket: false,
      wicketType: "none",
      outcome: "3",
      text: "Chased down near the boundary — three runs taken.",
    };
  }
  if (r < 0.8) {
    return {
      isLegal: true,
      runsOffBat: 4,
      extras: 0,
      totalRuns: 4,
      extraType: "none",
      isWicket: false,
      wicketType: "none",
      outcome: "4",
      text: "FOUR! Timed cleanly to the rope.",
    };
  }
  if (r < 0.87) {
    return {
      isLegal: true,
      runsOffBat: 6,
      extras: 0,
      totalRuns: 6,
      extraType: "none",
      isWicket: false,
      wicketType: "none",
      outcome: "6",
      text: "SIX! Launched deep into the stands!",
    };
  }
  if (r < 0.93) {
    const wicketType =
      WICKET_TYPES[Math.floor(Math.random() * WICKET_TYPES.length)];
    return {
      isLegal: true,
      runsOffBat: 0,
      extras: 0,
      totalRuns: 0,
      extraType: "none",
      isWicket: true,
      wicketType,
      outcome: "W",
      text: `WICKET! Out (${wicketType.replace("_", " ")})!`,
    };
  }
  if (r < 0.97) {
    return {
      isLegal: false,
      runsOffBat: 0,
      extras: 1,
      totalRuns: 1,
      extraType: "wide",
      isWicket: false,
      wicketType: "none",
      outcome: "WD",
      text: "Wide ball! One extra run added.",
    };
  }
  return {
    isLegal: false,
    runsOffBat: 0,
    extras: 1,
    totalRuns: 1,
    extraType: "no_ball",
    isWicket: false,
    wicketType: "none",
    outcome: "NB",
    text: "No ball! Overstepped — one extra run added.",
  };
}

async function getMaxExistingSeq(matchId, fallbackLastSeq = 0) {
  const maxDoc = await Ball.findOne({ matchId: String(matchId) })
    .sort({ seq: -1 })
    .select("seq")
    .lean();
  return Math.max(Number(fallbackLastSeq) || 0, Number(maxDoc?.seq) || 0);
}

async function getMatchScores(matchId, cycle) {
  const stats = await Ball.aggregate([
    { $match: { matchId, cycle } },
    {
      $group: {
        _id: "$innings",
        runs: { $sum: "$totalRuns" },
        wickets: { $sum: { $cond: ["$isWicket", 1, 0] } },
        legalBalls: { $sum: { $cond: ["$isLegal", 1, 0] } },
      },
    },
    { $sort: { _id: 1 } },
  ]);

  return stats.map((item) => ({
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
}

async function computeInningsSummaryStats(
  matchId,
  cycle,
  innings,
  team,
  target = null
) {
  const balls = await Ball.find({ matchId, cycle, innings })
    .sort({ seq: 1 })
    .lean();

  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;
  let fours = 0;
  let sixes = 0;

  const batters = new Map();
  const bowlers = new Map();

  for (const b of balls) {
    runs += b.totalRuns || 0;
    if (b.isWicket) wickets += 1;
    if (b.isLegal) legalBalls += 1;
    if (b.runsOffBat === 4) fours += 1;
    if (b.runsOffBat === 6) sixes += 1;

    if (b.batter) {
      const entry = batters.get(b.batter) || { name: b.batter, runs: 0, balls: 0 };
      entry.runs += b.runsOffBat || 0;
      if (b.extraType !== "wide") entry.balls += 1;
      batters.set(b.batter, entry);
    }

    if (b.bowler) {
      const entry = bowlers.get(b.bowler) || {
        name: b.bowler,
        wickets: 0,
        runsConceded: 0,
      };
      if (b.extraType !== "bye" && b.extraType !== "leg_bye") {
        entry.runsConceded += b.totalRuns || 0;
      }
      if (b.isWicket && b.wicketType !== "run_out") {
        entry.wickets += 1;
      }
      bowlers.set(b.bowler, entry);
    }
  }

  const topBatter =
    [...batters.values()].sort((a, b) => b.runs - a.runs || a.balls - b.balls)[0] ||
    null;

  const topBowler =
    [...bowlers.values()].sort(
      (a, b) => b.wickets - a.wickets || a.runsConceded - b.runsConceded
    )[0] || null;

  return {
    team,
    innings,
    runs,
    wickets,
    overs: formatOvers(legalBalls),
    fours,
    sixes,
    topBatter,
    topBowler,
    target,
  };
}

// M4: Score pending fan predictions using buckets (10 exact, 3 adjacent)
async function scoreOverPredictions(matchId, cycle, innings, over) {
  const pending = await Prediction.find({
    matchId,
    cycle,
    innings,
    over,
    status: "pending",
  });

  if (pending.length === 0) {
    return { scoredCount: 0, actualRuns: null, actualBucket: null };
  }

  const overBalls = await Ball.find({ matchId, cycle, innings, over })
    .select("totalRuns")
    .lean();

  let actualRuns = 0;
  for (const ball of overBalls) {
    actualRuns += ball.totalRuns;
  }

  const fallbackBucket = getRunsBucket(actualRuns);

  for (const pred of pending) {
    const scored = pred.bucket
      ? scoreBucketPrediction(pred.bucket, actualRuns)
      : { actualBucket: fallbackBucket, pointsAwarded: 0 };

    pred.actualRuns = actualRuns;
    pred.actualBucket = scored.actualBucket;
    pred.pointsAwarded = scored.pointsAwarded;
    pred.status = "scored";
    await pred.save();
  }

  broadcastToMatch(matchId, "predictions:scored", {
    innings,
    over,
    actualRuns,
    actualBucket: fallbackBucket,
    scoredCount: pending.length,
  });

  return {
    scoredCount: pending.length,
    actualRuns,
    actualBucket: fallbackBucket,
  };
}

function clearLoopTimer(id) {
  const loopTimer = loopTimers.get(id);
  if (!loopTimer) return false;
  clearTimeout(loopTimer);
  loopTimers.delete(id);
  return true;
}

function scheduleDemoLoop(id, intervalMs) {
  clearLoopTimer(id);

  const timer = setTimeout(async () => {
    loopTimers.delete(id);
    try {
      await resetMatch(id, { preserveAutoLoop: true });
      startSimulator(id, intervalMs);
    } catch (err) {
      console.error(`Demo loop restart failed (${id}):`, err.message);
      broadcastToMatch(id, "simulator:status", { running: false });
    }
  }, LOOP_DELAY_MS);

  loopTimers.set(id, timer);
  broadcastToMatch(id, "simulator:status", {
    running: true,
    restarting: true,
    restartInMs: LOOP_DELAY_MS,
  });
}

// Bowl one delivery (or move from innings_break to 2nd innings)
export async function bowlNextBall(matchId) {
  const id = String(matchId);

  if (busyMatches.has(id)) {
    return { skipped: true, reason: "busy" };
  }

  busyMatches.add(id);

  try {
    const match = await Match.findById(id);
    if (!match) {
      const err = new Error("Match not found");
      err.status = 404;
      throw err;
    }

    if (match.status === "completed") {
      if (!loopTimers.has(id)) {
        stopSimulator(id);
      }
      return { skipped: true, reason: "completed" };
    }

    // If sitting on the innings break, flip to Innings 2 and wait one tick before bowling
    if (match.status === "innings_break") {
      match.status = "live";
      match.currentInnings = 2;
      match.currentOver = 0;
      match.battingTeam = match.teamB;
      match.bowlingTeam = match.teamA;
      await match.save();

      const scores = await getMatchScores(match._id, match.cycle);
      const innings1 = scores.find((s) => s.innings === 1);
      const target = innings1 ? innings1.runs + 1 : null;

      broadcastToMatch(match._id, "match:update", {
        match,
        scores,
        target,
        message: `2nd innings started! ${match.battingTeam} need ${target} to win.`,
      });

      return { transitionedToInnings2: true, match, scores, target };
    }

    const beforeScores = await getMatchScores(match._id, match.cycle);
    const innings1Score = beforeScores.find((s) => s.innings === 1);
    const currentScore = beforeScores.find(
      (s) => s.innings === match.currentInnings
    );

    const legalBallsBefore = currentScore ? currentScore.legalBalls : 0;
    const wicketsBefore = currentScore ? currentScore.wickets : 0;
    const runsBefore = currentScore ? currentScore.runs : 0;

    const inningsBowled = match.currentInnings;
    const over = Math.floor(legalBallsBefore / 6) + 1;
    const ballInOver = (legalBallsBefore % 6) + 1;

    // Self-heal lastSeq after a crash/restart, then reserve the next seq atomically
    const maxSeq = await getMaxExistingSeq(match._id, match.lastSeq);
    if (maxSeq > match.lastSeq) {
      await Match.updateOne(
        { _id: match._id, lastSeq: { $lt: maxSeq } },
        { $set: { lastSeq: maxSeq } }
      );
    }

    const reservedMatch = await Match.findOneAndUpdate(
      { _id: match._id },
      { $inc: { lastSeq: 1 } },
      { returnDocument: "after" }
    );
    const seq = reservedMatch.lastSeq;

    const batters = getTeamPlayers(match.battingTeam);
    const bowlers = getTeamPlayers(match.bowlingTeam);
    const batter = batters[wicketsBefore % batters.length];
    const bowler = bowlers[(over - 1) % bowlers.length];

    const outcome = pickRandomBall();

    const ball = await Ball.create({
      matchId: match._id,
      cycle: match.cycle,
      seq,
      innings: inningsBowled,
      over,
      ballInOver,
      isLegal: outcome.isLegal,
      runsOffBat: outcome.runsOffBat,
      extras: outcome.extras,
      totalRuns: outcome.totalRuns,
      extraType: outcome.extraType,
      isWicket: outcome.isWicket,
      wicketType: outcome.wicketType,
      outcome: outcome.outcome,
      batter,
      bowler,
      commentary: `${bowler} to ${batter}: ${outcome.text}`,
    });

    const runsAfter = runsBefore + outcome.totalRuns;
    const wicketsAfter = wicketsBefore + (outcome.isWicket ? 1 : 0);
    const legalBallsAfter = legalBallsBefore + (outcome.isLegal ? 1 : 0);

    const overFinished = outcome.isLegal && legalBallsAfter % 6 === 0;
    const allOut = wicketsAfter >= 10;
    const oversFinished = legalBallsAfter >= match.totalOvers * 6;
    const target =
      inningsBowled === 2 && innings1Score ? innings1Score.runs + 1 : null;
    const targetChased = target !== null && runsAfter >= target;
    const inningsEnded = allOut || oversFinished || targetChased;

    match.currentOver = over;

    let matchResult = null;
    const battingTeamThisInnings = match.battingTeam;

    if (inningsEnded) {
      if (inningsBowled === 1) {
        match.status = "innings_break";
      } else {
        if (targetChased) {
          const wicketsLeft = 10 - wicketsAfter;
          matchResult = `${match.battingTeam} won by ${wicketsLeft} ${wicketsLeft === 1 ? "wicket" : "wickets"}`;
        } else if (innings1Score && runsAfter === innings1Score.runs) {
          matchResult = "Match tied";
        } else {
          const margin = (innings1Score ? innings1Score.runs : 0) - runsAfter;
          matchResult = `${match.bowlingTeam} won by ${margin} ${margin === 1 ? "run" : "runs"}`;
        }
        match.status = "completed";
      }
    }

    const savedMatch = await Match.findOneAndUpdate(
      { _id: match._id },
      { $set: { currentOver: over, status: match.status } },
      { returnDocument: "after" }
    );
    let latestMatch = savedMatch;

    const scores = await getMatchScores(match._id, match.cycle);

    // Push ball IMMEDIATELY so LLM commentary never blocks the live feed
    broadcastToMatch(match._id, "ball", {
      ball,
      match: savedMatch,
      scores,
      target,
    });

    // M6(a): Fire-and-forget AI commentary update (key balls + cooldown for free quota)
    const isKeyBall =
      ball.isWicket || ball.runsOffBat === 4 || ball.runsOffBat === 6;
    const now = Date.now();

    if (isKeyBall && now - lastCommentaryCallAt >= COMMENTARY_COOLDOWN_MS) {
      lastCommentaryCallAt = now;
      generateBallCommentary(ball)
        .then(async (aiLine) => {
          if (!aiLine || aiLine === ball.commentary) return;
          await Ball.updateOne(
            { _id: ball._id },
            { $set: { commentary: aiLine } }
          );
          broadcastToMatch(match._id, "ball:commentary", {
            ballId: ball._id,
            cycle: ball.cycle,
            seq: ball.seq,
            commentary: aiLine,
          });
        })
        .catch((err) => {
          console.warn("Async commentary update skipped:", err.message);
        });
    }

    let predictionResult = { scoredCount: 0, actualRuns: null };
    if (overFinished || inningsEnded) {
      predictionResult = await scoreOverPredictions(
        match._id,
        match.cycle,
        inningsBowled,
        over
      );
    }

    // G2: Save 3-highlight innings summary after ball broadcast
    if (inningsEnded) {
      const targetForSummary = inningsBowled === 1 ? runsAfter + 1 : target;
      const stats = await computeInningsSummaryStats(
        match._id,
        match.cycle,
        inningsBowled,
        battingTeamThisInnings,
        targetForSummary
      );
      const highlightsList = await generateInningsHighlights(stats);

      const matchWithSummary = await Match.findOneAndUpdate(
        { _id: match._id },
        {
          $push: {
            inningsSummaries: {
              cycle: match.cycle,
              innings: inningsBowled,
              highlights: highlightsList.join("\n"),
              createdAt: new Date(),
            },
          },
        },
        { returnDocument: "after" }
      );
      latestMatch = matchWithSummary;

      if (match.status === "innings_break") {
        broadcastToMatch(match._id, "match:update", {
          match: matchWithSummary,
          scores,
          target: runsAfter + 1,
          highlights: highlightsList,
          message: "Innings break! 2nd innings starts shortly.",
        });
      } else if (match.status === "completed") {
        const wasRunning = timers.has(id);
        const savedInterval = intervalByMatch.get(id) || DEFAULT_INTERVAL_MS;

        broadcastToMatch(match._id, "match:completed", {
          match: matchWithSummary,
          scores,
          result: matchResult,
          highlights: highlightsList,
        });

        const existingTimer = timers.get(id);
        if (existingTimer) {
          clearInterval(existingTimer);
          timers.delete(id);
        }

        if (wasRunning && id === DEMO_MATCH_ID && AUTO_LOOP_DEMO) {
          scheduleDemoLoop(id, savedInterval);
        } else {
          broadcastToMatch(id, "simulator:status", { running: false });
        }
      }
    }

    return {
      ball,
      match: latestMatch,
      scores,
      target,
      result: matchResult,
      predictionsScored: predictionResult.scoredCount,
    };
  } finally {
    busyMatches.delete(id);
  }
}

export function isSimulatorRunning(matchId) {
  const id = String(matchId);
  return timers.has(id) || loopTimers.has(id);
}

export function startSimulator(matchId, intervalMs = DEFAULT_INTERVAL_MS) {
  const id = String(matchId);
  clearLoopTimer(id);

  if (timers.has(id)) {
    return false;
  }

  const safeInterval = Math.max(1000, Number(intervalMs) || DEFAULT_INTERVAL_MS);
  intervalByMatch.set(id, safeInterval);

  const timer = setInterval(() => {
    bowlNextBall(id).catch((err) => {
      console.error(`Simulator error (${id}):`, err.message);
      stopSimulator(id);
    });
  }, safeInterval);

  timers.set(id, timer);
  broadcastToMatch(id, "simulator:status", {
    running: true,
    intervalMs: safeInterval,
  });

  return true;
}

export function stopSimulator(matchId) {
  const id = String(matchId);
  const timer = timers.get(id);
  let stopped = false;

  if (timer) {
    clearInterval(timer);
    timers.delete(id);
    stopped = true;
  }

  if (clearLoopTimer(id)) {
    stopped = true;
  }

  if (stopped) {
    broadcastToMatch(id, "simulator:status", { running: false });
  }

  return stopped;
}

export async function resetMatch(matchId, { preserveAutoLoop = false } = {}) {
  const id = String(matchId);

  if (busyMatches.has(id)) {
    const err = new Error(
      "Match is currently bowling a ball, try again shortly"
    );
    err.status = 409;
    throw err;
  }

  if (!preserveAutoLoop) {
    stopSimulator(id);
  }

  const match = await Match.findById(id);
  if (!match) {
    const err = new Error("Match not found");
    err.status = 404;
    throw err;
  }

  // Keep seq strictly monotonic across cycles so since=<seq> replay never breaks on loop
  const maxSeq = await getMaxExistingSeq(match._id, match.lastSeq);

  match.cycle += 1;
  match.lastSeq = maxSeq;
  match.currentInnings = 1;
  match.currentOver = 0;
  match.battingTeam = match.teamA;
  match.bowlingTeam = match.teamB;
  match.status = "live";

  await match.save();

  broadcastToMatch(match._id, "match:reset", {
    match,
    scores: [],
  });

  return match;
}