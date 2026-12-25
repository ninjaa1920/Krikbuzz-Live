import { useAuth } from "../context/AuthContext.jsx";

export default function Navbar({ onOpenAuth }) {
  const { user, authLoading, logout } = useAuth();

  return (
    <header className="sticky top-0 z-20 border-b border-purple-500/20 bg-[#050508]/80 shadow-[0_1px_0_rgba(168,85,247,0.08),0_12px_32px_-20px_rgba(124,58,237,0.5)] backdrop-blur-xl">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
        <div className="flex items-center gap-2.5">
          <span
            aria-hidden="true"
            className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-purple-500 via-violet-600 to-fuchsia-600 text-xs font-extrabold text-white shadow-[0_0_18px_-2px_rgba(168,85,247,0.85)]"
          >
            K
          </span>
          <span className="kb-heading text-xl font-bold tracking-tight text-white">
            Krik
            <span className="bg-gradient-to-r from-purple-300 via-purple-400 to-fuchsia-400 bg-clip-text text-transparent">
              buzz
            </span>
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-purple-400/40 bg-purple-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-purple-200 shadow-[0_0_14px_-4px_rgba(168,85,247,0.75)]">
            <span
              aria-hidden="true"
              className="kb-live-dot h-1.5 w-1.5 rounded-full"
            />
            Live
          </span>
        </div>

        <div className="flex items-center gap-3">
          {authLoading ? (
            <span className="text-xs text-zinc-400">Checking account...</span>
          ) : user ? (
            <>
              <div className="hidden sm:flex items-center gap-2 text-sm">
                <span className="font-medium text-purple-50">{user.name}</span>
                <span
                  className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                    user.role === "admin"
                      ? "border-amber-400/40 bg-amber-500/10 text-amber-300"
                      : "border-purple-400/30 bg-purple-500/10 text-purple-200"
                  }`}
                >
                  {user.role}
                </span>
              </div>
              <button
                type="button"
                onClick={logout}
                className="kb-btn-ghost rounded-lg px-3 py-1.5 text-xs font-medium"
              >
                Logout
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="kb-btn-primary rounded-lg px-3.5 py-1.5 text-xs font-semibold"
            >
              Login / Sign up
            </button>
          )}
        </div>
      </div>
    </header>
  );
}