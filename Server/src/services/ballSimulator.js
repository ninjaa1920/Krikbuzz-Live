import { Match } from "../models/Match.js";
import { Ball } from "../models/Ball.js";
import { Prediction } from "../models/Prediction.js";
import { broadcastToMatch } from "./socketServer.js";

// Active setInterval timers: matchId -> timer ID
const timers = new Map();

// Simple lock so two balls cannot bowl at the exact same moment
const busyMatches = new Set();

const TEAM_PLAYERS = {
  IND: ["Rohit", "Gill", "Virat", "Surya", "Hardik", "Jadeja", "Bumrah", "Shami", "Kuldeep", "Siraj", "Pant"],
  AUS: ["Warner", "Head", "Smith", "Maxwell", "Marsh", "Inglis", "Cummins", "Starc", "Zampa", "Hazlewood", "Stoinis"],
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

// Same score aggregation pattern used in matchController.js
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
  }));
}

// Score all pending fan predictions once an over (or innings) finishes
async function scoreOverPredictions(matchId, cycle, innings, over) {
  const pending = await Prediction.find({
    matchId,
    cycle,
    innings,
    over,
    status: "pending",
  });

  if (pending.length === 0) {
    return { scoredCount: 0, actualRuns: null };
  }

  const overBalls = await Ball.find({ matchId, cycle, innings, over })
    .select("totalRuns")
    .lean();

  let actualRuns = 0;
  for (const ball of overBalls) {
    actualRuns += ball.totalRuns;
  }

  // Exact guess = 50 pts, minus 10 pts per run off (minimum 0)
  for (const pred of pending) {
    const diff = Math.abs(pred.predictedRuns - actualRuns);
    pred.actualRuns = actualRuns;
    pred.pointsAwarded = Math.max(0, 50 - diff * 10);
    pred.status = "scored";
    await pred.save();
  }

  broadcastToMatch(matchId, "predictions:scored", {
    innings,
    over,
    actualRuns,
    scoredCount: pending.length,
  });

  return { scoredCount: pending.length, actualRuns };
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
      stopSimulator(id);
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
    const seq = match.lastSeq + 1;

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

    match.lastSeq = seq;
    match.currentOver = over; // Locks predictions for this over once bowling starts

    let matchResult = null;

    if (inningsEnded) {
      const oversText = formatOvers(legalBallsAfter);

      if (inningsBowled === 1) {
        match.status = "innings_break";
        match.inningsSummaries.push({
          cycle: match.cycle,
          innings: 1,
          highlights: `${match.battingTeam} scored ${runsAfter}/${wicketsAfter} in ${oversText} overs. Target for ${match.bowlingTeam}: ${runsAfter + 1}.`,
          createdAt: new Date(),
        });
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
        match.inningsSummaries.push({
          cycle: match.cycle,
          innings: 2,
          highlights: `${match.battingTeam} scored ${runsAfter}/${wicketsAfter} in ${oversText} overs. ${matchResult}.`,
          createdAt: new Date(),
        });
      }
    }

    await match.save();

    const scores = await getMatchScores(match._id, match.cycle);

    broadcastToMatch(match._id, "ball:new", {
      ball,
      match,
      scores,
      target,
    });

    let predictionResult = { scoredCount: 0, actualRuns: null };
    if (overFinished || inningsEnded) {
      predictionResult = await scoreOverPredictions(
        match._id,
        match.cycle,
        inningsBowled,
        over
      );
    }

    if (match.status === "innings_break") {
      broadcastToMatch(match._id, "match:update", {
        match,
        scores,
        target: runsAfter + 1,
        message: "Innings break! 2nd innings starts shortly.",
      });
    } else if (match.status === "completed") {
      broadcastToMatch(match._id, "match:completed", {
        match,
        scores,
        result: matchResult,
      });
      stopSimulator(id);
    }

    return {
      ball,
      match,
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
  return timers.has(String(matchId));
}

export function startSimulator(matchId, intervalMs = 3000) {
  const id = String(matchId);

  if (timers.has(id)) {
    return false; // Already running
  }

  const safeInterval = Math.max(1000, Number(intervalMs) || 3000);

  const timer = setInterval(() => {
    bowlNextBall(id).catch((err) => {
      console.error(`Simulator error (${id}):`, err.message);
      stopSimulator(id);
    });
  }, safeInterval);

  timers.set(id, timer);
  broadcastToMatch(id, "simulator:status", { running: true, intervalMs: safeInterval });

  return true;
}

export function stopSimulator(matchId) {
  const id = String(matchId);
  const timer = timers.get(id);

  if (!timer) {
    return false; // Was not running
  }

  clearInterval(timer);
  timers.delete(id);
  broadcastToMatch(id, "simulator:status", { running: false });

  return true;
}

export async function resetMatch(matchId) {
  const id = String(matchId);

  if (busyMatches.has(id)) {
    const err = new Error("Match is currently bowling a ball, try again shortly");
    err.status = 409;
    throw err;
  }

  stopSimulator(id);

  const match = await Match.findById(id);
  if (!match) {
    const err = new Error("Match not found");
    err.status = 404;
    throw err;
  }

  // Old balls and predictions stay stored under the previous cycle number
  match.cycle += 1;
  match.lastSeq = 0;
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