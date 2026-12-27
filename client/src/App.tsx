import { QueryClientProvider } from "@tanstack/react-query";
import { Route, Switch, useLocation, useRoute } from "wouter";
import { Toaster } from "sonner";
import { AuthProvider, useAuth } from "./lib/auth.js";
import { queryClient } from "./lib/queryClient.js";

import { LoginPage }      from "./pages/Login.js";
import { DashboardPage }  from "./pages/Dashboard.js";
import { LeadsPage }      from "./pages/Leads.js";
import { LeadDetailPage } from "./pages/LeadDetail.js";
import { FollowUpsPage }  from "./pages/FollowUps.js";
import { TasksPage }     from "./pages/Tasks.js";
import { DemosPage }         from "./pages/Demos.js";
import { CampaignsPage }  from "./pages/Campaigns.js";
import { AutomationPage } from "./pages/Automation.js";
import { ReportsPage }    from "./pages/Reports.js";
import { SettingsPage }   from "./pages/Settings.js";
import { ReEngagementPage } from "./pages/ReEngagement.js";
import { PipelinePage }     from "./pages/Pipeline.js";
import { DevWhatsAppPage }    from "./pages/DevWhatsApp.js";
import { DevE2EPage }         from "./pages/DevE2E.js";
import { DevMetaConsolePage } from "./pages/DevMetaConsole.js";
import { PaymentsPage }       from "./pages/Payments.js";
import { CompaniesPage }      from "./pages/Companies.js";
import { DealsPage }          from "./pages/Deals.js";
import { LeaderboardPage }    from "./pages/Leaderboard.js";
import { QuotationsPage }     from "./pages/Quotations.js";
import { TemplatesPage }     from "./pages/Templates.js";
import { BroadcastsPage }   from "./pages/Broadcasts.js";
import { WebEnquiriesPage }  from "./pages/WebEnquiries.js";
import { FunnelPage }        from "./pages/Funnel.js";
import { ActivityLogPage }    from "./pages/ActivityLog.js";
import { WhatsAppInboxPage }  from "./pages/WhatsAppInbox.js";
import { WhatsAppMessagesPage } from "./pages/WhatsAppMessages.js";
import { CalendarPage }       from "./pages/Calendar.js";
import { ProfilePage }        from "./pages/Profile.js";
import { ReferralsPage }     from "./pages/Referrals.js";
import { WebhooksPage }      from "./pages/Webhooks.js";
import { OutreachPage }      from "./pages/Outreach.js";
import { TicketsPage }       from "./pages/Tickets.js";
import { PublicTicketNewPage }  from "./pages/PublicTicketNew.js";
import { PublicTicketViewPage } from "./pages/PublicTicketView.js";

const IS_DEV = import.meta.env.DEV;
const ENABLE_DEV_TOOLS = import.meta.env.VITE_ENABLE_DEV_TOOLS === "true";

/* Marketing website URL — in dev both apps are accessible via Express (port 3000);
   in production it's the same domain root ("/"). */
const MARKETING_URL = IS_DEV ? "http://localhost:3000" : "/";

function AppRoutes() {
  const { user, isLoading } = useAuth();
  const [location] = useLocation();

  /* ── Public customer ticket portal: no CRM login involved, works regardless of
        whether this browser also has a staff session — check before any auth logic. */
  const [onNewTicket] = useRoute("/support/:tenantId/new");
  const [onViewTicket] = useRoute("/support/:tenantId/:ticketNo");
  if (onNewTicket) return <PublicTicketNewPage />;
  if (onViewTicket) return <PublicTicketViewPage />;

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 rounded-full border-2 border-green-600 border-t-transparent animate-spin" />
          <p className="text-sm text-muted-foreground">Verifying session…</p>
        </div>
      </div>
    );
  }

  /* ── Unauthenticated: only /login is the CRM; everything else
        goes back to the marketing website. ─────────────────────── */
  if (!user) {
    return (
      <Switch>
        <Route path="/login" component={LoginPage} />
        <Route>{() => {
          window.location.replace("/login");
          return (
            <div className="flex min-h-screen items-center justify-center bg-[#05091A]">
              <div className="text-white/40 text-sm">Redirecting…</div>
            </div>
          );
        }}</Route>
      </Switch>
    );
  }

  // Sales accounts work leads and customer conversations only.
  const salesAllowed = [
    "/leads", "/enquiries", "/followups", "/tasks", "/tickets", "/demos",
    "/calendar", "/templates", "/wa-inbox", "/whatsapp-messages", "/profile",
  ].some((path) => location === path || (path === "/leads" && location.startsWith("/leads/")));
  if (user.role === "counsellor" && !salesAllowed) {
    window.location.replace("/leads");
    return null;
  }

  return (
    <Switch>
      <Route path="/"             component={DashboardPage} />
      <Route path="/leads"        component={LeadsPage} />
      <Route path="/enquiries"    component={WebEnquiriesPage} />
      <Route path="/leads/:id"    component={LeadDetailPage} />
      <Route path="/followups"    component={FollowUpsPage} />
      <Route path="/tasks"        component={TasksPage} />
      <Route path="/demos"         component={DemosPage} />
      <Route path="/campaigns"    component={CampaignsPage} />
      <Route path="/automation"   component={AutomationPage} />
      <Route path="/reports"      component={ReportsPage} />
      <Route path="/reengagement" component={ReEngagementPage} />
      <Route path="/pipeline"     component={PipelinePage} />
      <Route path="/funnel"       component={FunnelPage} />
      <Route path="/settings"     component={SettingsPage} />
      <Route path="/payments"     component={PaymentsPage} />
      <Route path="/companies"    component={CompaniesPage} />
      <Route path="/deals"        component={DealsPage} />
      <Route path="/leaderboard"  component={LeaderboardPage} />
      <Route path="/quotations"   component={QuotationsPage} />
      <Route path="/templates"    component={TemplatesPage} />
      <Route path="/broadcasts"   component={BroadcastsPage} />
      <Route path="/activity-log"  component={ActivityLogPage} />
      <Route path="/wa-inbox"       component={WhatsAppInboxPage} />
      <Route path="/whatsapp-messages" component={WhatsAppMessagesPage} />
      <Route path="/calendar"       component={CalendarPage} />
      <Route path="/profile"        component={ProfilePage} />
      <Route path="/referrals"      component={ReferralsPage} />
      <Route path="/webhooks"       component={WebhooksPage} />
      <Route path="/outreach"       component={OutreachPage} />
      <Route path="/tickets"        component={TicketsPage} />
      {IS_DEV && ENABLE_DEV_TOOLS && (
        <Route path="/dev/whatsapp"     component={DevWhatsAppPage} />
      )}
      {IS_DEV && ENABLE_DEV_TOOLS && (
        <Route path="/dev/meta-console" component={DevMetaConsolePage} />
      )}
      {IS_DEV && ENABLE_DEV_TOOLS && (
        <Route path="/dev/e2e" component={DevE2EPage} />
      )}
      {/* /login when already authenticated → dashboard */}
      <Route path="/login">{() => { window.location.replace("/"); return null; }}</Route>
      <Route>
        <div className="flex min-h-screen items-center justify-center text-gray-500">
          Page not found
        </div>
      </Route>
    </Switch>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <AppRoutes />
        <Toaster richColors position="top-right" closeButton />
      </AuthProvider>
    </QueryClientProvider>
  );
}
