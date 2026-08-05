import { useState, useEffect } from "react";
import { User, Mail, Phone, KeyRound, Loader2, ShieldCheck } from "lucide-react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { AppShell } from "../components/layout/AppShell.js";
import { Button } from "../components/ui/button.js";
import { Input } from "../components/ui/input.js";
import { Label } from "../components/ui/label.js";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card.js";
import { Badge } from "../components/ui/badge.js";
import { apiRequest } from "../lib/queryClient.js";
import { useAuth } from "../lib/auth.js";

// ─── Types ───────────────────────────────────────────────────────────────────

interface MeData {
  id: string;
  username: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  role: string;
}

// ─── Profile Page ─────────────────────────────────────────────────────────────

export function ProfilePage() {
  const { user: authUser } = useAuth();

  const { data, isLoading } = useQuery<{ ok: true; data: MeData }>({
    queryKey: ["me"],
    queryFn:  () => apiRequest("GET", "/api/auth/me"),
    staleTime: 60_000,
  });

  const me = data?.data;

  if (isLoading) {
    return (
      <AppShell title="My Profile">
        <div className="flex items-center justify-center py-24">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell title="My Profile">
      <div className="max-w-xl space-y-5">
        {/* Avatar + role banner */}
        <div className="flex items-center gap-4 rounded-xl border bg-muted/30 p-5">
          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-primary/10 text-xl font-bold text-primary">
            {me?.full_name?.charAt(0)?.toUpperCase() ?? "?"}
          </div>
          <div>
            <p className="text-base font-semibold">{me?.full_name ?? "—"}</p>
            <p className="text-sm text-muted-foreground">@{me?.username}</p>
            <div className="mt-1.5 flex items-center gap-1.5">
              <Badge className="capitalize bg-primary/10 text-primary border-0 text-xs">
                <ShieldCheck className="mr-1 h-3 w-3" />
                {me?.role}
              </Badge>
            </div>
          </div>
        </div>

        {/* Edit profile */}
        {me && <EditProfileCard me={me} />}

        {/* Change password */}
        <ChangePasswordCard />
      </div>
    </AppShell>
  );
}

// ─── Edit Profile Card ────────────────────────────────────────────────────────

function EditProfileCard({ me }: { me: MeData }) {
  const [form, setForm] = useState({
    fullName: me.full_name ?? "",
    email:    me.email    ?? "",
    phone:    me.phone    ?? "",
  });
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    setDirty(
      form.fullName !== (me.full_name ?? "") ||
      form.email    !== (me.email    ?? "") ||
      form.phone    !== (me.phone    ?? "")
    );
  }, [form, me]);

  const save = useMutation({
    mutationFn: () => apiRequest("PATCH", "/api/auth/profile", {
      fullName: form.fullName || undefined,
      email:    form.email    || undefined,
      phone:    form.phone    || undefined,
    }),
    onSuccess: () => toast.success("Profile updated"),
    onError:   () => toast.error("Failed to update profile"),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm flex items-center gap-2">
          <User className="h-4 w-4 text-muted-foreground" />
          Personal Information
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div>
          <Label htmlFor="prof-name">Full Name</Label>
          <Input
            id="prof-name"
            className="mt-1"
            value={form.fullName}
            onChange={(e) => setForm((f) => ({ ...f, fullName: e.target.value }))}
          />
        </div>

        <div>
          <Label htmlFor="prof-email">
            <Mail className="mr-1.5 inline h-3.5 w-3.5 text-muted-foreground" />
            Email
          </Label>
          <Input
            id="prof-email"
            type="email"
            className="mt-1"
            placeholder="you@example.com"
            value={form.email}
            onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
          />
        </div>

        <div>
          <Label htmlFor="prof-phone">
            <Phone className="mr-1.5 inline h-3.5 w-3.5 text-muted-foreground" />
            Phone
          </Label>
          <Input
            id="prof-phone"
            type="tel"
            className="mt-1"
            placeholder="+91 9876543210"
            value={form.phone}
            onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
          />
        </div>

        <div className="flex justify-end">
          <Button
            size="sm"
            disabled={!dirty || save.isPending}
            onClick={() => save.mutate()}
          >
            {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Save Changes
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

// ─── Change Password Card ─────────────────────────────────────────────────────

function ChangePasswordCard() {
  const [form, setForm] = useState({ current: "", next: "", confirm: "" });
  const [showPw, setShowPw] = useState(false);

  const change = useMutation({
    mutationFn: () => {
      if (form.next !== form.confirm) throw new Error("Passwords do not match");
      return apiRequest("PATCH", "/api/auth/profile", {
        currentPassword: form.current,
        newPassword:     form.next,
      });
    },
    onSuccess: () => {
      toast.success("Password changed successfully");
      setForm({ current: "", next: "", confirm: "" });
    },
    onError: (err: any) => {
      const msg = err?.message ?? "Failed to change password";
      toast.error(msg);
    },
  });

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.current || !form.next || !form.confirm) {
      toast.error("All fields required");
      return;
    }
    if (form.next !== form.confirm) {
      toast.error("Passwords do not match");
      return;
    }
    if (form.next.length < 8) {
      toast.error("Password must be at least 8 characters");
      return;
    }
    change.mutate();
  }

  const type = showPw ? "text" : "password";

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm flex items-center gap-2">
          <KeyRound className="h-4 w-4 text-muted-foreground" />
          Change Password
        </CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <Label htmlFor="pw-current">Current Password</Label>
            <Input
              id="pw-current"
              type={type}
              className="mt-1"
              value={form.current}
              onChange={(e) => setForm((f) => ({ ...f, current: e.target.value }))}
              autoComplete="current-password"
            />
          </div>

          <div>
            <Label htmlFor="pw-new">New Password</Label>
            <Input
              id="pw-new"
              type={type}
              className="mt-1"
              value={form.next}
              onChange={(e) => setForm((f) => ({ ...f, next: e.target.value }))}
              autoComplete="new-password"
              placeholder="Min. 8 characters"
            />
          </div>

          <div>
            <Label htmlFor="pw-confirm">Confirm New Password</Label>
            <Input
              id="pw-confirm"
              type={type}
              className="mt-1"
              value={form.confirm}
              onChange={(e) => setForm((f) => ({ ...f, confirm: e.target.value }))}
              autoComplete="new-password"
            />
          </div>

          <div className="flex items-center justify-between">
            <label className="flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showPw}
                onChange={(e) => setShowPw(e.target.checked)}
                className="h-3.5 w-3.5"
              />
              Show passwords
            </label>

            <Button type="submit" size="sm" disabled={change.isPending}>
              {change.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Update Password
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
