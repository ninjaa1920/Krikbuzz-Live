import { useEffect, useRef, useState } from "react";
import { apiFetch } from "../api/client.js";
import { useAuth } from "../context/AuthContext.jsx";

const MAX_CHAT_LENGTH = 280;

function formatTime(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export default function LiveChat({
  matchId,
  messages,
  loading,
  error: loadError,
  onRequireAuth,
  onMessageSent,
}) {
  const { user } = useAuth();
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState("");
  const bottomRef = useRef(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length]);

  const currentUserId = user?.id || user?._id;
  const trimmed = text.trim();
  const remaining = MAX_CHAT_LENGTH - text.length;

  async function handleSubmit(e) {
    e.preventDefault();
    if (!trimmed || sending) return;

    setSending(true);
    setSendError("");

    try {
      const data = await apiFetch(`/matches/${matchId}/chat`, {
        method: "POST",
        auth: true,
        body: { text: trimmed },
      });

      const saved = data.chatMessage || data.message || data;
      if (saved && saved.text) {
        onMessageSent?.(saved);
      }
      setText("");
    } catch (err) {
      setSendError(err.message);
    } finally {
      setSending(false);
    }
  }

  return (
    <section
      className="rounded-2xl border border-slate-800 bg-slate-900 p-5 shadow-xl"
      aria-labelledby="live-chat-heading"
    >
      <div className="flex items-center justify-between gap-2">
        <h2
          id="live-chat-heading"
          className="text-base font-bold text-slate-100"
        >
          Live Chat
        </h2>
        <span className="text-xs text-slate-400">
          {loading
            ? "Loading..."
            : `${messages.length} ${messages.length === 1 ? "message" : "messages"}`}
        </span>
      </div>

      {loadError && (
        <p
          role="alert"
          className="mt-3 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300"
        >
          Failed to load chat: {loadError}
        </p>
      )}

      <div
        role="log"
        aria-live="polite"
        aria-relevant="additions"
        className="mt-4 h-72 overflow-y-auto rounded-xl border border-slate-800 bg-slate-950/70 p-3 space-y-2.5"
      >
        {loading ? (
          <p className="py-20 text-center text-xs text-slate-500">
            Loading recent messages...
          </p>
        ) : messages.length === 0 ? (
          <p className="py-20 text-center text-xs text-slate-400">
            No messages yet. Say hi or react to the next ball.
          </p>
        ) : (
          messages.map((msg, idx) => {
            const msgUserId = msg.userId?._id || msg.userId;
            const isMe =
              currentUserId &&
              msgUserId &&
              String(msgUserId) === String(currentUserId);
            const isAdmin = msg.senderRole === "admin";
            const timeLabel = formatTime(msg.createdAt || msg.timestamp);

            return (
              <div
                key={msg._id || `${msg.senderName}-${msg.createdAt || idx}`}
                className={`rounded-xl border px-3 py-2 text-sm ${
                  isMe
                    ? "border-emerald-500/30 bg-emerald-500/10"
                    : "border-slate-800 bg-slate-900/90"
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span
                      className={`truncate font-semibold ${
                        isMe ? "text-emerald-300" : "text-slate-200"
                      }`}
                    >
                      {msg.senderName || "Fan"}
                      {isMe && (
                        <span className="ml-1 text-[10px] font-normal text-emerald-400/80">
                          (you)
                        </span>
                      )}
                    </span>

                    {isAdmin && (
                      <span className="rounded-full border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-amber-300">
                        admin
                      </span>
                    )}
                  </div>

                  {timeLabel && (
                    <span className="shrink-0 text-[10px] text-slate-500 tabular-nums">
                      {timeLabel}
                    </span>
                  )}
                </div>

                <p className="mt-1 break-words text-slate-300">{msg.text}</p>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {!user ? (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-slate-700 bg-slate-950/60 px-3.5 py-2.5 text-xs text-slate-400">
          <span>Sign in to send messages in the live match chat.</span>
          <button
            type="button"
            onClick={onRequireAuth}
            className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-400"
          >
            Login / Sign up
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="mt-3 space-y-2">
          <div className="flex gap-2">
            <label htmlFor="chat-message-input" className="sr-only">
              Chat message
            </label>
            <input
              id="chat-message-input"
              type="text"
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                if (sendError) setSendError("");
              }}
              maxLength={MAX_CHAT_LENGTH}
              placeholder="Write a message about the match..."
              disabled={sending}
              className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={!trimmed || sending}
              className="shrink-0 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-emerald-400 focus:ring-offset-2 focus:ring-offset-slate-900"
            >
              {sending ? "Sending..." : "Send"}
            </button>
          </div>

          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span role="alert" className="text-rose-300">
              {sendError}
            </span>
            <span
              className={`shrink-0 tabular-nums ${
                remaining < 30 ? "text-amber-300" : "text-slate-500"
              }`}
            >
              {text.length}/{MAX_CHAT_LENGTH}
            </span>
          </div>
        </form>
      )}
    </section>
  );
}