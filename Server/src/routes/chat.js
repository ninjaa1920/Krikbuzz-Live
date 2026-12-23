import express from "express";
import { requireAuth } from "../middleware/auth.js";
import {
  getMatchMessages,
  sendChatMessage,
} from "../controllers/chatController.js";

const router = express.Router();

router.get("/:matchId/chat", getMatchMessages);
router.post("/:matchId/chat", requireAuth, sendChatMessage);

export default router;