import { useEffect, useState } from "react";
import { useAuth } from "../context/AuthContext.jsx";

export default function AuthModal({ isOpen, onClose }) {
  const { login, register } = useAuth();

  const [mode, setMode] = useState("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;

    function handleKeyDown(e) {
      if (e.key === "Escape") onClose();
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  function switchMode(nextMode) {
    setMode(nextMode);
    setError("");
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setSubmitting(true);

    try {
      if (mode === "login") {
        await login(email.trim(), password);
      } else {
        await register(name.trim(), email.trim(), password);
      }
      setName("");
      setEmail("");
      setPassword("");
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="auth-modal-title"
        className="kb-card-hero w-full max-w-sm rounded-2xl p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2
            id="auth-modal-title"
            className="kb-heading text-lg font-bold text-[#F5F3FF]"
          >
            {mode === "login" ? "Welcome back" : "Create fan account"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-2 py-1 text-zinc-400 transition hover:bg-purple-500/15 hover:text-purple-100 focus:outline-none focus:ring-2 focus:ring-purple-400"
            aria-label="Close sign-in dialog"
          >
            ✕
          </button>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-1 rounded-xl border border-purple-500/20 bg-[#07070d] p-1">
          <button
            type="button"
            aria-pressed={mode === "login"}
            onClick={() => switchMode("login")}
            className={`rounded-lg border py-1.5 text-xs font-semibold transition focus:outline-none focus:ring-2 focus:ring-purple-400 ${
              mode === "login"
                ? "border-purple-400/35 bg-purple-600/25 text-purple-100 shadow-[0_0_14px_-4px_rgba(168,85,247,0.65)]"
                : "border-transparent text-zinc-400 hover:text-purple-100"
            }`}
          >
            Login
          </button>
          <button
            type="button"
            aria-pressed={mode === "register"}
            onClick={() => switchMode("register")}
            className={`rounded-lg border py-1.5 text-xs font-semibold transition focus:outline-none focus:ring-2 focus:ring-purple-400 ${
              mode === "register"
                ? "border-purple-400/35 bg-purple-600/25 text-purple-100 shadow-[0_0_14px_-4px_rgba(168,85,247,0.65)]"
                : "border-transparent text-zinc-400 hover:text-purple-100"
            }`}
          >
            Register
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
          {mode === "register" && (
            <div>
              <label
                htmlFor="auth-name"
                className="mb-1.5 block text-xs font-medium text-purple-200/80"
              >
                Name
              </label>
              <input
                id="auth-name"
                type="text"
                autoComplete="name"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your name"
                className="kb-input w-full rounded-xl px-3.5 py-2.5 text-sm"
              />
            </div>
          )}

          <div>
            <label
              htmlFor="auth-email"
              className="mb-1.5 block text-xs font-medium text-purple-200/80"
            >
              Email
            </label>
            <input
              id="auth-email"
              type="email"
              autoComplete="email"
              autoFocus={mode === "login"}
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="fan@test.com"
              className="kb-input w-full rounded-xl px-3.5 py-2.5 text-sm"
            />
          </div>

          <div>
            <label
              htmlFor="auth-password"
              className="mb-1.5 block text-xs font-medium text-purple-200/80"
            >
              Password
            </label>
            <input
              id="auth-password"
              type="password"
              autoComplete={
                mode === "login" ? "current-password" : "new-password"
              }
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="kb-input w-full rounded-xl px-3.5 py-2.5 text-sm"
            />
          </div>

          {error && (
            <p
              role="alert"
              className="rounded-xl border border-rose-500/45 bg-rose-950/40 px-3 py-2 text-xs text-rose-200"
            >
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="kb-btn-primary w-full rounded-xl py-2.5 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-purple-400 focus:ring-offset-2 focus:ring-offset-[#0b0b12]"
          >
            {submitting
              ? "Please wait..."
              : mode === "login"
                ? "Login"
                : "Create account"}
          </button>
        </form>
      </div>
    </div>
  );
}