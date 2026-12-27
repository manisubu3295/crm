import { useState, useEffect } from "react";
import type { CSSProperties, ReactNode } from "react";
import { Sidebar, MobileMenuButton } from "./Sidebar.js";
import { useSocket } from "../../hooks/useSocket.js";
import { usePipelineStages } from "../../hooks/usePipelineStages.js";
import { cn } from "../../lib/utils.js";
import { HelpCircle, LogOut, Mail, X } from "lucide-react";
import { toast } from "sonner";
import { UserGuide } from "../guide/UserGuide.js";
import { useAuth } from "../../lib/auth.js";
import { apiRequest } from "../../lib/queryClient.js";
import { NotificationBell } from "../notifications/NotificationBell.js";
import { roleLabel } from "../../lib/utils.js";

interface AppShellProps {
  children: ReactNode;
  title?: string;
  /** Remove padding and use overflow-hidden — for full-height chat/inbox layouts */
  fullBleed?: boolean;
}

const COLLAPSED_KEY = "crm_sidebar_collapsed";

function formatDate() {
  return new Date().toLocaleDateString("en-IN", {
    weekday: "short", month: "short", day: "numeric",
  });
}

export function AppShell({ children, title, fullBleed }: AppShellProps) {
  useSocket();
  usePipelineStages(); // syncs tenant-configured stage labels/colors app-wide
  const { user, logout } = useAuth();

  const [collapsed, setCollapsed] = useState(() => {
    try { return localStorage.getItem(COLLAPSED_KEY) === "1"; } catch { return false; }
  });
  const [mobileOpen, setMobileOpen] = useState(false);
  const [showGuide, setShowGuide] = useState(false);

  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 1024px)");
    const closeOnDesktop = () => { if (desktop.matches) setMobileOpen(false); };
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === "Escape") setMobileOpen(false); };
    desktop.addEventListener("change", closeOnDesktop);
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      desktop.removeEventListener("change", closeOnDesktop);
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, []);

  const toggleCollapse = () => {
    const next = !collapsed;
    setCollapsed(next);
    try { localStorage.setItem(COLLAPSED_KEY, next ? "1" : "0"); } catch {}
  };

  const sidebarWidth = collapsed ? "68px" : "256px";

  return (
    <div
      className="relative flex min-h-screen min-w-0 overflow-x-clip bg-background"
      style={{ "--crm-sidebar-width": sidebarWidth } as CSSProperties}
    >
      {/* Subtle radial background glow */}
      <div className="pointer-events-none fixed inset-0 -z-10 bg-[radial-gradient(ellipse_at_0%_0%,rgba(59,130,246,0.06),transparent_45%),radial-gradient(ellipse_at_100%_100%,rgba(99,102,241,0.06),transparent_45%)]" />

      {/* Desktop sidebar */}
      <div className="hidden lg:block">
        <Sidebar collapsed={collapsed} onToggle={toggleCollapse} />
      </div>

      {/* Mobile sidebar + overlay */}
      <div className="lg:hidden">
        <MobileMenuButton open={mobileOpen} onClick={() => setMobileOpen((open) => !open)} />
        {mobileOpen && (
          <>
            <div
              className="fixed inset-0 z-30 bg-black/40 backdrop-blur-[2px]"
              onClick={() => setMobileOpen(false)}
            />
            <div className="fixed inset-y-0 left-0 z-40 animate-in slide-in-from-left duration-200">
              <Sidebar collapsed={false} onToggle={() => setMobileOpen(false)} onNavigate={() => setMobileOpen(false)} />
            </div>
          </>
        )}
      </div>

      {/* Main content column */}
      <div
        className="crm-main-column flex min-h-screen min-w-0 w-full flex-1 flex-col transition-[margin,width] duration-300"
      >
        {/* ── Rainbow gradient accent line (2px) ── */}
        <div className="h-[2px] shrink-0 bg-gradient-to-r from-blue-500 via-indigo-500 to-violet-500 top-gradient-bar" />

        {/* ── Premium Top Header ── */}
        <header className="sticky top-0 z-20 flex h-[60px] min-w-0 shrink-0 items-center gap-2 border-b border-slate-200/80 bg-white/90 px-3 shadow-[0_1px_8px_rgba(15,23,42,0.06)] backdrop-blur sm:gap-4 sm:px-5">
          {/* Left: title + vertical accent */}
          <div className="flex min-w-0 flex-1 items-center gap-3 pl-10 lg:pl-0">
            {title && (
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="h-4 w-[3px] rounded-full bg-gradient-to-b from-blue-500 to-indigo-500 shrink-0" />
                <h1 className="text-[14.5px] font-semibold text-foreground tracking-tight truncate">
                  {title}
                </h1>
              </div>
            )}
          </div>

          {/* Right: date · help · notifications · avatar */}
          <div className="flex shrink-0 items-center gap-1">
            <span className="hidden sm:block text-[11px] font-medium text-muted-foreground/50 mr-3 tabular-nums tracking-wide">
              {formatDate()}
            </span>

            <button
              onClick={() => setShowGuide(true)}
              title="Open User Guide"
              className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors"
            >
              <HelpCircle className="h-4 w-4" />
            </button>

            <NotificationBell />

            {/* User chip + sign out */}
            {user && (
              <div className="ml-2 flex items-center gap-2 shrink-0">
                <div className="flex h-7 w-7 cursor-default items-center justify-center rounded-lg bg-gradient-to-br from-blue-500 to-indigo-600 text-[11px] font-bold text-white shadow-sm shadow-blue-500/30 shrink-0">
                  {user.fullName?.charAt(0)?.toUpperCase() ?? "?"}
                </div>
                <div className="hidden sm:block leading-tight">
                  <p className="text-[12px] font-semibold text-foreground leading-none">{user.fullName}</p>
                  <p className="text-[10px] text-muted-foreground">{roleLabel(user.role)}</p>
                </div>
                <button
                  onClick={logout}
                  title="Sign Out"
                  className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-500 transition-colors"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>
        </header>

        {showGuide && <UserGuide onClose={() => setShowGuide(false)} />}


        {/* Page content */}
        {fullBleed ? (
          <main className="crm-reveal flex min-h-0 flex-1 overflow-hidden">
            {children}
          </main>
        ) : (
          <main className="crm-reveal min-w-0 flex-1 overflow-auto px-3 py-4 sm:p-6">
            <div className="mx-auto w-full max-w-7xl space-y-6">
              {children}
            </div>
          </main>
        )}
      </div>
    </div>
  );
}

