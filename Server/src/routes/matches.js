import express from "express";
import { requireAuth, requireAdmin } from "../middleware/auth.js";
import {
  listMatches,
  getMatchById,
  getMatchBalls,
  askTheMatch,
  simulateMatch,
} from "../controllers/matchController.js";

const router = express.Router();

router.get("/", listMatches);
router.get("/:matchId", getMatchById);
router.get("/:matchId/balls", getMatchBalls);
router.post("/:matchId/ask", askTheMatch);
router.post("/:matchId/simulate", requireAuth, requireAdmin, simulateMatch);

export default router;