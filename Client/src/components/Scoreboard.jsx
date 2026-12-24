function formatOvers(score) {
  if (!score) return "0.0";
  if (score.overs !== undefined && score.overs !== null) {
    return String(score.overs);
  }
  const legalBalls = score.legalBalls ?? score.balls ?? 0;
  return `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
}

function getLegalBalls(score) {
  if (!score) return 0;
  if (typeof score.legalBalls === "number") return score.legalBalls;
  if (typeof score.balls === "number") return score.balls;
  if (score.overs !== undefined && score.overs !== null) {
    const [ov, b] = String(score.overs).split(".");
    return (Number(ov) || 0) * 6 + (Number(b) || 0);
  }
  return 0;
}

function getRuns(score) {
  return score?.runs ?? score?.totalRuns ?? 0;
}

function getWickets(score) {
  return score?.wickets ?? 0;
}

export default function Scoreboard({
  match,
  scores,
  target,
  result,
  connectionState,
  simulatorRunning,
}) {
  if (!match) return null;

  const teamA = match.teamA || "Team A";
  const teamB = match.teamB || "Team B";
  const totalOvers = match.totalOvers ?? match.oversPerInnings ?? 5;
  const currentInnings = match.currentInnings || 1;
  const isCompleted = match.status === "completed";

  const innings1 = scores.find((s) => s.innings === 1) || null;
  const innings2 = scores.find((s) => s.innings === 2) || null;
  const activeScore =
    scores.find((s) => s.innings === currentInnings) ||
    innings2 ||
    innings1 ||
    null;

  const runs = getRuns(activeScore);
  const wickets = getWickets(activeScore);
  const legalBalls = getLegalBalls(activeScore);
  const crr = legalBalls > 0 ? ((runs / legalBalls) * 6).toFixed(2) : "0.00";

  const battingTeam =
    match.battingTeam || (currentInnings === 1 ? teamA : teamB);

  const runsNeeded =
    currentInnings === 2 && target != null ? Math.max(target - runs, 0) : null;
  const ballsRemaining =
    currentInnings === 2 ? Math.max(totalOvers * 6 - legalBalls, 0) : null;
  const rrr =
    runsNeeded !== null && ballsRemaining > 0
      ? ((runsNeeded / ballsRemaining) * 6).toFixed(2)
      : null;

  const wsBadge =
    connectionState === "connected"
      ? {
          dot: "bg-emerald-400 animate-pulse",
          text: "WS Connected",
          classes: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
        }
      : connectionState === "connecting"
        ? {
            dot: "bg-amber-400",
            text: "Connecting...",
            classes: "border-amber-500/30 bg-amber-500/10 text-amber-300",
          }
        : {
            dot: "bg-rose-400",
            text: "Reconnecting...",
            classes: "border-rose-500/30 bg-rose-500/10 text-rose-300",
          };

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:p-6 shadow-xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
            {teamA} vs {teamB} • {totalOvers} Overs • Cycle {match.cycle ?? 1}
          </p>
          <h1 className="mt-1 text-lg font-bold text-slate-100">
            {isCompleted ? "Match Completed" : `${battingTeam} Batting`}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {simulatorRunning !== null && !isCompleted && (
            <span
              className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                simulatorRunning
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                  : "border-slate-700 bg-slate-800 text-slate-300"
              }`}
            >
              {simulatorRunning ? "Auto-bowling" : "Paused"}
            </span>
          )}

          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${wsBadge.classes}`}
          >
            <span className={`h-2 w-2 rounded-full ${wsBadge.dot}`} />
            {wsBadge.text}
          </span>
        </div>
      </div>

      <div className="mt-5 flex flex-wrap items-end justify-between gap-4 border-t border-slate-800 pt-5">
        <div className="flex items-baseline gap-3">
          <span className="text-4xl sm:text-5xl font-extrabold tracking-tight text-slate-50 tabular-nums">
            {runs}/{wickets}
          </span>
          <span className="text-base sm:text-lg font-medium text-slate-400 tabular-nums">
            ({formatOvers(activeScore)} / {totalOvers} ov)
          </span>
        </div>

        <div className="flex flex-wrap gap-4 text-sm">
          <div>
            <p className="text-[11px] uppercase tracking-wider text-slate-500">
              CRR
            </p>
            <p className="font-semibold text-slate-200 tabular-nums">{crr}</p>
          </div>

          {currentInnings === 2 && target != null && (
            <>
              <div>
                <p className="text-[11px] uppercase tracking-wider text-slate-500">
                  Target
                </p>
                <p className="font-semibold text-emerald-400 tabular-nums">
                  {target}
                </p>
              </div>
              {rrr !== null && !isCompleted && (
                <div>
                  <p className="text-[11px] uppercase tracking-wider text-slate-500">
                    RRR
                  </p>
                  <p className="font-semibold text-amber-300 tabular-nums">
                    {rrr}
                  </p>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {(innings1 && currentInnings === 2) || result ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/70 px-3.5 py-2.5 text-xs">
          {innings1 && currentInnings === 2 && (
            <span className="text-slate-400">
              1st Innings ({teamA}):{" "}
              <strong className="text-slate-200 tabular-nums">
                {getRuns(innings1)}/{getWickets(innings1)} ({formatOvers(innings1)})
              </strong>
            </span>
          )}

          {result ? (
            <span className="font-semibold text-emerald-400">
              {typeof result === "string"
                ? result
                : result.summary || result.message || JSON.stringify(result)}
            </span>
          ) : (
            runsNeeded !== null &&
            ballsRemaining !== null &&
            !isCompleted && (
              <span className="font-medium text-amber-300 tabular-nums">
                Need {runsNeeded} runs in {ballsRemaining} balls
              </span>
            )
          )}
        </div>
      ) : null}
    </section>
  );
}