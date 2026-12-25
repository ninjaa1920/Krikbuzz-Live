import { useEffect, useMemo, useState } from "react";
import { apiFetch } from "../api/client.js";
import { useAuth } from "../context/AuthContext.jsx";

const BUCKETS = [
  { value: "0-5", label: "0–5", hint: "Tight over" },
  { value: "6-10", label: "6–10", hint: "Par over" },
  { value: "11+", label: "11+", hint: "Big over" },
];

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
  const [selectedBucket, setSelectedBucket] = useState("6-10");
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

  // Keep selectedOver valid whenever the match advances
  useEffect(() => {
    if (openOvers.length === 0) return;
    if (!openOvers.includes(selectedOver)) {
      setSelectedOver(openOvers[0]);
    }
  }, [openOvers, selectedOver]);

  // Fetch user's predictions on login, scoring, or match reset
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

    setSubmitting(true);
    try {
      const data = await apiFetch(`/matches/${matchId}/predictions`, {
        method: "POST",
        auth: true,
        body: {
          innings: targetInnings,
          over: selectedOver,
          bucket: selectedBucket,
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
        `Locked in "${selectedBucket}" for Inn ${targetInnings}, Over ${selectedOver}.`
      );
      onSubmitted?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section
      className="kb-card rounded-2xl p-5"
      aria-labelledby="predictions-heading"
    >
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2
            id="predictions-heading"
            className="kb-heading text-base font-bold text-[#F5F3FF]"
          >
            Over Predictions
          </h2>
          <p className="text-[11px] text-zinc-400">
            10 pts exact bucket • 3 pts adjacent bucket
          </p>
        </div>

        {targetInnings && openOvers.length > 0 && (
          <span className="rounded-full border border-purple-400/40 bg-purple-500/15 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-purple-200 shadow-[0_0_14px_-5px_rgba(168,85,247,0.75)]">
            Inn {targetInnings} Open
          </span>
        )}
      </div>

      {lastScoredNotice && (
        <p
          role="status"
          aria-live="polite"
          className="mt-3 rounded-xl border border-fuchsia-400/35 bg-fuchsia-500/10 px-3 py-2 text-xs text-fuchsia-200"
        >
          {lastScoredNotice}
        </p>
      )}

      {!user ? (
        <div className="mt-4 rounded-xl border border-dashed border-purple-500/25 bg-[#09090f] p-4 text-center">
          <p className="text-xs leading-relaxed text-zinc-400">
            Sign in to predict runs buckets for upcoming overs and climb the
            leaderboard.
          </p>
          <button
            type="button"
            onClick={onRequireAuth}
            className="kb-btn-primary mt-3 rounded-xl px-4 py-2 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-purple-400 focus:ring-offset-2 focus:ring-offset-[#0b0b12]"
          >
            Login / Sign up
          </button>
        </div>
      ) : (
        <>
          {isCompleted ? (
            <p className="kb-tile mt-4 rounded-xl px-3.5 py-3 text-xs text-zinc-400">
              Match completed — next demo cycle will open fresh predictions.
            </p>
          ) : openOvers.length === 0 ? (
            <p className="kb-tile mt-4 rounded-xl px-3.5 py-3 text-xs text-zinc-400">
              All overs in this innings have started. Next window opens at the
              innings break.
            </p>
          ) : (
            <form onSubmit={handleSubmit} className="mt-4 space-y-3">
              <div>
                <label
                  htmlFor="pred-over"
                  className="mb-1.5 block text-xs font-medium text-purple-200/80"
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
                  className="kb-input w-full rounded-xl px-3 py-2 text-sm"
                >
                  {openOvers.map((ov) => (
                    <option
                      key={ov}
                      value={ov}
                      className="bg-[#0b0b12] text-[#F5F3FF]"
                    >
                      Inn {targetInnings} • Over {ov}
                    </option>
                  ))}
                </select>
              </div>

              <fieldset>
                <legend className="mb-1.5 block text-xs font-medium text-purple-200/80">
                  Runs bucket
                </legend>
                <div className="grid grid-cols-3 gap-2">
                  {BUCKETS.map((b) => {
                    const active = selectedBucket === b.value;
                    return (
                      <button
                        key={b.value}
                        type="button"
                        aria-pressed={active}
                        disabled={alreadyPredictedSelected || submitting}
                        onClick={() => {
                          setSelectedBucket(b.value);
                          setError("");
                          setFeedback("");
                        }}
                        className={`rounded-xl border px-2 py-2.5 text-center transition focus:outline-none focus:ring-2 focus:ring-purple-400 disabled:cursor-not-allowed disabled:opacity-45 ${
                          active
                            ? "border-purple-400 bg-gradient-to-br from-purple-600/30 to-fuchsia-600/20 text-white shadow-[0_0_20px_-5px_rgba(168,85,247,0.75)]"
                            : "border-purple-500/20 bg-[#12121d] text-purple-100/85 hover:border-purple-400/50 hover:bg-purple-500/10"
                        }`}
                      >
                        <span className="kb-nums block text-sm font-bold">
                          {b.label}
                        </span>
                        <span
                          className={`block text-[10px] ${
                            active ? "text-purple-200/90" : "text-zinc-400"
                          }`}
                        >
                          {b.hint}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </fieldset>

              <button
                type="submit"
                disabled={alreadyPredictedSelected || submitting}
                className="kb-btn-primary w-full rounded-xl py-2.5 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-purple-400 focus:ring-offset-2 focus:ring-offset-[#0b0b12]"
              >
                {alreadyPredictedSelected
                  ? `Already predicted Inn ${targetInnings}, Over ${selectedOver}`
                  : submitting
                    ? "Saving..."
                    : `Predict "${selectedBucket}" for Over ${selectedOver}`}
              </button>
            </form>
          )}

          {feedback && (
            <p
              role="status"
              aria-live="polite"
              className="mt-3 rounded-xl border border-purple-400/35 bg-purple-500/10 px-3 py-2 text-xs text-purple-200"
            >
              {feedback}
            </p>
          )}

          {error && (
            <p
              role="alert"
              className="mt-3 rounded-xl border border-rose-500/45 bg-rose-950/40 px-3 py-2 text-xs text-rose-200"
            >
              {error}
            </p>
          )}

          <div className="mt-4 border-t border-purple-500/20 pt-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-purple-200/75">
                Your Picks (Cycle {cycle})
              </h3>
              {loading && (
                <span className="text-[11px] text-zinc-500">Syncing...</span>
              )}
            </div>

            {sortedPredictions.length === 0 ? (
              <p className="mt-2 text-xs text-zinc-500">
                No predictions yet in this cycle.
              </p>
            ) : (
              <ul className="mt-2 max-h-44 space-y-1.5 overflow-y-auto pr-1">
                {sortedPredictions.map((pred) => {
                  const isScored = pred.status === "scored";
                  const pickLabel = pred.bucket
                    ? pred.bucket
                    : `${pred.predictedRuns ?? "?"} runs`;

                  return (
                    <li
                      key={pred._id || `${pred.innings}-${pred.over}`}
                      className="flex items-center justify-between gap-2 rounded-xl border border-purple-500/15 bg-[#0d0d16]/85 px-3 py-2 text-xs"
                    >
                      <div>
                        <span className="kb-nums font-semibold text-[#F5F3FF]">
                          Inn {pred.innings} • Ov {pred.over}
                        </span>
                        <span className="kb-nums ml-2 text-zinc-400">
                          Pick:{" "}
                          <strong className="text-purple-100">
                            {pickLabel}
                          </strong>
                          {isScored && pred.actualRuns != null && (
                            <>
                              {" "}
                              / Actual:{" "}
                              <strong className="text-purple-100">
                                {pred.actualRuns}
                                {pred.actualBucket
                                  ? ` (${pred.actualBucket})`
                                  : ""}
                              </strong>
                            </>
                          )}
                        </span>
                      </div>

                      <span
                        className={`kb-nums shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          isScored
                            ? pred.pointsAwarded >= 10
                              ? "border border-purple-400/50 bg-purple-500/20 text-purple-200 shadow-[0_0_12px_-4px_rgba(168,85,247,0.8)]"
                              : pred.pointsAwarded > 0
                                ? "border border-fuchsia-400/40 bg-fuchsia-500/10 text-fuchsia-200"
                                : "border border-zinc-700 bg-zinc-900 text-zinc-400"
                            : "border border-amber-400/35 bg-amber-500/10 text-amber-300"
                        }`}
                      >
                        {isScored
                          ? `${pred.pointsAwarded ?? 0} pts`
                          : "Pending"}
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