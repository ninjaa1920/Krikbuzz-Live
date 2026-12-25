import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch } from "./api/client.js";
import { useAuth } from "./context/AuthContext.jsx";
import { useMatchSocket } from "./hooks/useMatchSocket.js";
import Navbar from "./components/Navbar.jsx";
import AuthModal from "./components/AuthModal.jsx";
import Scoreboard from "./components/Scoreboard.jsx";
import BallFeed from "./components/BallFeed.jsx";
import AskMatch from "./components/AskMatch.jsx";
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
  const [simulatorRestarting, setSimulatorRestarting] = useState(false);
  const [statusBanner, setStatusBanner] = useState(null);

  const [chatMessages, setChatMessages] = useState([]);
  const [chatLoading, setChatLoading] = useState(true);
  const [chatError, setChatError] = useState("");

  const [predictionRefreshKey, setPredictionRefreshKey] = useState(0);
  const [lastScoredNotice, setLastScoredNotice] = useState("");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const syncTimerRef = useRef(null);

  const fetchMatchSnapshot = useCallback(async ({ isInitial = false } = {}) => {
    try {
      const data = await apiFetch(`/matches/${MATCH_ID}`);
      setMatch(data.match || null);
      setScores(Array.isArray(data.scores) ? data.scores : []);
      setBalls(
        Array.isArray(data.recentBalls)
          ? sortNewestFirst(data.recentBalls).slice(0, MAX_FEED_BALLS)
          : []
      );
      setTarget(data.target ?? null);
      setResult(data.result ?? null);

      if (isInitial && data.match?.status === "innings_break") {
        setStatusBanner({
          message: "Innings break! 2nd innings starts shortly.",
          variant: "break",
        });
      }
      if (isInitial) setError("");
    } catch (err) {
      if (isInitial) setError(err.message);
    } finally {
      if (isInitial) setLoading(false);
    }
  }, []);

  const scheduleSnapshotSync = useCallback(() => {
    if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
    syncTimerRef.current = setTimeout(() => {
      syncTimerRef.current = null;
      fetchMatchSnapshot();
    }, 250);
  }, [fetchMatchSnapshot]);

  useEffect(() => {
    fetchMatchSnapshot({ isInitial: true });
    return () => {
      if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
    };
  }, [fetchMatchSnapshot]);

  // Load recent chat history once on mount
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

  // Handle live + replayed WebSocket events
  const handleSocketEvent = useCallback(
    (event) => {
      if (!event?.type) return;

      const payload = event.data ?? event;

      if (event.type === "ball" || event.type === "ball:new") {
        if (payload.match) setMatch(payload.match);

        if (Array.isArray(payload.scores)) {
          setScores(payload.scores);
        } else if (payload.score && payload.score.innings != null) {
          setScores((prev) => {
            const filtered = prev.filter(
              (s) => s.innings !== payload.score.innings
            );
            return [...filtered, payload.score].sort(
              (a, b) => a.innings - b.innings
            );
          });
        }

        if (payload.target !== undefined) setTarget(payload.target);
        if (payload.result !== undefined) setResult(payload.result);

        if (payload.ball) {
          setBalls((prev) => {
            if (
              payload.ball.seq !== undefined &&
              prev.some((b) => b.seq === payload.ball.seq)
            ) {
              return prev;
            }
            return sortNewestFirst([payload.ball, ...prev]).slice(
              0,
              MAX_FEED_BALLS
            );
          });
        }

        // Replayed frames carry only { ball }, so schedule one debounced scoreboard sync
        if (event.replayed || !Array.isArray(payload.scores)) {
          scheduleSnapshotSync();
        }
      } else if (event.type === "ball:commentary") {
        if (!payload.commentary) return;
        setBalls((prev) =>
          prev.map((b) => {
            const sameId =
              payload.ballId && b._id && String(b._id) === String(payload.ballId);
            const sameSeq =
              payload.seq !== undefined && b.seq === payload.seq;
            return sameId || sameSeq
              ? { ...b, commentary: payload.commentary }
              : b;
          })
        );
      } else if (event.type === "chat:new") {
        const msg = payload.chatMessage || payload.message || payload;
        setChatMessages((prev) => appendUniqueMessage(prev, msg));
      } else if (event.type === "predictions:scored") {
        setPredictionRefreshKey((k) => k + 1);
        if (payload.over !== undefined && payload.actualRuns !== undefined) {
          const bucketPart = payload.actualBucket
            ? ` (${payload.actualBucket})`
            : "";
          setLastScoredNotice(
            `Inn ${payload.innings ?? "?"} Over ${payload.over} scored — actual: ${payload.actualRuns} runs${bucketPart}`
          );
        }
      } else if (event.type === "match:update") {
        if (payload.match) setMatch(payload.match);
        if (Array.isArray(payload.scores)) setScores(payload.scores);
        if (payload.target !== undefined) setTarget(payload.target);

        if (payload.message) {
          setStatusBanner({
            message: payload.message,
            variant:
              payload.match?.status === "innings_break" ? "break" : "info",
          });
        }
      } else if (event.type === "match:completed") {
        if (payload.match) setMatch(payload.match);
        if (Array.isArray(payload.scores)) setScores(payload.scores);
        if (payload.result !== undefined) setResult(payload.result);
        setStatusBanner(null);
      } else if (event.type === "simulator:status") {
        if (typeof payload.running === "boolean") {
          setSimulatorRunning(payload.running);
        }
        setSimulatorRestarting(Boolean(payload.restarting));
      } else if (event.type === "match:reset") {
        if (payload.match) setMatch(payload.match);
        setScores(Array.isArray(payload.scores) ? payload.scores : []);
        setBalls([]);
        setTarget(null);
        setResult(null);
        setSimulatorRestarting(false);
        setStatusBanner(null);
        setLastScoredNotice("");
        setPredictionRefreshKey((k) => k + 1);
      }
    },
    [scheduleSnapshotSync]
  );

  const { connectionState } = useMatchSocket(MATCH_ID, handleSocketEvent, {
    enabled: !loading && !error,
    initialSeq: match?.lastSeq ?? 0,
  });

  const handleStatusSync = useCallback((running) => {
    setSimulatorRunning(running);
  }, []);

  const handleBowlData = useCallback(
    (data) => {
      if (!data?.ball) return;
      handleSocketEvent({ type: "ball", seq: data.ball.seq, data });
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

  const handleDismissBanner = useCallback(() => {
    setStatusBanner(null);
  }, []);

  return (
    <div className="relative min-h-screen overflow-x-clip bg-[#050508] text-[#F5F3FF]">
      {/* Subtle ambient violet stadium glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden"
      >
        <div className="absolute left-1/2 top-[-180px] h-[460px] w-[860px] -translate-x-1/2 rounded-full bg-[radial-gradient(ellipse_at_center,rgba(124,58,237,0.22),transparent_68%)] blur-3xl" />
        <div className="absolute bottom-[-160px] right-[-120px] h-[380px] w-[380px] rounded-full bg-[radial-gradient(circle,rgba(192,38,211,0.1),transparent_70%)] blur-3xl" />
      </div>

      <div className="relative z-10">
        <Navbar onOpenAuth={() => setAuthOpen(true)} />

        <main className="mx-auto max-w-6xl px-4 py-6 sm:py-8 space-y-6">
          {loading ? (
            <div
              role="status"
              className="kb-card flex flex-col items-center justify-center gap-3 rounded-2xl p-10 text-center"
            >
              <span className="h-8 w-8 animate-spin rounded-full border-2 border-purple-500/25 border-t-purple-400 shadow-[0_0_16px_rgba(168,85,247,0.65)]" />
              <p className="text-sm font-medium text-purple-200/80">
                Connecting to live match arena...
              </p>
            </div>
          ) : error ? (
            <div
              role="alert"
              className="rounded-2xl border border-rose-500/45 bg-[#160912]/90 p-6 text-sm text-rose-200 shadow-[0_0_28px_-10px_rgba(225,29,72,0.5)]"
            >
              <span className="font-semibold text-rose-400">
                Failed to load match:
              </span>{" "}
              {error}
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
                simulatorRestarting={simulatorRestarting}
                statusBanner={statusBanner}
                onDismissBanner={handleDismissBanner}
              />

              <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
                <div className="space-y-6 lg:col-span-2">
                  <BallFeed balls={balls} />

                  <AskMatch matchId={MATCH_ID} />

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
      </div>

      <AuthModal isOpen={authOpen} onClose={() => setAuthOpen(false)} />
    </div>
  );
}