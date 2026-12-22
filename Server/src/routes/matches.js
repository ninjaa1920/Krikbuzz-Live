import express from "express";
import {
  listMatches,
  getMatchById,
  getMatchBalls,
} from "../controllers/matchController.js";

const router = express.Router();

router.get("/", listMatches);
router.get("/:matchId", getMatchById);
router.get("/:matchId/balls", getMatchBalls);

export default router;