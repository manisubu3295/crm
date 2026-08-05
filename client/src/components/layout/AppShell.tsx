import { useState, useEffect } from "react";
import type { ReactNode } from "react";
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
  const [isMobile, setIsMobile] = useState(false);
  const [showGuide, setShowGuide] = useState(false);

  useEffect(() => {
    const check = () => setIsMobile(window.innerWidth < 1024);
    check();
    window.addEventListener("resize", check);
    return () => window.removeEventListener("resize", check);
  }, []);

  const toggleCollapse = () => {
    const next = !collapsed;
    setCollapsed(next);
    try { localStorage.setItem(COLLAPSED_KEY, next ? "1" : "0"); } catch {}
  };

  const sidebarWidth = collapsed ? "68px" : "256px";

  return (
    <div className="relative flex min-h-screen bg-background">
      {/* Subtle radial background glow */}
      <div className="pointer-events-none fixed inset-0 -z-10 bg-[radial-gradient(ellipse_at_0%_0%,rgba(59,130,246,0.06),transparent_45%),radial-gradient(ellipse_at_100%_100%,rgba(99,102,241,0.06),transparent_45%)]" />

      {/* Desktop sidebar */}
      {!isMobile && (
        <Sidebar collapsed={collapsed} onToggle={toggleCollapse} />
      )}

      {/* Mobile sidebar + overlay */}
      {isMobile && (
        <>
          <MobileMenuButton onClick={() => setMobileOpen(true)} />
          {mobileOpen && (
            <div
              className="fixed inset-0 z-30 bg-black/40 backdrop-blur-[2px]"
              onClick={() => setMobileOpen(false)}
            />
          )}
          <div className={cn(
            "fixed inset-y-0 left-0 z-40 transition-transform duration-300",
            mobileOpen ? "translate-x-0" : "-translate-x-full"
          )}>
            <Sidebar collapsed={false} onToggle={() => setMobileOpen(false)} onNavigate={() => setMobileOpen(false)} />
          </div>
        </>
      )}

      {/* Main content column */}
      <div
        className="flex flex-1 flex-col min-h-screen transition-all duration-300"
        style={!isMobile ? { marginLeft: sidebarWidth } : undefined}
      >
        {/* ── Rainbow gradient accent line (2px) ── */}
        <div className="h-[2px] shrink-0 bg-gradient-to-r from-blue-500 via-indigo-500 to-violet-500 top-gradient-bar" />

        {/* ── Premium Top Header ── */}
        <header className="sticky top-0 z-20 flex h-[60px] shrink-0 items-center glass border-b border-slate-200/80 px-5 gap-4 shadow-[0_1px_8px_rgba(15,23,42,0.06)]">
          {/* Left: title + vertical accent */}
          <div className={cn("flex items-center gap-3 flex-1 min-w-0", isMobile && "pl-10")}>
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
          <div className="flex items-center gap-1 shrink-0">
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
                  <p className="text-[10px] capitalize text-muted-foreground">{user.role}</p>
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

        {user && user.emailVerified === false && <VerifyEmailBanner userId={user.id} />}

        {/* Page content */}
        {fullBleed ? (
          <main className="crm-reveal flex-1 overflow-hidden">
            {children}
          </main>
        ) : (
          <main className="crm-reveal flex-1 overflow-y-auto p-4 sm:p-6">
            <div className="mx-auto max-w-7xl space-y-6">
              {children}
            </div>
          </main>
        )}
      </div>
    </div>
  );
}

const DISMISS_KEY_PREFIX = "crm_verify_banner_dismissed_";

function VerifyEmailBanner({ userId }: { userId: string }) {
  const [dismissed, setDismissed] = useState(() => localStorage.getItem(DISMISS_KEY_PREFIX + userId) === "1");
  const [sending, setSending] = useState(false);

  if (dismissed) return null;

  const dismiss = () => {
    localStorage.setItem(DISMISS_KEY_PREFIX + userId, "1");
    setDismissed(true);
  };

  const resend = async () => {
    setSending(true);
    try {
      await apiRequest("POST", "/api/auth/resend-verification");
      toast.success("Verification email sent — check your inbox");
    } catch {
      toast.error("Failed to resend — try again later");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex items-center gap-3 border-b border-amber-200 bg-amber-50 px-5 py-2 text-[12.5px] text-amber-800">
      <Mail className="h-4 w-4 shrink-0" />
      <span className="flex-1">Please verify your email address to secure your account.</span>
      <button onClick={resend} disabled={sending} className="font-semibold underline underline-offset-2 hover:text-amber-900 disabled:opacity-50">
        {sending ? "Sending…" : "Resend email"}
      </button>
      <button onClick={dismiss} className="text-amber-500 hover:text-amber-700">
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
