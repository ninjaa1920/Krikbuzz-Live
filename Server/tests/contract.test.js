import "dotenv/config";
import test from "node:test";
import assert from "node:assert/strict";
import { WebSocket } from "ws";

const BASE_URL = (process.env.TEST_BASE_URL || "http://localhost:4000").replace(
  /\/+$/,
  ""
);
const WS_URL = process.env.TEST_WS_URL || "ws://localhost:4000/ws";
const MATCH_ID = process.env.TEST_MATCH_ID || "demo";

const ADMIN_EMAIL = process.env.TEST_ADMIN_EMAIL || process.env.ADMIN_EMAIL;
const ADMIN_PASSWORD =
  process.env.TEST_ADMIN_PASSWORD || process.env.ADMIN_PASSWORD;

async function api(path, { method = "GET", body, token } = {}) {
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

async function createFan(label) {
  const unique = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
  const email = `krikbuzz.${label}.${unique}@example.com`;
  const password = "TestPassword123!";
  const name = `Test ${label}`;

  const signup = await api("/api/auth/signup", {
    method: "POST",
    body: { email, password, name },
  });
  assert.ok(
    signup.status === 200 || signup.status === 201,
    `Expected signup 200/201, got ${signup.status}: ${JSON.stringify(signup.data)}`
  );
  assert.equal(typeof signup.data?.token, "string");
  assert.equal(signup.data?.user?.role, "fan");

  return { email, password, name, token: signup.data.token };
}

function collectReplayBalls(sinceSeq, { waitMs = 900, maxMs = 4000 } = {}) {
  return new Promise((resolve, reject) => {
    const balls = [];
    let connected = false;
    let idleTimer = null;
    const hardTimer = setTimeout(() => finish(), maxMs);

    const ws = new WebSocket(
      `${WS_URL}?matchId=${encodeURIComponent(MATCH_ID)}&since=${sinceSeq}`
    );

    function resetIdle() {
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = setTimeout(() => finish(), waitMs);
    }

    function finish(err) {
      clearTimeout(hardTimer);
      if (idleTimer) clearTimeout(idleTimer);
      try {
        ws.close();
      } catch {
        // Ignore close errors
      }
      if (err) reject(err);
      else resolve({ connected, balls });
    }

    ws.on("message", (raw) => {
      try {
        const msg = JSON.parse(raw.toString());
        if (msg.type === "connected") {
          connected = true;
          resetIdle();
        } else if (msg.type === "ball") {
          balls.push(msg);
          resetIdle();
        }
      } catch {
        // Ignore non-JSON frames
      }
    });

    ws.on("error", (err) => finish(err));
  });
}

test("GET /api/health returns { status: 'ok' }", async () => {
  const { status, data } = await api("/api/health");
  assert.equal(status, 200);
  assert.equal(data?.status, "ok");
});

test("POST /api/auth/signup and /api/auth/login return { token, user }", async () => {
  const fan = await createFan("auth");
  const login = await api("/api/auth/login", {
    method: "POST",
    body: { email: fan.email, password: fan.password },
  });
  assert.equal(login.status, 200);
  assert.equal(typeof login.data?.token, "string");
  assert.equal(login.data?.user?.email, fan.email);
});

test("GET /api/matches includes demo match and GET /balls?since=<seq> is ascending", async () => {
  const list = await api("/api/matches");
  assert.equal(list.status, 200);
  assert.ok(Array.isArray(list.data?.matches));
  assert.ok(list.data.matches.some((m) => m._id === MATCH_ID));

  const replay = await api(`/api/matches/${MATCH_ID}/balls?since=0`);
  assert.equal(replay.status, 200);
  assert.ok(Array.isArray(replay.data?.balls));

  const seqs = replay.data.balls.map((b) => b.seq);
  for (let i = 1; i < seqs.length; i += 1) {
    assert.ok(
      seqs[i] > seqs[i - 1],
      `Expected ascending seq order, got ${seqs[i - 1]} then ${seqs[i]}`
    );
  }
});

test("POST /api/matches/:id/simulate enforces admin role", async (t) => {
  const unauth = await api(`/api/matches/${MATCH_ID}/simulate`, {
    method: "POST",
    body: { action: "bowl" },
  });
  assert.equal(unauth.status, 401);

  const fan = await createFan("simcheck");
  const forbidden = await api(`/api/matches/${MATCH_ID}/simulate`, {
    method: "POST",
    token: fan.token,
    body: { action: "bowl" },
  });
  assert.equal(forbidden.status, 403);

  if (!ADMIN_EMAIL || !ADMIN_PASSWORD) {
    t.skip("Set ADMIN_EMAIL and ADMIN_PASSWORD to test admin /simulate 200");
    return;
  }

  const adminLogin = await api("/api/auth/login", {
    method: "POST",
    body: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD },
  });
  assert.equal(adminLogin.status, 200);

  const ok = await api(`/api/matches/${MATCH_ID}/simulate`, {
    method: "POST",
    token: adminLogin.data.token,
    body: { action: "bowl" },
  });
  assert.equal(ok.status, 200);
  assert.equal(ok.data?.ok, true);
});

test("WebSocket /ws?matchId=demo&since=<seq> replays missed balls in order", async (t) => {
  const all = await api(`/api/matches/${MATCH_ID}/balls?since=0`);
  assert.equal(all.status, 200);

  if (all.data.balls.length < 2) {
    t.skip("Need at least 2 stored balls in demo match to test WS replay");
    return;
  }

  const latestSeq = all.data.balls[all.data.balls.length - 1].seq;
  const sinceSeq = Math.max(0, all.data.balls[0].seq - 1);
  const expectedMin = Math.min(all.data.balls.length, 2);

  const { connected, balls } = await collectReplayBalls(sinceSeq);
  assert.equal(connected, true);
  assert.ok(
    balls.length >= expectedMin,
    `Expected at least ${expectedMin} replayed balls after seq ${sinceSeq}, got ${balls.length}`
  );

  let prev = sinceSeq;
  for (const frame of balls) {
    assert.equal(frame.type, "ball");
    assert.equal(Number.isInteger(frame.seq), true);
    assert.ok(
      frame.seq > prev,
      `Expected strictly increasing seq, got ${frame.seq} after ${prev}`
    );
    prev = frame.seq;
  }

  assert.ok(
    balls.some((b) => b.seq >= latestSeq),
    `Expected replay to catch up through seq ${latestSeq}`
  );
});

test("Predictions validate buckets, block duplicates (409), and lock started overs", async (t) => {
  const fan = await createFan("pred");

  const snap = await api(`/api/matches/${MATCH_ID}`);
  assert.equal(snap.status, 200);
  const match = snap.data.match;

  // Reject invalid bucket values
  const invalid = await api(`/api/matches/${MATCH_ID}/predictions`, {
    method: "POST",
    token: fan.token,
    body: { innings: match.currentInnings || 1, over: 1, bucket: "99+" },
  });
  assert.equal(invalid.status, 400);

  // Verify started over is locked
  if (match.status === "live" && match.currentOver >= 1) {
    const locked = await api(`/api/matches/${MATCH_ID}/predictions`, {
      method: "POST",
      token: fan.token,
      body: {
        innings: match.currentInnings,
        over: match.currentOver,
        bucket: "0-5",
      },
    });
    assert.equal(locked.status, 400);
  }

  const targetInnings =
    match.status === "innings_break" ? 2 : match.currentInnings;
  const targetOver = match.totalOvers;

  if (
    match.status === "completed" ||
    (match.status === "live" && match.currentOver >= targetOver)
  ) {
    t.skip("No future open over left in current innings right now");
    return;
  }

  const first = await api(`/api/matches/${MATCH_ID}/predictions`, {
    method: "POST",
    token: fan.token,
    body: { innings: targetInnings, over: targetOver, bucket: "6-10" },
  });
  assert.equal(first.status, 201);
  assert.equal(first.data?.prediction?.bucket, "6-10");

  const dup = await api(`/api/matches/${MATCH_ID}/predictions`, {
    method: "POST",
    token: fan.token,
    body: { innings: targetInnings, over: targetOver, bucket: "11+" },
  });
  assert.equal(dup.status, 409);

  const board = await api(`/api/matches/${MATCH_ID}/leaderboard`);
  assert.equal(board.status, 200);
  assert.ok(Array.isArray(board.data?.leaderboard));
});

test("Chat blocks abuse with HTTP 422", async () => {
  const fan = await createFan("mod");
  const blocked = await api(`/api/matches/${MATCH_ID}/chat`, {
    method: "POST",
    token: fan.token,
    body: { text: "you are an idiot" },
  });
  assert.equal(blocked.status, 422);
});

test("Chat rate-limits above 5 messages per 10 seconds with HTTP 429", async () => {
  const fan = await createFan("rate");
  const texts = [
    "What a match!",
    "Nice delivery!",
    "Come on!",
    "Need a boundary here",
    "Great energy",
    "One more message",
  ];

  // Fire concurrently so all 6 land in the same 10s window even with a remote LLM
  const results = await Promise.all(
    texts.map((text) =>
      api(`/api/matches/${MATCH_ID}/chat`, {
        method: "POST",
        token: fan.token,
        body: { text },
      })
    )
  );

  const statuses = results.map((r) => r.status);
  const createdCount = statuses.filter((s) => s === 201).length;
  const limitedCount = statuses.filter((s) => s === 429).length;

  assert.equal(
    createdCount,
    5,
    `Expected 5 accepted messages, got statuses: ${JSON.stringify(statuses)}`
  );
  assert.equal(
    limitedCount,
    1,
    `Expected 1 rate-limited (429) message, got statuses: ${JSON.stringify(statuses)}`
  );
});

test("POST /api/matches/:id/ask answers stats and refuses out-of-scope questions", async () => {
  const empty = await api(`/api/matches/${MATCH_ID}/ask`, {
    method: "POST",
    body: { question: "   " },
  });
  assert.equal(empty.status, 400);

  const scorer = await api(`/api/matches/${MATCH_ID}/ask`, {
    method: "POST",
    body: { question: "Who is the top scorer?" },
  });
  assert.equal(scorer.status, 200);
  assert.equal(typeof scorer.data?.answer, "string");
  assert.ok(scorer.data.answer.length > 0);

  const weather = await api(`/api/matches/${MATCH_ID}/ask`, {
    method: "POST",
    body: { question: "What is the weather forecast at the stadium tomorrow?" },
  });
  assert.equal(weather.status, 200);
  assert.equal(typeof weather.data?.answer, "string");
  assert.match(
    weather.data.answer,
    /can'?t|cannot|unable|unavailable|not available|don'?t have|no (?:weather|data)|stored match data/i
  );
});