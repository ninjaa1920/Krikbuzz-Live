import { useEffect, useState } from "react";
import { apiFetch } from "../api/client.js";
import { useAuth } from "../context/AuthContext.jsx";

export default function Leaderboard({ matchId, cycle, refreshKey }) {
  const { user } = useAuth();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!matchId) return;

    let cancelled = false;
    setLoading(true);
    setError("");

    apiFetch(`/matches/${matchId}/leaderboard`, { auth: true })
      .then((data) => {
        if (cancelled) return;
        const list = Array.isArray(data)
          ? data
          : Array.isArray(data.leaderboard)
            ? data.leaderboard
            : Array.isArray(data.rankings)
              ? data.rankings
              : [];
        setRows(list);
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
  }, [matchId, cycle, refreshKey]);

  const currentUserId = user?.id || user?._id;

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5 shadow-xl">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-bold text-slate-100">Leaderboard</h2>
        <span className="text-xs text-slate-400">
          {loading ? "Refreshing..." : `${rows.length} ranked`}
        </span>
      </div>

      {error ? (
        <p className="mt-3 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
          {error}
        </p>
      ) : rows.length === 0 ? (
        <p className="mt-3 rounded-xl border border-dashed border-slate-700 bg-slate-950/50 px-3.5 py-5 text-center text-xs text-slate-400">
          No scored predictions yet in Cycle {cycle}. Make a guess before an
          over finishes to get on the board.
        </p>
      ) : (
        <ol className="mt-3 space-y-2">
          {rows.map((row, idx) => {
            const rank = row.rank ?? idx + 1;
            const name =
              row.name || row.userName || row.username || row.user?.name || "Fan";
            const points = row.totalPoints ?? row.points ?? row.score ?? 0;
            const rowUserId = row.userId || row.user?._id || row.user?.id;
            const isMe =
              currentUserId && rowUserId && String(rowUserId) === String(currentUserId);
            const scoredCount =
              row.predictionsScored ?? row.predictionsCount ?? row.count ?? null;

            const rankStyle =
              rank === 1
                ? "bg-amber-400/20 text-amber-300 border-amber-400/40"
                : rank === 2
                  ? "bg-slate-300/15 text-slate-200 border-slate-400/40"
                  : rank === 3
                    ? "bg-orange-500/15 text-orange-300 border-orange-500/40"
                    : "bg-slate-800 text-slate-400 border-slate-700";

            return (
              <li
                key={rowUserId || row._id || `${name}-${rank}`}
                className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs ${
                  isMe
                    ? "border-emerald-500/40 bg-emerald-500/10"
                    : "border-slate-800 bg-slate-950/70"
                }`}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-[11px] font-bold tabular-nums ${rankStyle}`}
                  >
                    {rank}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-slate-100">
                      {name}
                      {isMe && (
                        <span className="ml-1.5 text-[10px] font-normal text-emerald-300">
                          (you)
                        </span>
                      )}
                    </p>
                    {scoredCount !== null && (
                      <p className="text-[10px] text-slate-500">
                        {scoredCount} over{scoredCount === 1 ? "" : "s"} scored
                      </p>
                    )}
                  </div>
                </div>

                <span className="ml-2 shrink-0 font-bold text-emerald-400 tabular-nums">
                  {points} pts
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}