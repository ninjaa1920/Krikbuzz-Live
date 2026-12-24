import { useAuth } from "../context/AuthContext.jsx";

export default function Navbar({ onOpenAuth }) {
  const { user, authLoading, logout } = useAuth();

  return (
    <header className="sticky top-0 z-20 border-b border-slate-800 bg-slate-950/90 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
        <div className="flex items-center gap-2.5">
          <span className="text-xl font-bold tracking-tight text-emerald-400">
            Krikbuzz
          </span>
          <span className="rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-300">
            Live
          </span>
        </div>

        <div className="flex items-center gap-3">
          {authLoading ? (
            <span className="text-xs text-slate-400">Checking account...</span>
          ) : user ? (
            <>
              <div className="hidden sm:flex items-center gap-2 text-sm">
                <span className="font-medium text-slate-200">{user.name}</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                    user.role === "admin"
                      ? "bg-amber-500/15 text-amber-300 border border-amber-500/40"
                      : "bg-slate-800 text-slate-300 border border-slate-700"
                  }`}
                >
                  {user.role}
                </span>
              </div>
              <button
                type="button"
                onClick={logout}
                className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-slate-600 hover:bg-slate-800"
              >
                Logout
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="rounded-lg bg-emerald-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400"
            >
              Login / Sign up
            </button>
          )}
        </div>
      </div>
    </header>
  );
}