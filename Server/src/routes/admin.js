import express from "express";
import { requireAuth, requireAdmin } from "../middleware/auth.js";
import {
  getMatchAdminStatus,
  startMatchSimulation,
  pauseMatchSimulation,
  bowlSingleBall,
  resetMatchSimulation,
} from "../controllers/adminController.js";

const router = express.Router();

// Every route below requires a valid login token AND role === "admin"
router.use(requireAuth, requireAdmin);

router.get("/matches/:matchId/status", getMatchAdminStatus);
router.post("/matches/:matchId/start", startMatchSimulation);
router.post("/matches/:matchId/pause", pauseMatchSimulation);
router.post("/matches/:matchId/bowl", bowlSingleBall);
router.post("/matches/:matchId/reset", resetMatchSimulation);

export default router;