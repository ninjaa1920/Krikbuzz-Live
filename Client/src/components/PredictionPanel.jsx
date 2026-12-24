import { useEffect, useMemo, useState } from "react";
import { apiFetch } from "../api/client.js";
import { useAuth } from "../context/AuthContext.jsx";

export default function PredictionPanel({
  matchId,
  match,
  refreshKey,
  onRequireAuth,
  onSubmitted,
  lastScoredNotice,
}) {
  const { user } = useAuth();

  const [predictions, setPredictions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [selectedOver, setSelectedOver] = useState(1);
  const [predictedRuns, setPredictedRuns] = useState("8");
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");

  const totalOvers = match?.totalOvers ?? match?.oversPerInnings ?? 5;
  const cycle = match?.cycle ?? 1;
  const isCompleted = match?.status === "completed";

  // Determine which innings and overs are still open for predictions
  const { targetInnings, openOvers } = useMemo(() => {
    if (!match || isCompleted) {
      return { targetInnings: null, openOvers: [] };
    }

    const innings =
      match.status === "innings_break" ? 2 : match.currentInnings || 1;
    const minOver =
      match.status === "innings_break" ? 1 : (match.currentOver || 0) + 1;

    const list = [];
    for (let ov = minOver; ov <= totalOvers; ov += 1) {
      list.push(ov);
    }

    return { targetInnings: innings, openOvers: list };
  }, [match, isCompleted, totalOvers]);

  // Keep selectedOver valid whenever the match advances to a new over
  useEffect(() => {
    if (openOvers.length === 0) return;
    if (!openOvers.includes(selectedOver)) {
      setSelectedOver(openOvers[0]);
    }
  }, [openOvers, selectedOver]);

  // Load this user's predictions when logged in, after scoring, or on match reset
  useEffect(() => {
    if (!user || !matchId) {
      setPredictions([]);
      return;
    }

    let cancelled = false;
    setLoading(true);

    apiFetch(`/matches/${matchId}/predictions/me`, { auth: true })
      .then((data) => {
        if (cancelled) return;
        const raw = Array.isArray(data)
          ? data
          : Array.isArray(data.predictions)
            ? data.predictions
            : [];
        const currentCycleOnly = raw.filter(
          (p) => p.cycle === undefined || p.cycle === cycle
        );
        setPredictions(currentCycleOnly);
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
  }, [user, matchId, cycle, refreshKey]);

  const alreadyPredictedSelected = useMemo(() => {
    if (!targetInnings || openOvers.length === 0) return false;
    return predictions.some(
      (p) => p.innings === targetInnings && p.over === selectedOver
    );
  }, [predictions, targetInnings, openOvers.length, selectedOver]);

  const sortedPredictions = useMemo(() => {
    return [...predictions].sort((a, b) => {
      if ((b.innings ?? 0) !== (a.innings ?? 0)) {
        return (b.innings ?? 0) - (a.innings ?? 0);
      }
      return (b.over ?? 0) - (a.over ?? 0);
    });
  }, [predictions]);

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setFeedback("");

    const parsedRuns = Number(predictedRuns);
    if (!Number.isInteger(parsedRuns) || parsedRuns < 0 || parsedRuns > 60) {
      setError("Enter a whole number of runs between 0 and 60.");
      return;
    }

    setSubmitting(true);
    try {
      const data = await apiFetch(`/matches/${matchId}/predictions`, {
        method: "POST",
        auth: true,
        body: {
          innings: targetInnings,
          over: selectedOver,
          predictedRuns: parsedRuns,
        },
      });

      const saved = data.prediction || data;
      setPredictions((prev) => {
        const filtered = prev.filter(
          (p) => !(p.innings === saved.innings && p.over === saved.over)
        );
        return [saved, ...filtered];
      });
      setFeedback(
        `Locked in ${parsedRuns} runs for Inn ${targetInnings}, Over ${selectedOver}.`
      );
      onSubmitted?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5 shadow-xl">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-slate-100">
            Over Predictions
          </h2>
          <p className="text-[11px] text-slate-400">
            Exact guess = 50 pts (−10 per run off)
          </p>
        </div>

        {targetInnings && openOvers.length > 0 && (
          <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-300">
            Inn {targetInnings} Open
          </span>
        )}
      </div>

      {lastScoredNotice && (
        <p className="mt-3 rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-xs text-sky-300">
          {lastScoredNotice}
        </p>
      )}

      {!user ? (
        <div className="mt-4 rounded-xl border border-dashed border-slate-700 bg-slate-950/60 p-4 text-center">
          <p className="text-xs text-slate-400">
            Sign in to predict runs for upcoming overs and climb the
            leaderboard.
          </p>
          <button
            type="button"
            onClick={onRequireAuth}
            className="mt-3 rounded-lg bg-emerald-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400"
          >
            Login / Sign up
          </button>
        </div>
      ) : (
        <>
          {isCompleted ? (
            <p className="mt-4 rounded-xl border border-slate-800 bg-slate-950/60 px-3.5 py-3 text-xs text-slate-400">
              Match completed — reset to a new cycle to place new predictions.
            </p>
          ) : openOvers.length === 0 ? (
            <p className="mt-4 rounded-xl border border-slate-800 bg-slate-950/60 px-3.5 py-3 text-xs text-slate-400">
              All overs in this innings have started. Next window opens at the
              innings break.
            </p>
          ) : (
            <form onSubmit={handleSubmit} className="mt-4 space-y-3">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label
                    htmlFor="pred-over"
                    className="mb-1 block text-xs text-slate-400"
                  >
                    Upcoming over
                  </label>
                  <select
                    id="pred-over"
                    value={selectedOver}
                    onChange={(e) => {
                      setSelectedOver(Number(e.target.value));
                      setError("");
                      setFeedback("");
                    }}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 outline-none focus:border-emerald-500"
                  >
                    {openOvers.map((ov) => (
                      <option key={ov} value={ov}>
                        Inn {targetInnings} • Over {ov}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="pred-runs"
                    className="mb-1 block text-xs text-slate-400"
                  >
                    Predicted runs
                  </label>
                  <input
                    id="pred-runs"
                    type="number"
                    min="0"
                    max="60"
                    step="1"
                    required
                    value={predictedRuns}
                    onChange={(e) => setPredictedRuns(e.target.value)}
                    disabled={alreadyPredictedSelected || submitting}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 outline-none focus:border-emerald-500 disabled:opacity-50"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={alreadyPredictedSelected || submitting}
                className="w-full rounded-lg bg-emerald-500 py-2 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {alreadyPredictedSelected
                  ? `Already predicted Inn ${targetInnings}, Over ${selectedOver}`
                  : submitting
                    ? "Saving..."
                    : `Predict Over ${selectedOver}`}
              </button>
            </form>
          )}

          {feedback && (
            <p className="mt-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
              {feedback}
            </p>
          )}

          {error && (
            <p className="mt-3 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {error}
            </p>
          )}

          <div className="mt-4 border-t border-slate-800 pt-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Your Picks (Cycle {cycle})
              </h3>
              {loading && (
                <span className="text-[11px] text-slate-500">Syncing...</span>
              )}
            </div>

            {sortedPredictions.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500">
                No predictions yet in this cycle.
              </p>
            ) : (
              <ul className="mt-2 max-h-44 space-y-1.5 overflow-y-auto pr-1">
                {sortedPredictions.map((pred) => {
                  const isScored = pred.status === "scored";
                  return (
                    <li
                      key={pred._id || `${pred.innings}-${pred.over}`}
                      className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2 text-xs"
                    >
                      <div>
                        <span className="font-semibold text-slate-200">
                          Inn {pred.innings} • Ov {pred.over}
                        </span>
                        <span className="ml-2 text-slate-400 tabular-nums">
                          Pick: <strong className="text-slate-200">{pred.predictedRuns}</strong>
                          {isScored && pred.actualRuns != null && (
                            <>
                              {" "}
                              / Actual:{" "}
                              <strong className="text-slate-200">{pred.actualRuns}</strong>
                            </>
                          )}
                        </span>
                      </div>

                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold tabular-nums ${
                          isScored
                            ? pred.pointsAwarded > 0
                              ? "border border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                              : "border border-slate-700 bg-slate-800 text-slate-400"
                            : "border border-amber-500/30 bg-amber-500/10 text-amber-300"
                        }`}
                      >
                        {isScored ? `${pred.pointsAwarded ?? 0} pts` : "Pending"}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </>
      )}
    </section>
  );
}