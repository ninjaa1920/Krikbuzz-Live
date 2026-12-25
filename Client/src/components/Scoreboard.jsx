import { useState } from "react";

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

function formatSummaryTime(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function renderHighlights(text) {
  if (!text) return null;
  const lines = String(text)
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  if (lines.length <= 1) {
    return <p className="mt-1.5 leading-relaxed text-slate-300">{text}</p>;
  }

  return (
    <ul className="mt-1.5 list-disc space-y-1 pl-4 leading-relaxed text-slate-300">
      {lines.map((line, i) => (
        <li key={i}>{line}</li>
      ))}
    </ul>
  );
}

export default function Scoreboard({
  match,
  scores,
  target,
  result,
  connectionState,
  simulatorRunning,
  simulatorRestarting,
  statusBanner,
  onDismissBanner,
}) {
  const [showAllCycles, setShowAllCycles] = useState(false);

  if (!match) return null;

  const teamA = match.teamA || "Team A";
  const teamB = match.teamB || "Team B";
  const totalOvers = match.totalOvers ?? match.oversPerInnings ?? 5;
  const currentCycle = match.cycle ?? 1;
  const currentInnings = match.currentInnings || 1;
  const isInningsBreak = match.status === "innings_break";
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
  const crr =
    activeScore?.runRate ??
    (legalBalls > 0 ? ((runs / legalBalls) * 6).toFixed(2) : "0.00");

  const battingTeam =
    match.battingTeam || (currentInnings === 1 ? teamA : teamB);

  const effectiveTarget =
    target ??
    (innings1 && (isInningsBreak || currentInnings === 2)
      ? getRuns(innings1) + 1
      : null);

  const runsNeeded =
    currentInnings === 2 && effectiveTarget != null
      ? Math.max(effectiveTarget - runs, 0)
      : null;
  const ballsRemaining =
    currentInnings === 2 ? Math.max(totalOvers * 6 - legalBalls, 0) : null;
  const rrr =
    runsNeeded !== null && ballsRemaining > 0
      ? ((runsNeeded / ballsRemaining) * 6).toFixed(2)
      : null;

  const headingText = isCompleted
    ? "Match Completed"
    : isInningsBreak
      ? "Innings Break"
      : `${battingTeam} Batting`;

  const banner =
    statusBanner ||
    (isInningsBreak
      ? {
          message: `Innings break! ${teamB} need ${effectiveTarget ?? "—"} to win.`,
          variant: "break",
        }
      : simulatorRestarting
        ? {
            message: "Match finished — starting a new live demo cycle shortly.",
            variant: "info",
          }
        : null);

  const canDismissBanner = Boolean(statusBanner) && !isInningsBreak;

  const allSummaries = Array.isArray(match.inningsSummaries)
    ? match.inningsSummaries
    : [];

  const currentCycleSummaries = allSummaries
    .filter((s) => (s.cycle ?? currentCycle) === currentCycle)
    .sort((a, b) => (a.innings ?? 0) - (b.innings ?? 0));

  const archivedSummaries = allSummaries
    .filter((s) => (s.cycle ?? currentCycle) !== currentCycle)
    .sort((a, b) => {
      const cycleDiff = (b.cycle ?? 0) - (a.cycle ?? 0);
      if (cycleDiff !== 0) return cycleDiff;
      return (a.innings ?? 0) - (b.innings ?? 0);
    });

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
    <div className="space-y-4">
      <section
        className="rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:p-6 shadow-xl"
        aria-label="Live scoreboard"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
              {teamA} vs {teamB} • {totalOvers} Overs • Cycle {currentCycle}
            </p>
            <h1 className="mt-1 text-lg font-bold text-slate-100">
              {headingText}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isInningsBreak && (
              <span className="rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 text-[11px] font-semibold text-amber-300">
                Innings Break
              </span>
            )}

            {simulatorRestarting ? (
              <span className="rounded-full border border-sky-500/40 bg-sky-500/15 px-2.5 py-1 text-[11px] font-semibold text-sky-300">
                Next match soon
              </span>
            ) : (
              simulatorRunning !== null &&
              !isCompleted &&
              !isInningsBreak && (
                <span
                  className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                    simulatorRunning
                      ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                      : "border-slate-700 bg-slate-800 text-slate-300"
                  }`}
                >
                  {simulatorRunning ? "Auto-bowling" : "Paused"}
                </span>
              )
            )}

            <span
              role="status"
              aria-live="polite"
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${wsBadge.classes}`}
            >
              <span
                aria-hidden="true"
                className={`h-2 w-2 rounded-full ${wsBadge.dot}`}
              />
              {wsBadge.text}
            </span>
          </div>
        </div>

        {banner && (
          <div
            role="status"
            aria-live="polite"
            className={`mt-4 flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
              banner.variant === "break"
                ? "border-amber-500/40 bg-amber-500/10 text-amber-200"
                : "border-sky-500/40 bg-sky-500/10 text-sky-200"
            }`}
          >
            <div className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className={`h-2 w-2 shrink-0 rounded-full ${
                  banner.variant === "break"
                    ? "bg-amber-400 animate-pulse"
                    : "bg-sky-400"
                }`}
              />
              <span>{banner.message}</span>
            </div>

            {canDismissBanner && onDismissBanner && (
              <button
                type="button"
                onClick={onDismissBanner}
                className="shrink-0 rounded px-1.5 py-0.5 text-[11px] opacity-75 transition hover:bg-white/10 hover:opacity-100 focus:outline-none focus:ring-2 focus:ring-sky-300"
                aria-label="Dismiss status message"
              >
                ✕
              </button>
            )}
          </div>
        )}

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

            {(isInningsBreak || currentInnings === 2) &&
              effectiveTarget != null && (
                <div>
                  <p className="text-[11px] uppercase tracking-wider text-slate-500">
                    Target
                  </p>
                  <p className="font-semibold text-emerald-400 tabular-nums">
                    {effectiveTarget}
                  </p>
                </div>
              )}

            {currentInnings === 2 && rrr !== null && !isCompleted && (
              <div>
                <p className="text-[11px] uppercase tracking-wider text-slate-500">
                  RRR
                </p>
                <p className="font-semibold text-amber-300 tabular-nums">
                  {rrr}
                </p>
              </div>
            )}
          </div>
        </div>

        {(innings1 && (currentInnings === 2 || isInningsBreak)) || result ? (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/70 px-3.5 py-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-400">
              {innings1 && (currentInnings === 2 || isInningsBreak) && (
                <span>
                  1st Inn ({teamA}):{" "}
                  <strong className="text-slate-200 tabular-nums">
                    {getRuns(innings1)}/{getWickets(innings1)} (
                    {formatOvers(innings1)})
                  </strong>
                </span>
              )}

              {innings2 && isCompleted && (
                <span>
                  2nd Inn ({teamB}):{" "}
                  <strong className="text-slate-200 tabular-nums">
                    {getRuns(innings2)}/{getWickets(innings2)} (
                    {formatOvers(innings2)})
                  </strong>
                </span>
              )}
            </div>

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

      {(currentCycleSummaries.length > 0 || archivedSummaries.length > 0) && (
        <section
          className="rounded-2xl border border-slate-800 bg-slate-900 p-5 shadow-xl"
          aria-labelledby="innings-summaries-heading"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2
                id="innings-summaries-heading"
                className="text-sm font-bold text-slate-100"
              >
                Innings Summaries
              </h2>
              <p className="text-[11px] text-slate-400">
                Cycle {currentCycle} AI highlights
              </p>
            </div>

            {archivedSummaries.length > 0 && (
              <button
                type="button"
                onClick={() => setShowAllCycles((v) => !v)}
                aria-expanded={showAllCycles}
                className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-[11px] font-medium text-slate-300 transition hover:border-slate-600 hover:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-400"
              >
                {showAllCycles
                  ? "Hide previous cycles"
                  : `Previous cycles (${archivedSummaries.length})`}
              </button>
            )}
          </div>

          {currentCycleSummaries.length === 0 ? (
            <p className="mt-3 rounded-xl border border-dashed border-slate-700 bg-slate-950/50 px-3.5 py-3 text-xs text-slate-400">
              No completed innings yet in Cycle {currentCycle}. Summaries appear
              automatically at the innings break and match end.
            </p>
          ) : (
            <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {currentCycleSummaries.map((summary, idx) => {
                const timeLabel = formatSummaryTime(summary.createdAt);
                const isFirst = summary.innings === 1;
                return (
                  <article
                    key={
                      summary._id ||
                      `c${currentCycle}-i${summary.innings}-${idx}`
                    }
                    className={`rounded-xl border px-3.5 py-3 text-xs ${
                      isFirst
                        ? "border-amber-500/30 bg-amber-500/5"
                        : "border-emerald-500/30 bg-emerald-500/5"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`font-semibold ${
                          isFirst ? "text-amber-300" : "text-emerald-300"
                        }`}
                      >
                        Innings {summary.innings} Highlights
                      </span>
                      {timeLabel && (
                        <span className="text-[10px] text-slate-500 tabular-nums">
                          {timeLabel}
                        </span>
                      )}
                    </div>
                    {renderHighlights(summary.highlights)}
                  </article>
                );
              })}
            </div>
          )}

          {showAllCycles && archivedSummaries.length > 0 && (
            <div className="mt-4 border-t border-slate-800 pt-3">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Archived Cycles
              </h3>
              <ul className="mt-2 max-h-48 space-y-2 overflow-y-auto pr-1">
                {archivedSummaries.map((summary, idx) => {
                  const timeLabel = formatSummaryTime(summary.createdAt);
                  return (
                    <li
                      key={
                        summary._id ||
                        `arch-c${summary.cycle}-i${summary.innings}-${idx}`
                      }
                      className="rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-semibold text-slate-300">
                          Cycle {summary.cycle} • Innings {summary.innings}
                        </span>
                        {timeLabel && (
                          <span className="text-[10px] text-slate-500 tabular-nums">
                            {timeLabel}
                          </span>
                        )}
                      </div>
                      {renderHighlights(summary.highlights)}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </section>
      )}
    </div>
  );
}