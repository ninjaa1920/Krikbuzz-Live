import express from "express";
import { requireAuth } from "../middleware/auth.js";
import { submitPrediction,getMyPredictions,getLeaderboard} from "../controllers/predictionController.js";
const router=express.Router();
router.post("/:matchId/predictions",requireAuth,submitPrediction);
router.get("/:matchId/predictions/me",requireAuth,getMyPredictions);
router.get("/:matchId/leaderboard",getLeaderboard);
export default router;