import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "./api/client.js";
import { useAuth } from "./context/AuthContext.jsx";
import { useMatchSocket } from "./hooks/useMatchSocket.js";
import Navbar from "./components/Navbar.jsx";
import AuthModal from "./components/AuthModal.jsx";
import Scoreboard from "./components/Scoreboard.jsx";
import BallFeed from "./components/BallFeed.jsx";
import LiveChat from "./components/LiveChat.jsx";
import AdminControls from "./components/AdminControls.jsx";
import PredictionPanel from "./components/PredictionPanel.jsx";
import Leaderboard from "./components/Leaderboard.jsx";

const MATCH_ID = "demo";
const MAX_FEED_BALLS = 18;
const MAX_CHAT_MESSAGES = 100;

function sortNewestFirst(list) {
  return [...list].sort((a, b) => (b.seq ?? 0) - (a.seq ?? 0));
}

function sortOldestFirst(list) {
  return [...list].sort((a, b) => {
    const tA = new Date(a.createdAt || a.timestamp || 0).getTime();
    const tB = new Date(b.createdAt || b.timestamp || 0).getTime();
    return tA - tB;
  });
}

function appendUniqueMessage(prev, incoming) {
  if (!incoming || !incoming.text) return prev;

  if (
    incoming._id &&
    prev.some((m) => m._id && String(m._id) === String(incoming._id))
  ) {
    return prev;
  }

  return sortOldestFirst([...prev, incoming]).slice(-MAX_CHAT_MESSAGES);
}

export default function App() {
  const { user } = useAuth();
  const [authOpen, setAuthOpen] = useState(false);

  const [match, setMatch] = useState(null);
  const [scores, setScores] = useState([]);
  const [balls, setBalls] = useState([]);
  const [target, setTarget] = useState(null);
  const [result, setResult] = useState(null);
  const [simulatorRunning, setSimulatorRunning] = useState(null);

  const [chatMessages, setChatMessages] = useState([]);
  const [chatLoading, setChatLoading] = useState(true);
  const [chatError, setChatError] = useState("");

  const [predictionRefreshKey, setPredictionRefreshKey] = useState(0);
  const [lastScoredNotice, setLastScoredNotice] = useState("");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Load initial match snapshot once on mount
  useEffect(() => {
    let cancelled = false;

    apiFetch(`/matches/${MATCH_ID}`)
      .then((data) => {
        if (cancelled) return;
        setMatch(data.match || null);
        setScores(Array.isArray(data.scores) ? data.scores : []);
        setBalls(
          Array.isArray(data.recentBalls)
            ? sortNewestFirst(data.recentBalls).slice(0, MAX_FEED_BALLS)
            : []
        );
        setTarget(data.target ?? null);
        setResult(data.result ?? null);
      })
      .catch((err) => {
        if (!cancelled) setError(err.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  // Load recent chat history once on mount (attaches token if logged in)
  useEffect(() => {
    let cancelled = false;

    apiFetch(`/matches/${MATCH_ID}/chat?limit=50`, { auth: true })
      .then((data) => {
        if (cancelled) return;
        const list = Array.isArray(data)
          ? data
          : Array.isArray(data.messages)
            ? data.messages
            : [];
        setChatMessages(sortOldestFirst(list).slice(-MAX_CHAT_MESSAGES));
      })
      .catch((err) => {
        if (!cancelled) setChatError(err.message);
      })
      .finally(() => {
        if (!cancelled) setChatLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  // Handle live WebSocket events (and reuse for immediate REST responses)
  const handleSocketEvent = useCallback((event) => {
    if (!event?.type) return;

    const payload = event.data ?? event;

    if (event.type === "ball:new") {
      if (payload.match) setMatch(payload.match);

      if (Array.isArray(payload.scores)) {
        setScores(payload.scores);
      } else if (payload.score && payload.score.innings != null) {
        setScores((prev) => {
          const filtered = prev.filter((s) => s.innings !== payload.score.innings);
          return [...filtered, payload.score].sort((a, b) => a.innings - b.innings);
        });
      }

      if (payload.target !== undefined) setTarget(payload.target);
      if (payload.result !== undefined) setResult(payload.result);

      if (payload.ball) {
        setBalls((prev) => {
          if (
            payload.ball.seq !== undefined &&
            prev.some(
              (b) =>
                b.seq === payload.ball.seq && b.cycle === payload.ball.cycle
            )
          ) {
            return prev;
          }
          return sortNewestFirst([payload.ball, ...prev]).slice(
            0,
            MAX_FEED_BALLS
          );
        });
      }
    } else if (event.type === "chat:new") {
      const msg = payload.chatMessage || payload.message || payload;
      setChatMessages((prev) => appendUniqueMessage(prev, msg));
    } else if (event.type === "predictions:scored") {
      setPredictionRefreshKey((k) => k + 1);
      if (payload.over !== undefined && payload.actualRuns !== undefined) {
        setLastScoredNotice(
          `Inn ${payload.innings ?? "?"} Over ${payload.over} scored — actual runs: ${payload.actualRuns}`
        );
      }
    } else if (event.type === "match:update") {
      if (payload.match) setMatch(payload.match);
      if (Array.isArray(payload.scores)) setScores(payload.scores);
      if (payload.target !== undefined) setTarget(payload.target);
    } else if (event.type === "match:completed") {
      if (payload.match) setMatch(payload.match);
      if (Array.isArray(payload.scores)) setScores(payload.scores);
      if (payload.result !== undefined) setResult(payload.result);
      setSimulatorRunning(false);
    } else if (event.type === "simulator:status") {
      if (typeof payload.running === "boolean") {
        setSimulatorRunning(payload.running);
      }
    } else if (event.type === "match:reset") {
      if (payload.match) setMatch(payload.match);
      setScores(Array.isArray(payload.scores) ? payload.scores : []);
      setBalls([]);
      setTarget(null);
      setResult(null);
      setSimulatorRunning(false);
      setLastScoredNotice("");
      setPredictionRefreshKey((k) => k + 1);
    }
  }, []);

  const { connectionState } = useMatchSocket(MATCH_ID, handleSocketEvent);

  const handleStatusSync = useCallback((running) => {
    setSimulatorRunning(running);
  }, []);

  const handleBowlData = useCallback(
    (data) => {
      handleSocketEvent({ type: "ball:new", data });
    },
    [handleSocketEvent]
  );

  const handleResetData = useCallback(
    (data) => {
      handleSocketEvent({
        type: "match:reset",
        data: { match: data.match, scores: [] },
      });
    },
    [handleSocketEvent]
  );

  const handlePredictionSubmitted = useCallback(() => {
    setPredictionRefreshKey((k) => k + 1);
  }, []);

  const handleChatMessageSent = useCallback((savedMessage) => {
    setChatMessages((prev) => appendUniqueMessage(prev, savedMessage));
  }, []);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <Navbar onOpenAuth={() => setAuthOpen(true)} />

      <main className="mx-auto max-w-6xl px-4 py-6 space-y-6">
        {loading ? (
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-8 text-center text-sm text-slate-400">
            Loading live match...
          </div>
        ) : error ? (
          <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-6 text-sm text-rose-300">
            Failed to load match: {error}
          </div>
        ) : (
          <>
            <Scoreboard
              match={match}
              scores={scores}
              target={target}
              result={result}
              connectionState={connectionState}
              simulatorRunning={simulatorRunning}
            />

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
              <div className="space-y-6 lg:col-span-2">
                <BallFeed balls={balls} />

                <LiveChat
                  matchId={MATCH_ID}
                  messages={chatMessages}
                  loading={chatLoading}
                  error={chatError}
                  onRequireAuth={() => setAuthOpen(true)}
                  onMessageSent={handleChatMessageSent}
                />
              </div>

              <aside className="space-y-6">
                {user?.role === "admin" && (
                  <AdminControls
                    matchId={MATCH_ID}
                    match={match}
                    simulatorRunning={simulatorRunning}
                    onStatusSync={handleStatusSync}
                    onBowlData={handleBowlData}
                    onResetData={handleResetData}
                  />
                )}

                <PredictionPanel
                  matchId={MATCH_ID}
                  match={match}
                  refreshKey={predictionRefreshKey}
                  onRequireAuth={() => setAuthOpen(true)}
                  onSubmitted={handlePredictionSubmitted}
                  lastScoredNotice={lastScoredNotice}
                />

                <Leaderboard
                  matchId={MATCH_ID}
                  cycle={match?.cycle ?? 1}
                  refreshKey={predictionRefreshKey}
                />
              </aside>
            </div>
          </>
        )}
      </main>

      <AuthModal isOpen={authOpen} onClose={() => setAuthOpen(false)} />
    </div>
  );
}