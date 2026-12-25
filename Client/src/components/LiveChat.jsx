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
      className="kb-card rounded-2xl p-5"
      aria-labelledby="live-chat-heading"
    >
      <div className="flex items-center justify-between gap-2">
        <h2
          id="live-chat-heading"
          className="kb-heading text-base font-bold text-[#F5F3FF]"
        >
          Live Chat
        </h2>
        <span className="kb-nums rounded-full border border-purple-500/25 bg-purple-500/10 px-2.5 py-0.5 text-[11px] text-purple-200">
          {loading
            ? "Loading..."
            : `${messages.length} ${messages.length === 1 ? "message" : "messages"}`}
        </span>
      </div>

      {loadError && (
        <p
          role="alert"
          className="mt-3 rounded-xl border border-rose-500/45 bg-rose-950/40 px-3 py-2 text-xs text-rose-200"
        >
          Failed to load chat: {loadError}
        </p>
      )}

      <div
        role="log"
        aria-live="polite"
        aria-relevant="additions"
        className="mt-4 h-72 space-y-2.5 overflow-y-auto rounded-xl border border-purple-500/20 bg-[#07070d]/90 p-3"
      >
        {loading ? (
          <p className="py-20 text-center text-xs text-zinc-500">
            Loading recent messages...
          </p>
        ) : messages.length === 0 ? (
          <p className="py-20 text-center text-xs text-zinc-400">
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
                    ? "border-purple-400/40 bg-purple-500/[0.12] shadow-[0_0_18px_-10px_rgba(168,85,247,0.65)]"
                    : "border-purple-500/15 bg-[#0f0f1a]/90"
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span
                      className={`truncate font-semibold ${
                        isMe ? "text-purple-200" : "text-[#F5F3FF]"
                      }`}
                    >
                      {msg.senderName || "Fan"}
                      {isMe && (
                        <span className="ml-1 text-[10px] font-normal text-purple-300/80">
                          (you)
                        </span>
                      )}
                    </span>

                    {isAdmin && (
                      <span className="rounded-full border border-amber-400/40 bg-amber-500/10 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-amber-300">
                        admin
                      </span>
                    )}
                  </div>

                  {timeLabel && (
                    <span className="kb-nums shrink-0 text-[10px] text-zinc-500">
                      {timeLabel}
                    </span>
                  )}
                </div>

                <p className="mt-1 break-words leading-relaxed text-zinc-200">
                  {msg.text}
                </p>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {!user ? (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-purple-500/25 bg-[#09090f] px-3.5 py-2.5 text-xs text-zinc-400">
          <span>Sign in to send messages in the live match chat.</span>
          <button
            type="button"
            onClick={onRequireAuth}
            className="kb-btn-primary rounded-xl px-3.5 py-1.5 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-purple-400"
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
              className="kb-input min-w-0 flex-1 rounded-xl px-3.5 py-2.5 text-sm disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={!trimmed || sending}
              className="kb-btn-primary shrink-0 rounded-xl px-4 py-2.5 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-purple-400 focus:ring-offset-2 focus:ring-offset-[#0b0b12]"
            >
              {sending ? "Sending..." : "Send"}
            </button>
          </div>

          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span role="alert" className="text-rose-300">
              {sendError}
            </span>
            <span
              className={`kb-nums shrink-0 ${
                remaining < 30 ? "text-amber-300" : "text-zinc-500"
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