import {Match} from "../models/Match.js";
import {Prediction} from "../models/Prediction.js";
import {User} from "../models/User.js";
export async function submitPrediction(req,res,next){
    try{
        const {matchId}=req.params;
        const {innings,over,predictedRuns}=req.body||{};
        if(innings!==1&&innings!==2){
            return res.status(401).json({
                error:"Innings must be 1 or 2",
            });
        }
        if(Number.isInteger(over) || over < 1){
            return res.status(400).json({
                error:"The over must be a positive integer",
            });
        }
        if(!Number.isInteger(predictedRuns) || predictedRuns < 0 || predictedRuns > 60){
            return res.status(400).json({
                error:"Predicted runs must be between 0 to 60",
            });
        }
        const match=await Match.findById(matchId).select("_id status cycle totalOvers currentInnings currentOver").lean();
        if(!match){
            return res.status(400).json({
                error:"Match not found",
            });
        }
        if(match.status!=="live"){
            return res.status(400).json({
                error:"Predictions can only be made when match is live",
            });
        }
        if(over>match.totalOvers){
            return res.status(400).json({
                error:`The over must be less than ${match.totalOvers}`,
            });
        }
        if(innings<match.currentInnings){
            return res.status(400).json({
                error:"Cannot predict for an innings which is already",
            });
        }
        if(innings === match.currentInnings && over <= match.currentOver){
            return res.status(400).json({
                error:"Predictions are already finished for this over",
            });
        }
        const prediction=await Prediction.create({
            matchId:match._id,
            userId:req.user._id,
            cycle:match.cycle,
            innings,
            over,
            predictedRuns,
            status:"Pending",
        });
        return res.status(201).json({prediction});
    }catch(err){
        if(err.code===11000){
            return res.status(409).json({
                error:"You have already submitted the prediction for this over",
            });
        }
        return next(err);
    }
}
export async function getMyPredictions(req,res,next){
    try{
        const {matchId}=req.params;
        const match=await Match.findById(matchId).select("_id cycle").lean();
        if(!match){
            return res.status(401).json({
                error:"Match not found",
            });
        }
        const predictions=await Prediction.find({
            matchId:match._id,
            userId:req.user._id,
            cycle:match.cycle,
        }).sort({ innings: 1, over: 1 }).lean();
        return res.status(201).json({
            matchId:match._id,
            cycle:match.cycle,
            count:prediction.length,
            predictions,
        });
    }catch(err){
        return next(err);
    }
}
export async function getLeaderboard(req, res, next) {
  try {
    const { matchId } = req.params;

    const match = await Match.findById(matchId).select("_id cycle").lean();
    if (!match) {
      return res.status(404).json({ error: "Match not found" });
    }

    const rows = await Prediction.aggregate([
      {
        $match: {
          matchId: match._id,
          cycle: match.cycle,
          status: "scored",
        },
      },
      {
        $group: {
          _id: "$userId",
          totalPoints: { $sum: "$pointsAwarded" },
          scoredPredictions: { $sum: 1 },
        },
      },
      { $sort: { totalPoints: -1, scoredPredictions: 1 } },
      { $limit: 20 },
    ]);

    if (rows.length === 0) {
      return res.json({
        matchId: match._id,
        cycle: match.cycle,
        leaderboard: [],
      });
    }

    const userIds = rows.map((row) => row._id);
    const users = await User.find({ _id: { $in: userIds } })
      .select("name")
      .lean();

    const nameById = new Map(users.map((u) => [String(u._id), u.name]));

    const leaderboard = rows.map((row, index) => ({
      rank: index + 1,
      userId: row._id,
      name: nameById.get(String(row._id)) || "Unknown Fan",
      totalPoints: row.totalPoints,
      scoredPredictions: row.scoredPredictions,
    }));

    return res.json({
      matchId: match._id,
      cycle: match.cycle,
      leaderboard,
    });
  } catch (err) {
    return next(err);
  }
}