import { useEffect, useState } from "react";
import { apiFetch } from "../api/client.js";

const INTERVAL_OPTIONS = [
  { label: "1s (fast)", value: 1000 },
  { label: "1.5s", value: 1500 },
  { label: "2s", value: 2000 },
  { label: "3s (default)", value: 3000 },
  { label: "5s (slow)", value: 5000 },
];

export default function AdminControls({
  matchId,
  match,
  simulatorRunning,
  onStatusSync,
  onBowlData,
  onResetData,
}) {
  const [intervalMs, setIntervalMs] = useState(2000);
  const [busyAction, setBusyAction] = useState("");
  const [statusLoading, setStatusLoading] = useState(true);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");

  const isCompleted = match?.status === "completed";
  const isRunning = simulatorRunning === true;
  const isBusy = busyAction !== "";

  // Fetch initial simulator status when the admin panel mounts
  useEffect(() => {
    let cancelled = false;
    setStatusLoading(true);

    apiFetch(`/admin/matches/${matchId}/status`, { auth: true })
      .then((data) => {
        if (cancelled) return;
        if (typeof data.running === "boolean") {
          onStatusSync?.(data.running);
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err.message);
      })
      .finally(() => {
        if (!cancelled) setStatusLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [matchId, onStatusSync]);

  async function runAction(actionName, fn) {
    setBusyAction(actionName);
    setError("");
    setFeedback("");

    try {
      await fn();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyAction("");
    }
  }

  function handleBowl() {
    runAction("bowl", async () => {
      const data = await apiFetch(`/admin/matches/${matchId}/bowl`, {
        method: "POST",
        auth: true,
      });
      onBowlData?.(data);
      const label = data.ball?.isWicket
        ? "Wicket!"
        : `${data.ball?.totalRuns ?? 0} run(s)`;
      setFeedback(`Bowled #${data.ball?.seq ?? "?"} — ${label}`);
    });
  }

  function handleStart() {
    runAction("start", async () => {
      const data = await apiFetch(`/admin/matches/${matchId}/start`, {
        method: "POST",
        body: { intervalMs: Number(intervalMs) },
        auth: true,
      });
      if (typeof data.running === "boolean") {
        onStatusSync?.(data.running);
      }
      setFeedback(data.message || "Simulator started");
    });
  }

  function handlePause() {
    runAction("pause", async () => {
      const data = await apiFetch(`/admin/matches/${matchId}/pause`, {
        method: "POST",
        auth: true,
      });
      if (typeof data.running === "boolean") {
        onStatusSync?.(data.running);
      }
      setFeedback(data.message || "Simulator paused");
    });
  }

  function handleReset() {
    const ok = window.confirm(
      "Reset this match to a new cycle? Current balls stay archived in MongoDB."
    );
    if (!ok) return;

    runAction("reset", async () => {
      const data = await apiFetch(`/admin/matches/${matchId}/reset`, {
        method: "POST",
        auth: true,
      });
      onStatusSync?.(false);
      onResetData?.(data);
      setFeedback(data.message || "Match reset");
    });
  }

  return (
    <section className="kb-card rounded-2xl border-amber-400/35 p-5 shadow-[0_0_26px_-14px_rgba(245,158,11,0.35)]">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="kb-heading text-base font-bold text-[#F5F3FF]">
            Admin Controls
          </h2>
          <p className="text-[11px] text-zinc-400">
            Match: <span className="text-purple-200">{matchId}</span> •{" "}
            <span className="kb-nums">
              Cycle {match?.cycle ?? 1} • Ball #{match?.lastSeq ?? 0}
            </span>
          </p>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
            isCompleted
              ? "border-zinc-700 bg-zinc-900/90 text-zinc-300"
              : isRunning
                ? "border-purple-400/40 bg-purple-500/15 text-purple-200 shadow-[0_0_14px_-5px_rgba(168,85,247,0.75)]"
                : "border-amber-400/40 bg-amber-500/10 text-amber-300"
          }`}
        >
          {isRunning && !isCompleted && !statusLoading && (
            <span
              aria-hidden="true"
              className="kb-live-dot h-1.5 w-1.5 rounded-full"
            />
          )}
          {statusLoading
            ? "Syncing..."
            : isCompleted
              ? "Completed"
              : isRunning
                ? "Running"
                : "Paused"}
        </span>
      </div>

      <div className="mt-4">
        <label
          htmlFor="sim-interval"
          className="mb-1.5 block text-xs font-medium text-purple-200/80"
        >
          Auto-bowl speed
        </label>
        <select
          id="sim-interval"
          value={intervalMs}
          onChange={(e) => setIntervalMs(Number(e.target.value))}
          disabled={isBusy || isRunning}
          className="kb-input w-full rounded-xl px-3 py-2 text-sm disabled:opacity-50"
        >
          {INTERVAL_OPTIONS.map((opt) => (
            <option
              key={opt.value}
              value={opt.value}
              className="bg-[#0b0b12] text-[#F5F3FF]"
            >
              {opt.label}
            </option>
          ))}
        </select>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={handleStart}
          disabled={isBusy || isRunning || isCompleted}
          className="kb-btn-primary rounded-xl px-3 py-2.5 text-xs font-semibold"
        >
          {busyAction === "start" ? "Starting..." : "Start Auto-Bowl"}
        </button>

        <button
          type="button"
          onClick={handlePause}
          disabled={isBusy || !isRunning}
          className="rounded-xl border border-amber-400/40 bg-amber-500/10 px-3 py-2.5 text-xs font-semibold text-amber-300 transition hover:bg-amber-500/20 disabled:cursor-not-allowed disabled:opacity-45"
        >
          {busyAction === "pause" ? "Pausing..." : "Pause"}
        </button>

        <button
          type="button"
          onClick={handleBowl}
          disabled={isBusy || isCompleted}
          className="kb-btn-ghost rounded-xl px-3 py-2.5 text-xs font-semibold"
        >
          {busyAction === "bowl" ? "Bowling..." : "Bowl 1 Ball"}
        </button>

        <button
          type="button"
          onClick={handleReset}
          disabled={isBusy}
          className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2.5 text-xs font-semibold text-rose-300 transition hover:bg-rose-500/20 disabled:cursor-not-allowed disabled:opacity-45"
        >
          {busyAction === "reset" ? "Resetting..." : "Reset Match"}
        </button>
      </div>

      {feedback && (
        <p
          role="status"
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
    </section>
  );
}