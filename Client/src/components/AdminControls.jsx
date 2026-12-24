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
    <section className="rounded-2xl border border-amber-500/30 bg-slate-900 p-5 shadow-xl">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-slate-100">Admin Controls</h2>
          <p className="text-[11px] text-slate-400">
            Match: <span className="text-slate-200">{matchId}</span> • Cycle{" "}
            {match?.cycle ?? 1} • Ball #{match?.lastSeq ?? 0}
          </p>
        </div>

        <span
          className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
            isCompleted
              ? "border-slate-600 bg-slate-800 text-slate-300"
              : isRunning
                ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                : "border-amber-500/40 bg-amber-500/10 text-amber-300"
          }`}
        >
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
          className="mb-1 block text-xs text-slate-400"
        >
          Auto-bowl speed
        </label>
        <select
          id="sim-interval"
          value={intervalMs}
          onChange={(e) => setIntervalMs(Number(e.target.value))}
          disabled={isBusy || isRunning}
          className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 outline-none focus:border-amber-500 disabled:opacity-50"
        >
          {INTERVAL_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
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
          className="rounded-lg bg-emerald-500 px-3 py-2 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busyAction === "start" ? "Starting..." : "Start Auto-Bowl"}
        </button>

        <button
          type="button"
          onClick={handlePause}
          disabled={isBusy || !isRunning}
          className="rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-2 text-xs font-semibold text-amber-300 transition hover:bg-amber-500/25 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busyAction === "pause" ? "Pausing..." : "Pause"}
        </button>

        <button
          type="button"
          onClick={handleBowl}
          disabled={isBusy || isCompleted}
          className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-100 transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busyAction === "bowl" ? "Bowling..." : "Bowl 1 Ball"}
        </button>

        <button
          type="button"
          onClick={handleReset}
          disabled={isBusy}
          className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-300 transition hover:bg-rose-500/20 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busyAction === "reset" ? "Resetting..." : "Reset Match"}
        </button>
      </div>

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
    </section>
  );
}