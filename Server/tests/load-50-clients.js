import "dotenv/config";
import { WebSocket } from "ws";

const BASE_URL = (process.env.TEST_BASE_URL || "http://localhost:4000").replace(
  /\/+$/,
  ""
);
const WS_URL = process.env.TEST_WS_URL || "ws://localhost:4000/ws";
const MATCH_ID = process.env.TEST_MATCH_ID || "demo";
const CLIENT_COUNT = Number(process.env.LOAD_CLIENTS) || 50;

const ADMIN_EMAIL = process.env.TEST_ADMIN_EMAIL || process.env.ADMIN_EMAIL;
const ADMIN_PASSWORD =
  process.env.TEST_ADMIN_PASSWORD || process.env.ADMIN_PASSWORD;

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.ceil(sorted.length * p) - 1);
  return sorted[idx];
}

async function getAdminToken() {
  if (!ADMIN_EMAIL || !ADMIN_PASSWORD) return null;
  const res = await fetch(`${BASE_URL}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }),
  });
  if (!res.ok) return null;
  const data = await res.json();
  return data?.token || null;
}

async function run() {
  const sockets = [];
  const arrivalBySeq = new Map();
  let targetSeq = null;
  let triggerTime = null;

  let resolveDone;
  const donePromise = new Promise((resolve) => {
    resolveDone = resolve;
  });

  const timeout = setTimeout(() => {
    resolveDone({ timedOut: true });
  }, 15_000);

  let connectedCount = 0;
  let resolveAllConnected;
  const allConnected = new Promise((resolve) => {
    resolveAllConnected = resolve;
  });

  for (let i = 0; i < CLIENT_COUNT; i += 1) {
    const ws = new WebSocket(`${WS_URL}?matchId=${encodeURIComponent(MATCH_ID)}`);
    sockets.push(ws);

    ws.on("message", (raw) => {
      let msg;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }

      if (msg.type === "connected") {
        connectedCount += 1;
        if (connectedCount === CLIENT_COUNT) resolveAllConnected();
        return;
      }

      if (msg.type === "ball" && Number.isInteger(msg.seq) && !msg.replayed) {
        if (targetSeq === null) {
          targetSeq = msg.seq;
        }
        if (msg.seq !== targetSeq) return;

        let map = arrivalBySeq.get(msg.seq);
        if (!map) {
          map = new Map();
          arrivalBySeq.set(msg.seq, map);
        }
        if (!map.has(i)) {
          map.set(i, Date.now());
        }
        if (map.size === CLIENT_COUNT) {
          clearTimeout(timeout);
          resolveDone({ timedOut: false, seq: msg.seq });
        }
      }
    });
  }

  await allConnected;
  console.log(`Connected ${CLIENT_COUNT}/${CLIENT_COUNT} WebSocket clients.`);

  const adminToken = await getAdminToken();
  if (adminToken) {
    triggerTime = Date.now();
    const res = await fetch(`${BASE_URL}/api/matches/${MATCH_ID}/simulate`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ action: "bowl" }),
    });
    const body = await res.json().catch(() => null);
    if (body?.ball?.seq) {
      targetSeq = body.ball.seq;
    } else {
      triggerTime = null;
      console.log("Waiting for next auto-bowled delivery...");
    }
  } else {
    console.log(
      "No ADMIN_EMAIL/ADMIN_PASSWORD set; waiting for next auto-bowled delivery..."
    );
  }

  const outcome = await donePromise;

  for (const ws of sockets) {
    try {
      ws.close();
    } catch {
      // Ignore close errors
    }
  }

  const times = targetSeq
    ? [...(arrivalBySeq.get(targetSeq)?.values() || [])].sort((a, b) => a - b)
    : [];

  if (times.length === 0) {
    console.error("FAIL: No live ball received by clients within 15s.");
    process.exit(1);
  }

  const firstMs = times[0];
  const spread = times.map((t) => t - firstMs);
  const maxSpread = spread[spread.length - 1];
  const p50Spread = percentile(spread, 0.5);

  console.log(`Seq tracked: #${targetSeq}`);
  console.log(`Delivered: ${times.length}/${CLIENT_COUNT} clients`);
  console.log(`Fan-out spread (first -> last): p50=${p50Spread}ms, max=${maxSpread}ms`);

  if (triggerTime !== null) {
    const endToEndMax = times[times.length - 1] - triggerTime;
    console.log(`End-to-end from /simulate trigger: max=${endToEndMax}ms`);
  }

  if (outcome.timedOut || times.length < CLIENT_COUNT || maxSpread > 1000) {
    console.error("FAIL: Delivery missed clients or exceeded 1000ms target.");
    process.exit(1);
  }

  console.log("PASS: All 50 clients received the ball within 1 second.");
}

run().catch((err) => {
  console.error("Load test failed:", err.message);
  process.exit(1);
});