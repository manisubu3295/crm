import { Link, useLocation } from "wouter";
import {
  LayoutDashboard, Users, CheckSquare, Megaphone,
  BarChart2, Settings, Zap, MessageSquare, RefreshCw,
  ChevronRight, ChevronLeft, Menu,
  GraduationCap, TrendingUp, CreditCard, Building2, BookOpen,
  ClipboardCheck, FileText, Trophy, BookMarked, Briefcase, Star, LayoutTemplate, Radio, Globe, Filter, Activity,
  ListTodo, Send, CalendarClock, Award, CalendarDays, UserCircle, Share2, Webhook, LifeBuoy, Handshake,
} from "lucide-react";
import { cn } from "../../lib/utils.js";
import { NotificationBell } from "../notifications/NotificationBell.js";
import { useEnabledModules } from "../../hooks/useEnabledModules.js";
import { useBranding } from "../../hooks/useBranding.js";

const NAV_SECTIONS = [
  {
    title: "MAIN",
    items: [
      { href: "/",             icon: LayoutDashboard, label: "Dashboard" },
      { href: "/leads",        icon: Users,           label: "Leads" },
      { href: "/enquiries",    icon: Globe,           label: "Web Enquiries" },
      { href: "/students",     icon: GraduationCap,   label: "Students", module: "education" },
      { href: "/followups",    icon: CheckSquare,     label: "Follow-Ups" },
      { href: "/tasks",        icon: ListTodo,        label: "Tasks" },
      { href: "/tickets",      icon: LifeBuoy,        label: "Tickets" },
      { href: "/demos",        icon: CalendarClock,   label: "Demo Sessions", module: "education" },
      { href: "/calendar",     icon: CalendarDays,    label: "Calendar" },
    ],
  },
  {
    title: "ENGAGEMENT",
    items: [
      { href: "/pipeline",    icon: TrendingUp,     label: "Pipeline" },
      { href: "/outreach",    icon: Send,           label: "Outreach" },
      { href: "/campaigns",   icon: Megaphone,      label: "Campaigns" },
      { href: "/automation",  icon: Zap,            label: "Automation" },
      { href: "/reengagement",icon: RefreshCw,      label: "Re-engagement" },
      { href: "/templates",   icon: LayoutTemplate, label: "WA Templates" },
      { href: "/wa-inbox",     icon: MessageSquare,  label: "WA Inbox" },
      { href: "/broadcasts",  icon: Radio,          label: "Broadcasts" },
      { href: "/referrals",   icon: Share2,         label: "Referrals" },
    ],
  },
  {
    title: "INSIGHTS",
    items: [
      { href: "/funnel",        icon: Filter,    label: "Funnel" },
      { href: "/reports",       icon: BarChart2, label: "Reports" },
      { href: "/activity-log",  icon: Activity,  label: "Activity Log" },
      { href: "/leaderboard",   icon: Trophy,    label: "Leaderboard" },
      { href: "/webhooks",      icon: Webhook,   label: "Webhooks & API" },
      { href: "/settings",      icon: Settings,  label: "Settings" },
      { href: "/profile",       icon: UserCircle, label: "My Profile" },
    ],
  },
  {
    title: "REVENUE",
    items: [
      { href: "/payments",   icon: CreditCard,  label: "Payments" },
      { href: "/companies",  icon: Building2,   label: "Companies" },
      { href: "/deals",      icon: Handshake,   label: "Deals" },
      { href: "/quotations", icon: FileText,    label: "Quotations" },
    ],
  },
  {
    title: "TRAINING",
    module: "education",
    items: [
      { href: "/courses",    icon: BookMarked,     label: "Courses" },
      { href: "/batches",    icon: BookOpen,       label: "Batches" },
      { href: "/attendance",   icon: ClipboardCheck, label: "Attendance" },
      { href: "/certificates", icon: Award,          label: "Certificates" },
      { href: "/placements",   icon: Briefcase,      label: "Placements" },
      { href: "/nps",          icon: Star,           label: "NPS & Feedback" },
    ],
  },
];

interface SidebarProps {
  collapsed: boolean;
  onToggle: () => void;
  onNavigate?: () => void;
}

export function Sidebar({ collapsed, onToggle, onNavigate }: SidebarProps) {
  const [location] = useLocation();
  const enabledModules = useEnabledModules();
  const brand = useBranding();

  const visibleSections = NAV_SECTIONS
    .filter((section) => !section.module || enabledModules.includes(section.module))
    .map((section) => ({
      ...section,
      items: section.items.filter((item: any) => !item.module || enabledModules.includes(item.module)),
    }))
    .filter((section) => section.items.length > 0);

  return (
    <aside className={cn(
      "fixed inset-y-0 left-0 z-40 flex h-screen flex-col",
      "bg-[#0B1121] text-slate-300",
      "border-r border-white/[0.06] transition-all duration-300 ease-in-out shrink-0",
      collapsed ? "w-[68px]" : "w-[256px]"
    )}>

      {/* ── Brand ─────────────────────────────── */}
      <div className={cn(
        "relative flex h-[60px] shrink-0 items-center border-b border-white/[0.06]",
        collapsed ? "justify-center px-0" : "gap-3 px-5"
      )}>
        {/* Logo mark */}
        <div className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-blue-500 to-indigo-600 shadow-lg shadow-blue-500/30">
          <MessageSquare className="h-4 w-4 text-white" />
          {/* Glow ring */}
          <span className="absolute inset-0 rounded-lg bg-gradient-to-br from-blue-400/20 to-indigo-400/0" />
        </div>

        {!collapsed && (
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-bold tracking-tight text-white leading-none truncate">{brand}</p>
            <p className="mt-0.5 text-[10px] font-medium text-slate-500 tracking-wide">Lead Management</p>
          </div>
        )}

        {/* Collapse toggle */}
        <button
          onClick={onToggle}
          className={cn(
            "flex h-5 w-5 items-center justify-center rounded-full bg-white/[0.06] text-slate-500 transition-all hover:bg-white/[0.12] hover:text-slate-300",
            collapsed ? "absolute -right-2.5 top-1/2 -translate-y-1/2 h-5 w-5 rounded-full border border-white/[0.1] bg-[#0B1121] shadow-sm" : ""
          )}
          aria-label={collapsed ? "Expand" : "Collapse"}
        >
          {collapsed
            ? <ChevronRight className="h-3 w-3" />
            : <ChevronLeft  className="h-3 w-3" />}
        </button>
      </div>

      {/* ── Nav ───────────────────────────────── */}
      <div className="sidebar-scroll flex-1 overflow-y-auto py-3">
        {visibleSections.map((section, si) => (
          <div key={section.title} className={cn("mb-0.5", si > 0 && "mt-4")}>
            {!collapsed && (
              <p className="mb-1 px-5 text-[9px] font-bold tracking-[0.2em] text-slate-600 uppercase select-none">
                {section.title}
              </p>
            )}
            {collapsed && si > 0 && (
              <div className="mx-auto mb-3 h-px w-8 bg-white/[0.06]" />
            )}
            <div className="space-y-0.5 px-2.5">
              {section.items.map(({ href, icon: Icon, label }) => {
                const active = href === "/" ? location === "/" : location.startsWith(href);
                return (
                  <Link key={href} href={href}>
                    <div
                      onClick={onNavigate}
                      title={collapsed ? label : undefined}
                      className={cn(
                        "group relative flex items-center rounded-lg py-2.5 text-[13px] font-medium transition-all duration-150 cursor-pointer select-none hover-shimmer overflow-hidden",
                        collapsed ? "justify-center px-0" : "gap-2.5 px-3",
                        active
                          ? "bg-gradient-to-r from-blue-500/[0.18] to-indigo-500/[0.08] text-white nav-active-glow"
                          : "text-slate-400 hover:bg-white/[0.04] hover:text-slate-200"
                      )}
                    >
                      {/* Active left accent */}
                      {active && (
                        <span className="absolute left-0 top-1/2 h-4 w-[3px] -translate-y-1/2 rounded-r-full bg-blue-400 shadow-[0_0_8px_rgba(96,165,250,0.6)]" />
                      )}

                      <Icon className={cn(
                        "shrink-0 transition-all duration-150",
                        collapsed ? "h-[18px] w-[18px]" : "h-[16px] w-[16px]",
                        active
                          ? "text-blue-400 drop-shadow-[0_0_6px_rgba(96,165,250,0.5)]"
                          : "text-slate-500 group-hover:text-slate-300"
                      )} />

                      {!collapsed && (
                        <>
                          <span className="flex-1 truncate">{label}</span>
                          {active && (
                            <ChevronRight className="h-3 w-3 text-blue-400/60 shrink-0" />
                          )}
                        </>
                      )}
                    </div>
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </div>

    </aside>
  );
}

/* Mobile hamburger button */
export function MobileMenuButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="fixed left-3 top-3.5 z-50 flex h-8 w-8 items-center justify-center rounded-lg bg-[#0B1121] border border-white/[0.1] shadow-lg text-slate-400 hover:text-slate-200 transition-colors lg:hidden"
      aria-label="Open menu"
    >
      <Menu className="h-4 w-4" />
    </button>
  );
}


