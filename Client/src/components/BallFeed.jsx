function getBallBadge(ball) {
  if (ball.isWicket) {
    return {
      label: "W",
      classes:
        "bg-rose-600 text-white border-rose-300/60 shadow-[0_0_18px_-3px_rgba(225,29,72,0.85)]",
    };
  }

  const extra = String(ball.extraType || "").toUpperCase();
  if (extra === "WD" || extra === "WIDE") {
    return {
      label: "WD",
      classes: "bg-amber-500/10 text-amber-300 border-amber-400/50",
    };
  }
  if (extra === "NB" || extra === "NO_BALL" || extra === "NOBALL") {
    return {
      label: "NB",
      classes: "bg-amber-500/10 text-amber-300 border-amber-400/50",
    };
  }

  const runs = ball.totalRuns ?? ball.runsOffBat ?? ball.runs ?? 0;
  if (runs === 6) {
    return {
      label: "6",
      classes:
        "bg-gradient-to-br from-purple-600 to-fuchsia-600 text-white border-fuchsia-300/60 shadow-[0_0_20px_-2px_rgba(192,38,211,0.9)]",
    };
  }
  if (runs === 4) {
    return {
      label: "4",
      classes:
        "bg-violet-600 text-white border-violet-300/55 shadow-[0_0_16px_-3px_rgba(124,58,237,0.85)]",
    };
  }
  if (runs === 0) {
    return {
      label: "0",
      classes: "bg-[#14141f] text-zinc-400 border-zinc-700/70",
    };
  }
  return {
    label: String(runs),
    classes: "bg-[#1e1630] text-purple-100 border-purple-500/30",
  };
}

function getOverLabel(ball) {
  if (ball.over !== undefined && ball.ballInOver !== undefined) {
    return `${ball.over}.${ball.ballInOver}`;
  }
  if (ball.overBall) return String(ball.overBall);
  if (ball.seq !== undefined) return `#${ball.seq}`;
  return "";
}

export default function BallFeed({ balls }) {
  const latestBall = balls[0] || null;

  return (
    <section
      className="kb-card rounded-2xl p-5"
      aria-labelledby="ball-feed-heading"
    >
      <div className="flex items-center justify-between gap-2">
        <h2
          id="ball-feed-heading"
          className="kb-heading text-base font-bold text-[#F5F3FF]"
        >
          Ball-by-Ball Feed
        </h2>
        <span className="kb-nums rounded-full border border-purple-500/25 bg-purple-500/10 px-2.5 py-0.5 text-[11px] text-purple-200">
          Latest {balls.length} {balls.length === 1 ? "ball" : "balls"}
        </span>
      </div>

      {/* Screen-reader announcement for newest delivery only */}
      <p className="sr-only" aria-live="polite" aria-atomic="true">
        {latestBall
          ? `Over ${getOverLabel(latestBall)}. ${latestBall.commentary || "Delivery bowled."}`
          : ""}
      </p>

      {balls.length === 0 ? (
        <p className="mt-4 rounded-xl border border-dashed border-purple-500/25 bg-[#09090f] px-4 py-8 text-center text-sm text-zinc-400">
          No balls bowled in this cycle yet. Live deliveries appear here
          automatically.
        </p>
      ) : (
        <ul className="mt-4 max-h-[460px] space-y-2.5 overflow-y-auto pr-1">
          {balls.map((ball, idx) => {
            const badge = getBallBadge(ball);
            const isLatest = idx === 0;
            return (
              <li
                key={ball._id || `${ball.cycle ?? 1}-${ball.seq}`}
                className={`kb-ball-in flex items-start gap-3 rounded-xl border px-3.5 py-2.5 transition ${
                  isLatest
                    ? "border-purple-400/40 bg-purple-500/[0.08] shadow-[0_0_20px_-10px_rgba(168,85,247,0.65)]"
                    : "border-purple-500/15 bg-[#0d0d16]/85 hover:border-purple-500/30"
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`kb-nums flex h-9 w-9 shrink-0 items-center justify-center rounded-full border text-xs font-bold ${badge.classes}`}
                >
                  {badge.label}
                </span>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
                    <span className="kb-nums font-semibold text-purple-100">
                      {getOverLabel(ball)}
                    </span>
                    {ball.innings && <span>Innings {ball.innings}</span>}
                    {ball.seq !== undefined && (
                      <span className="kb-nums text-[11px] text-zinc-500">
                        #{ball.seq}
                      </span>
                    )}
                    {ball.extraType && ball.extraType !== "none" && (
                      <span className="text-amber-300">
                        +{ball.totalRuns ?? 0} ({ball.extraType.replace("_", " ")})
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-sm leading-relaxed text-zinc-200">
                    {ball.commentary || "Delivery bowled."}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}