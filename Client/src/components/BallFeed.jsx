function getBallBadge(ball) {
  if (ball.isWicket) {
    return {
      label: "W",
      classes: "bg-rose-500/20 text-rose-300 border-rose-500/40",
    };
  }

  const extra = String(ball.extraType || "").toUpperCase();
  if (extra === "WD" || extra === "WIDE") {
    return {
      label: "WD",
      classes: "bg-amber-500/20 text-amber-300 border-amber-500/40",
    };
  }
  if (extra === "NB" || extra === "NO_BALL" || extra === "NOBALL") {
    return {
      label: "NB",
      classes: "bg-amber-500/20 text-amber-300 border-amber-500/40",
    };
  }

  const runs = ball.totalRuns ?? ball.runsOffBat ?? ball.runs ?? 0;
  if (runs === 6) {
    return {
      label: "6",
      classes: "bg-violet-500/20 text-violet-300 border-violet-500/40",
    };
  }
  if (runs === 4) {
    return {
      label: "4",
      classes: "bg-emerald-500/20 text-emerald-300 border-emerald-500/40",
    };
  }
  return {
    label: String(runs),
    classes: "bg-slate-800 text-slate-200 border-slate-700",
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
      className="rounded-2xl border border-slate-800 bg-slate-900 p-5 shadow-xl"
      aria-labelledby="ball-feed-heading"
    >
      <div className="flex items-center justify-between">
        <h2
          id="ball-feed-heading"
          className="text-base font-bold text-slate-100"
        >
          Ball-by-Ball Feed
        </h2>
        <span className="text-xs text-slate-400">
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
        <p className="mt-4 rounded-xl border border-dashed border-slate-700 bg-slate-950/50 px-4 py-8 text-center text-sm text-slate-400">
          No balls bowled in this cycle yet. Live deliveries appear here
          automatically.
        </p>
      ) : (
        <ul className="mt-4 space-y-2.5 max-h-[460px] overflow-y-auto pr-1">
          {balls.map((ball) => {
            const badge = getBallBadge(ball);
            return (
              <li
                key={ball._id || `${ball.cycle ?? 1}-${ball.seq}`}
                className="flex items-start gap-3 rounded-xl border border-slate-800 bg-slate-950/70 px-3.5 py-2.5"
              >
                <span
                  aria-hidden="true"
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border text-xs font-bold tabular-nums ${badge.classes}`}
                >
                  {badge.label}
                </span>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                    <span className="font-semibold text-slate-200 tabular-nums">
                      {getOverLabel(ball)}
                    </span>
                    {ball.innings && <span>Innings {ball.innings}</span>}
                    {ball.seq !== undefined && (
                      <span className="text-[11px] text-slate-500 tabular-nums">
                        #{ball.seq}
                      </span>
                    )}
                    {ball.extraType && ball.extraType !== "none" && (
                      <span className="text-amber-300">
                        +{ball.totalRuns ?? 0} ({ball.extraType.replace("_", " ")})
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-sm text-slate-300">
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