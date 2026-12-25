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
    <section className="kb-card rounded-2xl p-5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="kb-heading text-base font-bold text-[#F5F3FF]">
          Leaderboard
        </h2>
        <span className="kb-nums rounded-full border border-purple-500/25 bg-purple-500/10 px-2.5 py-0.5 text-[11px] text-purple-200">
          {loading ? "Refreshing..." : `${rows.length} ranked`}
        </span>
      </div>

      {error ? (
        <p
          role="alert"
          className="mt-3 rounded-xl border border-rose-500/45 bg-rose-950/40 px-3 py-2 text-xs text-rose-200"
        >
          {error}
        </p>
      ) : rows.length === 0 ? (
        <p className="mt-3 rounded-xl border border-dashed border-purple-500/25 bg-[#09090f] px-3.5 py-5 text-center text-xs text-zinc-400">
          No scored predictions yet in Cycle {cycle}. Make a guess before an
          over finishes to get on the board.
        </p>
      ) : (
        <ol className="mt-3 space-y-2">
          {rows.map((row, idx) => {
            const rank = row.rank ?? idx + 1;
            const name =
              row.name ||
              row.userName ||
              row.username ||
              row.user?.name ||
              "Fan";
            const points = row.totalPoints ?? row.points ?? row.score ?? 0;
            const rowUserId = row.userId || row.user?._id || row.user?.id;
            const isMe =
              currentUserId &&
              rowUserId &&
              String(rowUserId) === String(currentUserId);
            const scoredCount =
              row.predictionsScored ?? row.predictionsCount ?? row.count ?? null;

            const rankStyle =
              rank === 1
                ? "border-amber-400/50 bg-amber-400/15 text-amber-300 shadow-[0_0_12px_-4px_rgba(251,191,36,0.65)]"
                : rank === 2
                  ? "border-zinc-400/40 bg-zinc-300/15 text-zinc-100"
                  : rank === 3
                    ? "border-orange-400/45 bg-orange-500/15 text-orange-300"
                    : "border-purple-500/20 bg-[#161623] text-zinc-400";

            return (
              <li
                key={rowUserId || row._id || `${name}-${rank}`}
                className={`flex items-center justify-between rounded-xl border px-3 py-2.5 text-xs ${
                  isMe
                    ? "border-purple-400/45 bg-purple-500/[0.12] shadow-[0_0_18px_-10px_rgba(168,85,247,0.7)]"
                    : "border-purple-500/15 bg-[#0d0d16]/85"
                }`}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    className={`kb-nums flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-[11px] font-bold ${rankStyle}`}
                  >
                    {rank}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-[#F5F3FF]">
                      {name}
                      {isMe && (
                        <span className="ml-1.5 text-[10px] font-normal text-purple-300/85">
                          (you)
                        </span>
                      )}
                    </p>
                    {scoredCount !== null && (
                      <p className="text-[10px] text-zinc-500">
                        {scoredCount} over{scoredCount === 1 ? "" : "s"} scored
                      </p>
                    )}
                  </div>
                </div>

                <span className="kb-nums kb-glow-text ml-2 shrink-0 font-bold text-purple-300">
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