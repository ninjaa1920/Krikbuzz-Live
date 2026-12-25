import { Match } from "../models/Match.js";
import { ChatMessage } from "../models/ChatMessage.js";
import { broadcastToMatch } from "../services/socketServer.js";
import { moderateChatMessage } from "../services/aiService.js";

const RATE_LIMIT_MAX = 5;
const RATE_LIMIT_WINDOW_MS = 10_000;

// userId -> array of epoch ms timestamps inside the active 10-second window
const recentMessagesByUser = new Map();

function checkChatRateLimit(userId) {
  const now = Date.now();
  const cutoff = now - RATE_LIMIT_WINDOW_MS;
  const key = String(userId);

  const timestamps = (recentMessagesByUser.get(key) || []).filter(
    (ts) => ts > cutoff
  );

  if (timestamps.length >= RATE_LIMIT_MAX) {
    const oldest = timestamps[0];
    const retryAfterMs = Math.max(0, oldest + RATE_LIMIT_WINDOW_MS - now);
    recentMessagesByUser.set(key, timestamps);
    return { allowed: false, retryAfterMs };
  }

  timestamps.push(now);
  recentMessagesByUser.set(key, timestamps);

  // Prune idle entries so memory stays bounded
  if (recentMessagesByUser.size > 500) {
    for (const [k, list] of recentMessagesByUser) {
      const active = list.filter((ts) => ts > cutoff);
      if (active.length === 0) recentMessagesByUser.delete(k);
      else recentMessagesByUser.set(k, active);
    }
  }

  return { allowed: true, retryAfterMs: 0 };
}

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
        return res
          .status(400)
          .json({ error: "limit must be a positive integer" });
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

// POST /api/matches/:matchId/chat — rate-limited & AI-moderated message post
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
      return res
        .status(400)
        .json({ error: "Message cannot exceed 280 characters" });
    }

    const match = await Match.findById(matchId).select("_id").lean();
    if (!match) {
      return res.status(404).json({ error: "Match not found" });
    }

    // M5: Rate limit (5 messages / 10 seconds per user) before calling LLM
    const limitCheck = checkChatRateLimit(req.user._id);
    if (!limitCheck.allowed) {
      const retryAfterSec = Math.max(
        1,
        Math.ceil(limitCheck.retryAfterMs / 1000)
      );
      res.set("Retry-After", String(retryAfterSec));
      return res.status(429).json({
        error: `Rate limit exceeded: max 5 messages per 10 seconds. Try again in ${retryAfterSec}s.`,
        retryAfterMs: limitCheck.retryAfterMs,
      });
    }

    // M5: AI moderation (blocks abuse with HTTP 422)
    const moderation = await moderateChatMessage(cleanText);
    if (!moderation.allowed) {
      return res.status(422).json({
        error: `Message blocked by moderation: ${moderation.reason}`,
        reason: moderation.reason,
      });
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