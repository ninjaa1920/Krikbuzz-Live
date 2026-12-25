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
      className="kb-card rounded-2xl p-5"
      aria-labelledby="ask-match-heading"
    >
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2
            id="ask-match-heading"
            className="kb-heading text-base font-bold text-[#F5F3FF]"
          >
            Ask the Match
          </h2>
          <p className="text-[11px] text-zinc-400">
            Grounded strictly in live stored match stats
          </p>
        </div>
        <span className="rounded-full border border-fuchsia-400/40 bg-gradient-to-r from-purple-500/20 to-fuchsia-500/20 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-fuchsia-200 shadow-[0_0_14px_-4px_rgba(192,38,211,0.75)]">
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
            className="rounded-full border border-purple-500/25 bg-[#12121d] px-3 py-1 text-[11px] font-medium text-purple-100/85 transition hover:border-purple-400/60 hover:bg-purple-500/15 hover:text-white disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-purple-400"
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
          className="kb-input min-w-0 flex-1 rounded-xl px-3.5 py-2.5 text-sm disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={!question.trim() || asking}
          className="kb-btn-primary shrink-0 rounded-xl px-4 py-2.5 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-purple-400 focus:ring-offset-2 focus:ring-offset-[#0b0b12]"
        >
          {asking ? "Asking..." : "Ask"}
        </button>
      </form>

      {error && (
        <p
          role="alert"
          className="mt-3 rounded-xl border border-rose-500/45 bg-rose-950/40 px-3 py-2 text-xs text-rose-200"
        >
          {error}
        </p>
      )}

      <div className="mt-3 space-y-2" aria-live="polite">
        {history.length === 0 ? (
          <p className="rounded-xl border border-dashed border-purple-500/25 bg-[#09090f] px-3.5 py-3 text-xs text-zinc-400">
            Ask about top scorers, wickets, extras, boundaries, or target.
            Questions outside stored match data are refused safely.
          </p>
        ) : (
          history.map((item) => (
            <article
              key={item.id}
              className="rounded-xl border border-purple-500/20 bg-[#0d0d16]/90 px-4 py-3 text-xs"
            >
              <p className="font-semibold text-[#F5F3FF]">{item.question}</p>
              <p className="mt-1.5 border-l-2 border-purple-500/60 pl-2.5 leading-relaxed text-purple-200">
                {item.answer}
              </p>
            </article>
          ))
        )}
      </div>
    </section>
  );
}