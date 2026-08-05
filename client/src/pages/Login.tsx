import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { useLocation } from "wouter";
import { Loader2, BarChart2, Users, Zap, Eye, EyeOff, ArrowLeft, KeyRound } from "lucide-react";
import { useAuth } from "../lib/auth.js";
import { Button } from "../components/ui/button.js";
import { Input } from "../components/ui/input.js";

const DEFAULT_TENANT_ID = "marcellotech";
const WEBSITE_URL = import.meta.env.DEV ? "http://localhost:3000" : "/";

const schema = z.object({
  username: z.string().min(1, "Username required"),
  password: z.string().min(1, "Password required"),
});
type FormData = z.infer<typeof schema>;

const FEATURES = [
  { icon: Users,    text: "360° Lead Management" },
  { icon: BarChart2, text: "Real-time Analytics" },
  { icon: Zap,       text: "Smart Automation" },
];

type View = "login" | "forgot" | "reset";

export function LoginPage() {
  const { login } = useAuth();
  const [, navigate] = useLocation();
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [view, setView] = useState<View>("login");

  // Forgot password state
  const [forgotUsername, setForgotUsername] = useState("");
  const [forgotLoading, setForgotLoading] = useState(false);

  // Reset password state
  const [resetToken, setResetToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [showNewPw, setShowNewPw] = useState(false);
  const [resetLoading, setResetLoading] = useState(false);

  const [workspace, setWorkspace] = useState(
    () => localStorage.getItem("crm_tenant") ?? DEFAULT_TENANT_ID
  );

  const { register, handleSubmit, formState: { errors } } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: { username: "admin", password: "" },
  });

  const onSubmit = async (data: FormData) => {
    if (!workspace.trim()) { toast.error("Enter your workspace ID"); return; }
    setLoading(true);
    try {
      await login(workspace.trim(), data.username, data.password);
      navigate("/");
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const handleForgot = async () => {
    if (!forgotUsername.trim()) { toast.error("Enter your username"); return; }
    setForgotLoading(true);
    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Tenant": workspace.trim() || DEFAULT_TENANT_ID },
        body: JSON.stringify({ username: forgotUsername.trim() }),
      });
      await res.json();
      toast.success("If that account exists, a reset token has been sent.");
      setView("reset");
    } catch {
      toast.error("Request failed — please try again");
    } finally {
      setForgotLoading(false);
    }
  };

  const handleReset = async () => {
    if (!resetToken.trim()) { toast.error("Enter your reset token"); return; }
    if (newPassword.length < 8) { toast.error("New password must be at least 8 characters"); return; }
    setResetLoading(true);
    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Tenant": workspace.trim() || DEFAULT_TENANT_ID },
        body: JSON.stringify({ token: resetToken.trim(), newPassword }),
      });
      const json = await res.json();
      if (!json.ok) { toast.error(json.message ?? "Reset failed"); return; }
      toast.success("Password updated — sign in with your new password");
      setView("login");
      setResetToken("");
      setNewPassword("");
    } catch {
      toast.error("Request failed — please try again");
    } finally {
      setResetLoading(false);
    }
  };

  const leftPanel = (
    <div className="hidden lg:flex lg:w-[440px] flex-col justify-between relative overflow-hidden shrink-0 p-10 bg-[#070E1B]">
      {/* Animated orbs */}
      <div className="anim-orb absolute -top-24 -left-24 h-80 w-80 rounded-full bg-gradient-to-br from-blue-600/30 to-indigo-600/20 blur-3xl pointer-events-none" />
      <div className="anim-orb absolute -bottom-32 -right-32 h-96 w-96 rounded-full bg-gradient-to-tl from-violet-600/25 to-indigo-600/15 blur-3xl pointer-events-none" style={{ animationDelay: "2.2s" }} />
      <div className="anim-orb absolute top-1/2 left-1/3 h-48 w-48 rounded-full bg-indigo-500/10 blur-2xl pointer-events-none" style={{ animationDelay: "1.1s" }} />

      {/* Dot grid overlay */}
      <div className="absolute inset-0 bg-dot-grid opacity-[0.35] pointer-events-none" />

      {/* Brand */}
      <div className="relative flex items-center gap-3 anim-fade-up">
        <div className="relative flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 shadow-lg shadow-blue-600/30">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="white">
            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
          </svg>
          <span className="absolute inset-0 rounded-xl bg-white/10" />
        </div>
        <div>
          <p className="text-[15px] font-bold text-white tracking-tight">CRM</p>
          <p className="text-[11px] text-slate-500 tracking-wide">Lead Management Platform</p>
        </div>
      </div>

      {/* Hero text + features */}
      <div className="relative space-y-8">
        <div className="anim-fade-up space-y-3" style={{ animationDelay: "0.1s" }}>
          <h2 className="text-[32px] font-extrabold text-white leading-[1.2] tracking-tight">
            Grow your business.<br />
            <span className="text-gradient-blue">Smarter.</span>
          </h2>
          <p className="text-[13.5px] text-slate-400 leading-relaxed max-w-[300px]">
            The all-in-one CRM for any business — track every lead, automate follow-ups, and close more deals.
          </p>
        </div>

        <div className="space-y-2.5">
          {FEATURES.map(({ icon: Icon, text }, i) => (
            <div
              key={text}
              className="anim-slide-left flex items-center gap-3"
              style={{ animationDelay: `${0.15 + i * 0.08}s` }}
            >
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-white/[0.1] bg-white/[0.05]">
                <Icon className="h-3.5 w-3.5 text-blue-400" />
              </div>
              <span className="text-[13px] text-slate-300">{text}</span>
            </div>
          ))}
        </div>

        {/* Stat pills */}
        <div className="flex flex-wrap gap-2 anim-fade-up" style={{ animationDelay: "0.4s" }}>
          {[["2k+", "Leads Tracked"], ["98%", "Uptime"], ["50+", "Automations"]].map(([val, lbl]) => (
            <div key={lbl} className="flex items-center gap-1.5 rounded-full border border-white/[0.1] bg-white/[0.05] px-3 py-1">
              <span className="text-[12px] font-bold text-blue-300">{val}</span>
              <span className="text-[10px] text-slate-500">{lbl}</span>
            </div>
          ))}
        </div>
      </div>

      <p className="relative text-[11px] text-slate-700">© {new Date().getFullYear()} CRM</p>
    </div>
  );

  const mobileLogo = (
    <div className="mb-8 flex items-center gap-3 lg:hidden">
      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 shadow-md shadow-blue-500/25">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="white">
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
        </svg>
      </div>
      <div>
        <p className="text-[14px] font-bold text-foreground">CRM</p>
        <p className="text-[11px] text-muted-foreground">Lead Management Platform</p>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen">
      {leftPanel}

      {/* Right panel */}
      <div className="flex flex-1 items-center justify-center bg-background p-6">
        <div className="w-full max-w-[380px] anim-fade-up">
          {mobileLogo}

          {/* ── Login view ── */}
          {view === "login" && (
            <>
              <div className="mb-7">
                <h1 className="text-2xl font-bold text-foreground tracking-tight">Welcome back</h1>
                <p className="mt-1 text-[13px] text-muted-foreground">Sign in to your staff account</p>
              </div>

              <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
                <div>
                  <label className="mb-1.5 block text-[13px] font-semibold text-foreground">Workspace ID</label>
                  <Input placeholder="your-company" value={workspace}
                    onChange={(e) => setWorkspace(e.target.value)} autoComplete="organization" />
                </div>

                <div>
                  <label className="mb-1.5 block text-[13px] font-semibold text-foreground">Username</label>
                  <Input placeholder="admin" autoComplete="username" {...register("username")} />
                  {errors.username && <p className="mt-1.5 text-[11px] text-red-500">{errors.username.message}</p>}
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <label className="text-[13px] font-semibold text-foreground">Password</label>
                    <button type="button" onClick={() => setView("forgot")}
                      className="text-[11px] text-blue-600 hover:text-blue-700 font-medium underline-offset-2 hover:underline transition-colors">
                      Forgot password?
                    </button>
                  </div>
                  <div className="relative">
                    <Input type={showPassword ? "text" : "password"} placeholder="••••••••"
                      autoComplete="current-password" className="pr-10" {...register("password")} />
                    <button type="button" onClick={() => setShowPassword(v => !v)}
                      className="absolute inset-y-0 right-0 flex items-center px-3 text-muted-foreground hover:text-foreground transition-colors"
                      tabIndex={-1} aria-label={showPassword ? "Hide password" : "Show password"}>
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  {errors.password && <p className="mt-1.5 text-[11px] text-red-500">{errors.password.message}</p>}
                </div>

                <Button type="submit"
                  className="mt-2 w-full bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white shadow-md shadow-blue-500/20 font-semibold tracking-wide transition-all"
                  disabled={loading}>
                  {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                  Sign In
                </Button>
              </form>

              <p className="mt-6 text-center text-[12px] text-muted-foreground">
                New here?{" "}
                <a href="/signup" className="text-blue-600 hover:text-blue-700 font-medium underline-offset-2 hover:underline transition-colors">
                  Create your workspace
                </a>
              </p>
              <p className="mt-2 text-center text-[12px] text-muted-foreground">
                <a href={WEBSITE_URL} className="underline underline-offset-2 hover:text-foreground transition-colors">Back to website</a>
              </p>
            </>
          )}

          {/* ── Forgot password view ── */}
          {view === "forgot" && (
            <>
              <button onClick={() => setView("login")} className="mb-6 flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors">
                <ArrowLeft className="h-4 w-4" /> Back to sign in
              </button>
              <div className="mb-7">
                <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 border border-blue-100">
                  <KeyRound className="h-5 w-5 text-blue-600" />
                </div>
                <h1 className="text-2xl font-bold text-foreground tracking-tight">Forgot password?</h1>
                <p className="mt-1 text-[13px] text-muted-foreground">
                  Enter your username and we'll send a reset token to your registered email.
                </p>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="mb-1.5 block text-[13px] font-semibold text-foreground">Username</label>
                  <Input placeholder="your_username" value={forgotUsername}
                    onChange={(e) => setForgotUsername(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && handleForgot()} />
                </div>
                <Button onClick={handleForgot} disabled={forgotLoading}
                  className="w-full bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white shadow-md shadow-blue-500/20 font-semibold">
                  {forgotLoading && <Loader2 className="h-4 w-4 animate-spin" />}
                  Send Reset Token
                </Button>
                <button onClick={() => setView("reset")}
                  className="w-full text-center text-[12px] text-blue-600 hover:text-blue-700 font-medium underline-offset-2 hover:underline transition-colors">
                  Already have a token? Enter it here
                </button>
              </div>
            </>
          )}

          {/* ── Reset password view ── */}
          {view === "reset" && (
            <>
              <button onClick={() => setView("forgot")} className="mb-6 flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors">
                <ArrowLeft className="h-4 w-4" /> Back
              </button>
              <div className="mb-7">
                <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 border border-blue-100">
                  <KeyRound className="h-5 w-5 text-blue-600" />
                </div>
                <h1 className="text-2xl font-bold text-foreground tracking-tight">Set new password</h1>
                <p className="mt-1 text-[13px] text-muted-foreground">
                  Paste the token from your email and choose a new password.
                </p>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="mb-1.5 block text-[13px] font-semibold text-foreground">Reset Token</label>
                  <Input placeholder="Paste token from email" value={resetToken}
                    onChange={(e) => setResetToken(e.target.value)} className="font-mono text-sm" />
                </div>
                <div>
                  <label className="mb-1.5 block text-[13px] font-semibold text-foreground">New Password</label>
                  <div className="relative">
                    <Input type={showNewPw ? "text" : "password"} placeholder="Min 8 characters"
                      value={newPassword} onChange={(e) => setNewPassword(e.target.value)}
                      className="pr-10" />
                    <button type="button" onClick={() => setShowNewPw(v => !v)}
                      className="absolute inset-y-0 right-0 flex items-center px-3 text-muted-foreground hover:text-foreground transition-colors"
                      tabIndex={-1}>
                      {showNewPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
                <Button onClick={handleReset} disabled={resetLoading}
                  className="w-full bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white shadow-md shadow-blue-500/20 font-semibold">
                  {resetLoading && <Loader2 className="h-4 w-4 animate-spin" />}
                  Reset Password
                </Button>
                <button onClick={() => setView("login")}
                  className="w-full text-center text-[12px] text-muted-foreground hover:text-foreground underline underline-offset-2 transition-colors">
                  Back to sign in
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

