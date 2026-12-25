import { useState } from "react";
import { apiFetch } from "../api/client.js";

const QUICK_QUESTIONS = [
  "Who is the top scorer?",
  "Who has the most wickets?",
  "What is the current score?",
  "How many extras so far?",
];

export default function AskMatch({ matchId }) {
  const [question, setQuestion] = useState("");
  const [history, setHistory] = useState([]);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState("");

  async function submitQuestion(rawText) {
    const clean = rawText.trim();
    if (!clean || asking) return;

    setAsking(true);
    setError("");

    try {
      const data = await apiFetch(`/matches/${matchId}/ask`, {
        method: "POST",
        body: { question: clean },
      });

      const answer = data?.answer || "No answer returned.";
      setHistory((prev) =>
        [
          {
            id: `${Date.now()}-${prev.length}`,
            question: clean,
            answer,
          },
          ...prev,
        ].slice(0, 5)
      );
      setQuestion("");
    } catch (err) {
      setError(err.message);
    } finally {
      setAsking(false);
    }
  }

  function handleSubmit(e) {
    e.preventDefault();
    submitQuestion(question);
  }

  return (
    <section
      className="rounded-2xl border border-slate-800 bg-slate-900 p-5 shadow-xl"
      aria-labelledby="ask-match-heading"
    >
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2
            id="ask-match-heading"
            className="text-base font-bold text-slate-100"
          >
            Ask the Match
          </h2>
          <p className="text-[11px] text-slate-400">
            Grounded strictly in live stored match stats
          </p>
        </div>
        <span className="rounded-full border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-sky-300">
          AI
        </span>
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5">
        {QUICK_QUESTIONS.map((q) => (
          <button
            key={q}
            type="button"
            disabled={asking}
            onClick={() => submitQuestion(q)}
            className="rounded-full border border-slate-700 bg-slate-950 px-2.5 py-1 text-[11px] text-slate-300 transition hover:border-sky-500/50 hover:text-sky-200 disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-sky-400"
          >
            {q}
          </button>
        ))}
      </div>

      <form onSubmit={handleSubmit} className="mt-3 flex gap-2">
        <label htmlFor="ask-match-input" className="sr-only">
          Ask a question about the current match
        </label>
        <input
          id="ask-match-input"
          type="text"
          maxLength={400}
          value={question}
          disabled={asking}
          onChange={(e) => {
            setQuestion(e.target.value);
            if (error) setError("");
          }}
          placeholder="e.g. Who hit the most runs?"
          className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 outline-none focus:border-sky-500 focus:ring-1 focus:ring-sky-500 disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={!question.trim() || asking}
          className="shrink-0 rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-sky-400 focus:ring-offset-2 focus:ring-offset-slate-900"
        >
          {asking ? "Asking..." : "Ask"}
        </button>
      </form>

      {error && (
        <p
          role="alert"
          className="mt-3 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300"
        >
          {error}
        </p>
      )}

      <div className="mt-3 space-y-2" aria-live="polite">
        {history.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-700 bg-slate-950/50 px-3 py-3 text-xs text-slate-400">
            Ask about top scorers, wickets, extras, boundaries, or target.
            Questions outside stored match data are refused safely.
          </p>
        ) : (
          history.map((item) => (
            <article
              key={item.id}
              className="rounded-xl border border-slate-800 bg-slate-950/70 px-3.5 py-2.5 text-xs"
            >
              <p className="font-semibold text-slate-200">{item.question}</p>
              <p className="mt-1 leading-relaxed text-sky-200">{item.answer}</p>
            </article>
          ))
        )}
      </div>
    </section>
  );
}