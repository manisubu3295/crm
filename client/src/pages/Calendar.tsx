import { useState, useMemo } from "react";
import { Link } from "wouter";
import {
  ChevronLeft, ChevronRight, CalendarDays,
  ListTodo, Video, CalendarClock, X,
} from "lucide-react";
import {
  startOfMonth, endOfMonth, eachDayOfInterval,
  startOfWeek, endOfWeek, isSameMonth, isSameDay,
  isToday, format, addMonths, subMonths, parseISO,
} from "date-fns";
import { useQuery } from "@tanstack/react-query";
import { AppShell } from "../components/layout/AppShell.js";
import { Button } from "../components/ui/button.js";
import { Badge } from "../components/ui/badge.js";
import { cn } from "../lib/utils.js";
import { apiRequest } from "../lib/queryClient.js";

// ─── Types ───────────────────────────────────────────────────────────────────

interface CalEvent {
  id: string;
  type: "task" | "demo";
  title: string;
  time: string;        // ISO datetime string
  lead?: string;
  status?: string;
  priority?: string;
  mode?: string;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

const PRIORITY_DOT: Record<string, string> = {
  urgent: "bg-red-500",
  high:   "bg-orange-400",
  medium: "bg-blue-400",
  low:    "bg-gray-400",
};

function eventColor(e: CalEvent) {
  if (e.type === "demo") return "bg-violet-100 text-violet-700 border-violet-200";
  const p = e.priority ?? "medium";
  if (p === "urgent") return "bg-red-50 text-red-700 border-red-200";
  if (p === "high")   return "bg-orange-50 text-orange-700 border-orange-200";
  return "bg-amber-50 text-amber-700 border-amber-200";
}

// ─── Calendar Page ────────────────────────────────────────────────────────────

export function CalendarPage() {
  const [current, setCurrent] = useState(new Date());
  const [selected, setSelected] = useState<Date | null>(new Date());
  const [typeFilter, setTypeFilter] = useState<"all" | "task" | "demo">("all");

  // ── Fetch tasks + demos ──────────────────────────────────────────────────
  const { data: tasksData } = useQuery<{ data: any[] }>({
    queryKey: ["tasks-cal"],
    queryFn:  () => apiRequest("GET", "/api/tasks"),
    staleTime: 60_000,
  });

  const { data: demosData } = useQuery<{ data: any[] }>({
    queryKey: ["demos-cal"],
    queryFn:  () => apiRequest("GET", "/api/demos"),
    staleTime: 60_000,
  });

  // ── Build event list ─────────────────────────────────────────────────────
  const events: CalEvent[] = useMemo(() => {
    const out: CalEvent[] = [];

    for (const t of tasksData?.data ?? []) {
      if (!t.due_at) continue;
      out.push({
        id:       t.id,
        type:     "task",
        title:    t.title,
        time:     t.due_at,
        lead:     t.lead_name,
        status:   t.status,
        priority: t.priority,
      });
    }

    for (const d of demosData?.data ?? []) {
      if (!d.scheduled_at) continue;
      out.push({
        id:     d.id,
        type:   "demo",
        title:  d.lead_name ?? "Demo",
        time:   d.scheduled_at,
        lead:   d.lead_name,
        status: d.status,
        mode:   d.mode,
      });
    }

    return out;
  }, [tasksData, demosData]);

  // ── Calendar grid ────────────────────────────────────────────────────────
  const monthStart = startOfMonth(current);
  const monthEnd   = endOfMonth(current);
  const gridStart  = startOfWeek(monthStart, { weekStartsOn: 1 });
  const gridEnd    = endOfWeek(monthEnd,     { weekStartsOn: 1 });
  const days       = eachDayOfInterval({ start: gridStart, end: gridEnd });

  function eventsForDay(day: Date) {
    return events.filter((e) => {
      const match = isSameDay(parseISO(e.time), day);
      if (!match) return false;
      if (typeFilter !== "all") return e.type === typeFilter;
      return true;
    });
  }

  // ── Selected day events ──────────────────────────────────────────────────
  const selectedEvents = selected
    ? events
        .filter((e) => {
          if (!isSameDay(parseISO(e.time), selected)) return false;
          if (typeFilter !== "all") return e.type === typeFilter;
          return true;
        })
        .sort((a, b) => a.time.localeCompare(b.time))
    : [];

  return (
    <AppShell title="Calendar">
      <div className="flex flex-col gap-4 lg:flex-row">

        {/* ── Calendar grid ────────────────────────────────────────────── */}
        <div className="flex-1 min-w-0">
          {/* Header */}
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Button variant="outline" size="icon" className="h-8 w-8" onClick={() => setCurrent((d) => subMonths(d, 1))}>
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <h2 className="text-lg font-bold">
                {format(current, "MMMM yyyy")}
              </h2>
              <Button variant="outline" size="icon" className="h-8 w-8" onClick={() => setCurrent((d) => addMonths(d, 1))}>
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>

            <div className="flex items-center gap-1.5">
              <Button
                size="sm" variant="ghost"
                className="h-7 text-xs"
                onClick={() => { setCurrent(new Date()); setSelected(new Date()); }}
              >
                Today
              </Button>

              {/* Type filter */}
              <div className="flex gap-1 rounded-lg border bg-muted/40 p-0.5">
                {(["all", "task", "demo"] as const).map((f) => (
                  <button
                    key={f}
                    onClick={() => setTypeFilter(f)}
                    className={cn(
                      "rounded-md px-2.5 py-1 text-xs font-medium capitalize transition-colors",
                      typeFilter === f
                        ? "bg-background shadow-sm text-foreground"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {f === "all" ? "All" : f === "task" ? "Tasks" : "Demos"}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Day-of-week header */}
          <div className="mb-1 grid grid-cols-7 text-center">
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
              <div key={d} className="py-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                {d}
              </div>
            ))}
          </div>

          {/* Day cells */}
          <div className="grid grid-cols-7 gap-px rounded-xl overflow-hidden border bg-border">
            {days.map((day) => {
              const dayEvents = eventsForDay(day);
              const isCurrentMonth = isSameMonth(day, current);
              const isSelected = selected && isSameDay(day, selected);
              const todayDay = isToday(day);

              return (
                <button
                  key={day.toISOString()}
                  onClick={() => setSelected(day)}
                  className={cn(
                    "group min-h-[80px] bg-background p-1.5 text-left transition-colors hover:bg-muted/40",
                    !isCurrentMonth && "opacity-40",
                    isSelected && "ring-2 ring-inset ring-primary/50 bg-primary/5"
                  )}
                >
                  <span
                    className={cn(
                      "flex h-6 w-6 items-center justify-center rounded-full text-[12px] font-medium",
                      todayDay && "bg-primary text-primary-foreground font-bold",
                      !todayDay && "text-foreground"
                    )}
                  >
                    {format(day, "d")}
                  </span>

                  {/* Event dots */}
                  <div className="mt-1 space-y-0.5">
                    {dayEvents.slice(0, 3).map((e) => (
                      <div
                        key={e.id}
                        className={cn(
                          "truncate rounded px-1 py-0.5 text-[10px] font-medium border",
                          eventColor(e)
                        )}
                      >
                        {e.type === "task" ? (
                          <span className="flex items-center gap-0.5">
                            <ListTodo className="h-2.5 w-2.5 shrink-0" />
                            <span className="truncate">{e.title}</span>
                          </span>
                        ) : (
                          <span className="flex items-center gap-0.5">
                            <Video className="h-2.5 w-2.5 shrink-0" />
                            <span className="truncate">{e.title}</span>
                          </span>
                        )}
                      </div>
                    ))}
                    {dayEvents.length > 3 && (
                      <p className="text-[10px] text-muted-foreground pl-1">+{dayEvents.length - 3} more</p>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Legend */}
          <div className="mt-3 flex items-center gap-4 text-xs text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <ListTodo className="h-3.5 w-3.5 text-amber-500" /> Tasks
            </span>
            <span className="flex items-center gap-1.5">
              <Video className="h-3.5 w-3.5 text-violet-500" /> Demos
            </span>
          </div>
        </div>

        {/* ── Day detail panel ─────────────────────────────────────────── */}
        <div className="w-full lg:w-80 shrink-0">
          <div className="rounded-xl border bg-background">
            <div className="flex items-center justify-between border-b px-4 py-3">
              <div className="flex items-center gap-2">
                <CalendarDays className="h-4 w-4 text-primary" />
                <span className="font-semibold text-sm">
                  {selected ? format(selected, "EEEE, d MMM") : "Select a day"}
                </span>
                {selected && isToday(selected) && (
                  <Badge className="bg-primary/10 text-primary border-0 text-xs">Today</Badge>
                )}
              </div>
              {selected && (
                <button
                  className="text-muted-foreground hover:text-foreground"
                  onClick={() => setSelected(null)}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="p-3 space-y-2 max-h-[520px] overflow-y-auto">
              {!selected && (
                <p className="py-8 text-center text-sm text-muted-foreground">
                  Click a day to see events
                </p>
              )}
              {selected && selectedEvents.length === 0 && (
                <p className="py-8 text-center text-sm text-muted-foreground">
                  No events on this day
                </p>
              )}
              {selectedEvents.map((e) => (
                <EventCard key={e.id} event={e} />
              ))}
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}

// ─── Event Card ───────────────────────────────────────────────────────────────

function EventCard({ event }: { event: CalEvent }) {
  const isTask = event.type === "task";
  const time = format(parseISO(event.time), "h:mm a");

  return (
    <div className={cn("rounded-lg border p-3 text-sm", eventColor(event))}>
      <div className="flex items-start gap-2">
        <div className="mt-0.5 shrink-0">
          {isTask
            ? <ListTodo className="h-4 w-4" />
            : <CalendarClock className="h-4 w-4" />
          }
        </div>
        <div className="flex-1 min-w-0">
          <p className="font-medium truncate">{event.title}</p>
          {event.lead && (
            <p className="text-[11px] mt-0.5 truncate opacity-80">{event.lead}</p>
          )}
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] opacity-70">{time}</span>
            {isTask && event.priority && (
              <span className={cn("flex items-center gap-1 text-[10px] font-semibold")}>
                <span className={cn("h-1.5 w-1.5 rounded-full", PRIORITY_DOT[event.priority])} />
                {event.priority}
              </span>
            )}
            {!isTask && event.mode && (
              <span className="text-[10px] font-medium opacity-70 capitalize">{event.mode}</span>
            )}
            {event.status && (
              <span className="text-[10px] opacity-70 capitalize">{event.status.replace("_", " ")}</span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
