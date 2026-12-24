import { WebSocketServer, WebSocket } from "ws";

// Room list: matchId -> Set of connected client sockets watching that match
const rooms = new Map();

const MAX_MATCH_ID_LENGTH = 64;

function cleanMatchId(value) {
  if (typeof value !== "string") return null;

  const trimmed = value.trim();
  if (!trimmed || trimmed.length > MAX_MATCH_ID_LENGTH) return null;

  return trimmed;
}

function sendJson(socket, payload) {
  if (socket.readyState !== WebSocket.OPEN) return;

  try {
    socket.send(JSON.stringify(payload));
  } catch {
    leaveRoom(socket);
  }
}

function leaveRoom(socket) {
  const matchId = socket.matchId;
  if (!matchId) return;

  const room = rooms.get(matchId);
  if (room) {
    room.delete(socket);

    // Remove empty rooms so old match IDs don't stay in memory forever
    if (room.size === 0) {
      rooms.delete(matchId);
    }
  }

  socket.matchId = null;
}

function joinRoom(socket, matchId) {
  if (socket.matchId === matchId) return;

  // Leave the previous match room before joining a new one
  leaveRoom(socket);

  if (!rooms.has(matchId)) {
    rooms.set(matchId, new Set());
  }

  rooms.get(matchId).add(socket);
  socket.matchId = matchId;
}

// Call this once from index.js, passing the http.Server created by http.createServer(app)
export function initWebSocket(server) {
  const wss = new WebSocketServer({ server, path: "/ws" });

  wss.on("connection", (socket, req) => {
    socket.matchId = null;

    // Optional auto-join from the URL, e.g. ws://localhost:4000/ws?matchId=demo
    const url = new URL(req.url || "/ws", "http://localhost");
    const initialMatchId = cleanMatchId(url.searchParams.get("matchId"));

    if (initialMatchId) {
      joinRoom(socket, initialMatchId);
    }

    sendJson(socket, {
      type: "connected",
      matchId: socket.matchId,
    });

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

        joinRoom(socket, matchId);
        return sendJson(socket, {
          type: "subscribed",
          matchId,
        });
      }

      if (data.type === "unsubscribe") {
        leaveRoom(socket);
        return sendJson(socket, {
          type: "unsubscribed",
        });
      }

      if (data.type === "ping") {
        return sendJson(socket, {
          type: "pong",
        });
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

// Call this from controllers or the simulator to push live updates to a match room
export function broadcastToMatch(matchId, eventType, eventData) {
  if (matchId === undefined || matchId === null) return 0;

  const cleanId = cleanMatchId(String(matchId));
  if (!cleanId) return 0;

  const room = rooms.get(cleanId);
  if (!room || room.size === 0) return 0;

  const payload = JSON.stringify({
    type: eventType,
    matchId: cleanId,
    data: eventData,
    timestamp: new Date().toISOString(),
  });

  let sentCount = 0;

  for (const client of room) {
    if (client.readyState !== WebSocket.OPEN) {
      leaveRoom(client);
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