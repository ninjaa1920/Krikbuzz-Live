import { WebSocketServer, WebSocket } from "ws";
import { Ball } from "../models/Ball.js";

// Room list: matchId -> Set of connected client sockets watching that match
const rooms = new Map();

const MAX_MATCH_ID_LENGTH = 64;
const MAX_REPLAY_BALLS = 500;

function cleanMatchId(value) {
  if (typeof value !== "string") return null;

  const trimmed = value.trim();
  if (!trimmed || trimmed.length > MAX_MATCH_ID_LENGTH) return null;

  return trimmed;
}

function parseSince(value) {
  if (value === null || value === undefined || value === "") return null;
  const num = Number(value);
  if (!Number.isInteger(num) || num < 0) return null;
  return num;
}

function sendJson(socket, payload) {
  if (socket.readyState !== WebSocket.OPEN) return;

  try {
    socket.send(JSON.stringify(payload));
  } catch {
    leaveRoom(socket);
  }
}

function resetReplayState(socket) {
  socket.replayToken = (socket.replayToken || 0) + 1;
  socket.isReplaying = false;
  socket.replayBuffer = [];
  socket.sentSeqs = new Set();
}

function leaveRoom(socket) {
  resetReplayState(socket);

  const matchId = socket.matchId;
  if (!matchId) return;

  const room = rooms.get(matchId);
  if (room) {
    room.delete(socket);
    if (room.size === 0) {
      rooms.delete(matchId);
    }
  }

  socket.matchId = null;
}

function joinRoom(socket, matchId) {
  if (socket.matchId === matchId) return;

  leaveRoom(socket);

  if (!rooms.has(matchId)) {
    rooms.set(matchId, new Set());
  }

  rooms.get(matchId).add(socket);
  socket.matchId = matchId;
}

function prepareReplay(socket) {
  const token = (socket.replayToken || 0) + 1;
  socket.replayToken = token;
  socket.isReplaying = true;
  socket.replayBuffer = [];
  socket.sentSeqs = new Set();
  return token;
}

async function replayMissedBalls(socket, matchId, since, token) {
  try {
    const missedBalls = await Ball.find({
      matchId,
      seq: { $gt: since },
    })
      .sort({ seq: 1 })
      .limit(MAX_REPLAY_BALLS)
      .lean();

    if (
      socket.readyState !== WebSocket.OPEN ||
      socket.matchId !== matchId ||
      socket.replayToken !== token
    ) {
      return;
    }

    const nowIso = new Date().toISOString();

    for (const ball of missedBalls) {
      if (socket.readyState !== WebSocket.OPEN) {
        leaveRoom(socket);
        return;
      }

      socket.sentSeqs.add(ball.seq);
      sendJson(socket, {
        type: "ball",
        matchId,
        seq: ball.seq,
        replayed: true,
        data: { ball },
        timestamp: nowIso,
      });
    }

    // Flush any live events that arrived while MongoDB replay was running
    for (const item of socket.replayBuffer) {
      if (item.seq !== null && socket.sentSeqs.has(item.seq)) {
        continue;
      }
      if (socket.readyState !== WebSocket.OPEN) {
        leaveRoom(socket);
        return;
      }
      try {
        socket.send(item.payload);
      } catch {
        leaveRoom(socket);
        return;
      }
    }
  } catch (err) {
    console.error(`WebSocket replay error (${matchId}):`, err.message);
  } finally {
    if (socket.replayToken === token) {
      socket.isReplaying = false;
      socket.replayBuffer = [];
      socket.sentSeqs.clear();
    }
  }
}

export function initWebSocket(server) {
  const wss = new WebSocketServer({ server, path: "/ws" });

  wss.on("connection", (socket, req) => {
    socket.matchId = null;
    socket.replayToken = 0;
    socket.isReplaying = false;
    socket.replayBuffer = [];
    socket.sentSeqs = new Set();

    const url = new URL(req.url || "/ws", "http://localhost");
    const initialMatchId = cleanMatchId(url.searchParams.get("matchId"));
    const initialSince = parseSince(url.searchParams.get("since"));

    let replayToken = null;
    if (initialMatchId) {
      joinRoom(socket, initialMatchId);
      // Turn on buffering synchronously before any async I/O so no live ball slips ahead
      if (initialSince !== null) {
        replayToken = prepareReplay(socket);
      }
    }

    sendJson(socket, {
      type: "connected",
      matchId: socket.matchId,
      replaying: replayToken !== null,
    });

    if (initialMatchId && replayToken !== null) {
      replayMissedBalls(socket, initialMatchId, initialSince, replayToken);
    }

    socket.on("message", (raw) => {
      let data;

      try {
        data = JSON.parse(raw.toString());
      } catch {
        return sendJson(socket, {
          type: "error",
          error: "Invalid JSON message",
        });
      }

      if (!data || typeof data !== "object") {
        return sendJson(socket, {
          type: "error",
          error: "Message must be a JSON object",
        });
      }

      if (data.type === "subscribe") {
        const matchId = cleanMatchId(data.matchId);
        if (!matchId) {
          return sendJson(socket, {
            type: "error",
            error: "Please provide a valid matchId",
          });
        }

        const since = parseSince(data.since);
        joinRoom(socket, matchId);

        let token = null;
        if (since !== null) {
          token = prepareReplay(socket);
        }

        sendJson(socket, {
          type: "subscribed",
          matchId,
          replaying: token !== null,
        });

        if (token !== null) {
          replayMissedBalls(socket, matchId, since, token);
        }
        return;
      }

      if (data.type === "unsubscribe") {
        leaveRoom(socket);
        return sendJson(socket, { type: "unsubscribed" });
      }

      if (data.type === "ping") {
        return sendJson(socket, { type: "pong" });
      }

      return sendJson(socket, {
        type: "error",
        error: "Unknown message type",
      });
    });

    socket.on("close", () => {
      leaveRoom(socket);
    });

    socket.on("error", (err) => {
      console.error("WebSocket client error:", err.message);
      leaveRoom(socket);
    });
  });

  return wss;
}

export function broadcastToMatch(matchId, eventType, eventData) {
  if (matchId === undefined || matchId === null) return 0;

  const cleanId = cleanMatchId(String(matchId));
  if (!cleanId) return 0;

  const room = rooms.get(cleanId);
  if (!room || room.size === 0) return 0;

  // Emit contract-required "type": "ball" with top-level integer "seq"
  const normalizedType = eventType === "ball:new" ? "ball" : eventType;
  const topSeq =
    normalizedType === "ball" && Number.isInteger(eventData?.ball?.seq)
      ? eventData.ball.seq
      : null;

  const envelope = {
    type: normalizedType,
    matchId: cleanId,
    data: eventData,
    timestamp: new Date().toISOString(),
  };

  if (topSeq !== null) {
    envelope.seq = topSeq;
  }

  const payload = JSON.stringify(envelope);

  let sentCount = 0;

  for (const client of room) {
    if (client.readyState !== WebSocket.OPEN) {
      leaveRoom(client);
      continue;
    }

    if (client.isReplaying) {
      client.replayBuffer.push({ seq: topSeq, payload });
      sentCount += 1;
      continue;
    }

    try {
      client.send(payload);
      sentCount += 1;
    } catch {
      leaveRoom(client);
    }
  }

  return sentCount;
}