import { useState, useEffect, useRef } from "react";
import { toast } from "sonner";
import { useLocation } from "wouter";
import { Loader2, Eye, EyeOff, Check, X, Building2 } from "lucide-react";
import { useAuth } from "../lib/auth.js";
import { Button } from "../components/ui/button.js";
import { Input } from "../components/ui/input.js";

const WEBSITE_URL = import.meta.env.DEV ? "http://localhost:3000" : "/";

// Must match server/multitenant/tenant/provisionDb.ts's SLUG_RE (lowercase letters,
// digits, underscores only — no hyphens, since the slug is also used as a Postgres
// database-name suffix).
function slugify(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 32);
}

export function SignupPage() {
  const { signup } = useAuth();
  const [, navigate] = useLocation();
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const [businessName, setBusinessName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [adminName, setAdminName] = useState("");
  const [adminEmail, setAdminEmail] = useState("");
  const [password, setPassword] = useState("");

  const [slugStatus, setSlugStatus] = useState<{ checking: boolean; available: boolean | null; reason?: string }>({
    checking: false, available: null,
  });
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Auto-derive the workspace slug from the business name until the user edits it directly
  useEffect(() => {
    if (!slugTouched) setSlug(slugify(businessName));
  }, [businessName, slugTouched]);

  // Live-check slug availability
  useEffect(() => {
    if (!slug) { setSlugStatus({ checking: false, available: null }); return; }
    if (debounceRef.current) clearTimeout(debounceRef.current);
    setSlugStatus((s) => ({ ...s, checking: true }));
    debounceRef.current = setTimeout(async () => {
      try {
        const res = await fetch(`/api/auth/signup/check-slug?slug=${encodeURIComponent(slug)}`);
        const json = await res.json();
        setSlugStatus({ checking: false, available: !!json.available, reason: json.reason });
      } catch {
        setSlugStatus({ checking: false, available: null });
      }
    }, 400);
    return () => { if (debounceRef.current) clearTimeout(debounceRef.current); };
  }, [slug]);

  const canSubmit =
    businessName.trim() && slug && slugStatus.available === true &&
    adminName.trim() && adminEmail.trim() && password.length >= 8;

  const onSubmit = async () => {
    if (!canSubmit) return;
    setLoading(true);
    try {
      await signup({
        businessName: businessName.trim(),
        tenantSlug: slug,
        adminName: adminName.trim(),
        adminEmail: adminEmail.trim(),
        password,
      });
      toast.success("Workspace created!");
      navigate("/");
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen">
      {/* Left panel */}
      <div className="hidden lg:flex lg:w-[440px] flex-col justify-between relative overflow-hidden shrink-0 p-10 bg-[#070E1B]">
        <div className="anim-orb absolute -top-24 -left-24 h-80 w-80 rounded-full bg-gradient-to-br from-blue-600/30 to-indigo-600/20 blur-3xl pointer-events-none" />
        <div className="anim-orb absolute -bottom-32 -right-32 h-96 w-96 rounded-full bg-gradient-to-tl from-violet-600/25 to-indigo-600/15 blur-3xl pointer-events-none" style={{ animationDelay: "2.2s" }} />
        <div className="absolute inset-0 bg-dot-grid opacity-[0.35] pointer-events-none" />

        <div className="relative flex items-center gap-3 anim-fade-up">
          <div className="relative flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 shadow-lg shadow-blue-600/30">
            <Building2 className="h-5 w-5 text-white" />
          </div>
          <div>
            <p className="text-[15px] font-bold text-white tracking-tight">CRM</p>
            <p className="text-[11px] text-slate-500 tracking-wide">For any business</p>
          </div>
        </div>

        <div className="relative space-y-3 anim-fade-up" style={{ animationDelay: "0.1s" }}>
          <h2 className="text-[32px] font-extrabold text-white leading-[1.2] tracking-tight">
            Your own CRM,<br /><span className="text-gradient-blue">in under a minute.</span>
          </h2>
          <p className="text-[13.5px] text-slate-400 leading-relaxed max-w-[300px]">
            Leads, pipeline, automation, and integrations — configured for your business, not just training institutes.
          </p>
        </div>

        <p className="relative text-[11px] text-slate-700">© {new Date().getFullYear()} CRM</p>
      </div>

      {/* Right panel */}
      <div className="flex flex-1 items-center justify-center bg-background p-6">
        <div className="w-full max-w-[400px] anim-fade-up">
          <div className="mb-7">
            <h1 className="text-2xl font-bold text-foreground tracking-tight">Create your workspace</h1>
            <p className="mt-1 text-[13px] text-muted-foreground">No credit card required — you're the admin.</p>
          </div>

          <div className="space-y-4">
            <div>
              <label className="mb-1.5 block text-[13px] font-semibold text-foreground">Business name</label>
              <Input placeholder="Acme Real Estate" value={businessName} onChange={(e) => setBusinessName(e.target.value)} />
            </div>

            <div>
              <label className="mb-1.5 block text-[13px] font-semibold text-foreground">Workspace ID</label>
              <div className="relative">
                <Input
                  placeholder="acme"
                  value={slug}
                  onChange={(e) => { setSlug(slugify(e.target.value)); setSlugTouched(true); }}
                  className="pr-8 font-mono text-sm"
                />
                <span className="absolute inset-y-0 right-2.5 flex items-center">
                  {slugStatus.checking && <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />}
                  {!slugStatus.checking && slugStatus.available === true && <Check className="h-4 w-4 text-green-600" />}
                  {!slugStatus.checking && slugStatus.available === false && <X className="h-4 w-4 text-red-500" />}
                </span>
              </div>
              {slugStatus.available === false && (
                <p className="mt-1 text-[11px] text-red-500">{slugStatus.reason ?? "Not available"}</p>
              )}
              <p className="mt-1 text-[11px] text-muted-foreground">You'll use this to sign in later.</p>
            </div>

            <div>
              <label className="mb-1.5 block text-[13px] font-semibold text-foreground">Your name</label>
              <Input placeholder="Jane Doe" value={adminName} onChange={(e) => setAdminName(e.target.value)} />
            </div>

            <div>
              <label className="mb-1.5 block text-[13px] font-semibold text-foreground">Your email</label>
              <Input type="email" placeholder="jane@acme.com" value={adminEmail} onChange={(e) => setAdminEmail(e.target.value)} />
            </div>

            <div>
              <label className="mb-1.5 block text-[13px] font-semibold text-foreground">Password</label>
              <div className="relative">
                <Input type={showPassword ? "text" : "password"} placeholder="Min 8 characters"
                  value={password} onChange={(e) => setPassword(e.target.value)}
                  className="pr-10" onKeyDown={(e) => e.key === "Enter" && onSubmit()} />
                <button type="button" onClick={() => setShowPassword((v) => !v)}
                  className="absolute inset-y-0 right-0 flex items-center px-3 text-muted-foreground hover:text-foreground transition-colors"
                  tabIndex={-1}>
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <Button onClick={onSubmit}
              className="mt-2 w-full bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white shadow-md shadow-blue-500/20 font-semibold tracking-wide transition-all"
              disabled={!canSubmit || loading}>
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              Create Workspace
            </Button>
          </div>

          <p className="mt-6 text-center text-[12px] text-muted-foreground">
            Already have a workspace?{" "}
            <a href="/login" className="text-blue-600 hover:text-blue-700 font-medium underline-offset-2 hover:underline transition-colors">
              Sign in
            </a>
          </p>
          <p className="mt-2 text-center text-[12px] text-muted-foreground">
            <a href={WEBSITE_URL} className="underline underline-offset-2 hover:text-foreground transition-colors">Back to website</a>
          </p>
        </div>
      </div>
    </div>
  );
}
