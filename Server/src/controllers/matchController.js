import {Match} from "../models/Match.js";
import {Ball} from "../models/Ball.js";
export async function listMatches(req,res,next){
    try{
        const matches=await Match.find().sort({id:1}).lean();
        return res.json({matches});
    }catch(err){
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
      overs: `${Math.floor(item.legalBalls / 6)}.${item.legalBalls % 6}`,
    }));

    return res.json({
      match,
      scores,
      recentBalls,
    });
  } catch (err) {
    return next(err);
  }
}

// GET /api/matches/:matchId/balls — ball-by-ball log with optional filters
export async function getMatchBalls(req, res, next) {
  try {
    const { matchId } = req.params;

    const match = await Match.findById(matchId).select("_id cycle").lean();
    if (!match) {
      return res.status(404).json({ error: "Match not found" });
    }

    const filter = {
      matchId: match._id,
      cycle: match.cycle,
    };

    if (req.query.cycle !== undefined) {
      const cycle = Number(req.query.cycle);
      if (!Number.isInteger(cycle) || cycle < 1) {
        return res.status(400).json({ error: "cycle must be a positive integer" });
      }
      filter.cycle = cycle;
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
        return res.status(400).json({ error: "over must be a positive integer" });
      }
      filter.over = over;
    }

    let limit = 50;
    if (req.query.limit !== undefined) {
      const parsedLimit = Number(req.query.limit);
      if (!Number.isInteger(parsedLimit) || parsedLimit < 1) {
        return res.status(400).json({ error: "limit must be a positive integer" });
      }
      limit = Math.min(parsedLimit, 200);
    }

    const balls = await Ball.find(filter)
      .sort({ seq: -1 })
      .limit(limit)
      .lean();

    return res.json({
      matchId: match._id,
      cycle: filter.cycle,
      count: balls.length,
      balls,
    });
  } catch (err) {
    return next(err);
  }
}