import { Match } from "../models/Match.js";
import { ChatMessage } from "../models/ChatMessage.js";
import {broadcastToMatch} from "../services/socketServer.js";

// GET /api/matches/:matchId/chat — load recent chat messages for a match
export async function getMatchMessages(req, res, next) {
  try {
    const { matchId } = req.params;

    const match = await Match.findById(matchId).select("_id").lean();
    if (!match) {
      return res.status(404).json({ error: "Match not found" });
    }

    let limit = 50;
    if (req.query.limit !== undefined) {
      const parsedLimit = Number(req.query.limit);
      if (!Number.isInteger(parsedLimit) || parsedLimit < 1) {
        return res.status(400).json({ error: "limit must be a positive integer" });
      }
      limit = Math.min(parsedLimit, 100);
    }

    // Grab the newest messages first, then flip them so oldest sits on top
    const newestMessages = await ChatMessage.find({ matchId: match._id })
      .sort({ createdAt: -1, _id: -1 })
      .limit(limit)
      .lean();

    const messages = newestMessages.reverse();

    return res.json({
      matchId: match._id,
      count: messages.length,
      messages,
    });
  } catch (err) {
    return next(err);
  }
}

// POST /api/matches/:matchId/chat — post a new message as the logged-in user
export async function sendChatMessage(req, res, next) {
  try {
    const { matchId } = req.params;
    const { text } = req.body || {};

    if (typeof text !== "string") {
      return res.status(400).json({ error: "Message text is required" });
    }

    const cleanText = text.trim();
    if (!cleanText) {
      return res.status(400).json({ error: "Message text cannot be empty" });
    }

    if (cleanText.length > 280) {
      return res.status(400).json({ error: "Message cannot exceed 280 characters" });
    }

    const match = await Match.findById(matchId).select("_id").lean();
    if (!match) {
      return res.status(404).json({ error: "Match not found" });
    }

    const message = await ChatMessage.create({
      matchId: match._id,
      userId: req.user._id,
      senderName: req.user.name,
      senderRole: req.user.role,
      text: cleanText,
    });

    broadcastToMatch(match._id, "chat:new", message);

    return res.status(201).json({ message });
  } catch (err) {
    if (err.name === "ValidationError") {
      return res.status(400).json({ error: err.message });
    }
    return next(err);
  }
}