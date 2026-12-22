import { getSchedules, getSettings, saveSchedules } from "./store";
import { CallOverride, CallSchedule, Env, RuntimeEnv } from "./types";

interface LocalTimeParts {
  date: string; // YYYY-MM-DD
  hhmm: string; // HH:MM
  dayOfWeek: number; // 0=Sun..6=Sat
  minutesOfDay: number;
}

const WEEKDAY_MAP: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

export function getLocalParts(now: Date, timeZone: string): LocalTimeParts {
  let tz = timeZone || "Asia/Kolkata";
  let fmt: Intl.DateTimeFormat;
  try {
    fmt = new Intl.DateTimeFormat("en-GB", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      weekday: "short",
      hour12: false,
    });
  } catch {
    tz = "UTC";
    fmt = new Intl.DateTimeFormat("en-GB", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      weekday: "short",
      hour12: false,
    });
  }
  const parts = fmt.formatToParts(now);
  const pick = (type: string) => parts.find((p) => p.type === type)?.value || "";
  const year = pick("year");
  const month = pick("month");
  const day = pick("day");
  let hour = Number(pick("hour"));
  if (hour === 24) hour = 0;
  const minute = Number(pick("minute"));
  const wd = WEEKDAY_MAP[pick("weekday")] ?? 0;
  const hh = String(hour).padStart(2, "0");
  const mm = String(minute).padStart(2, "0");
  return {
    date: `${year}-${month}-${day}`,
    hhmm: `${hh}:${mm}`,
    dayOfWeek: wd,
    minutesOfDay: hour * 60 + minute,
  };
}

function parseMinutes(hhmm: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return h * 60 + min;
}

export function isScheduleDue(
  sch: CallSchedule,
  now: Date,
  windowMinutes = 5,
): { due: boolean; runKey: string } {
  if (!sch.enabled) return { due: false, runKey: "" };
  const local = getLocalParts(now, sch.timezone || "Asia/Kolkata");
  const target = parseMinutes(sch.time);
  if (target === null) return { due: false, runKey: "" };

  const runKey = `${local.date}@${sch.time}`;
  if (sch.lastRunKey === runKey) return { due: false, runKey };

  // Matches scheduled minute or up to (windowMinutes - 1) minutes after it
  // (since Cloudflare cron ticks every 5 minutes).
  const diff = local.minutesOfDay - target;
  if (diff < 0 || diff >= windowMinutes) return { due: false, runKey };

  if (sch.repeat === "once") {
    return { due: sch.date === local.date, runKey };
  }
  if (sch.repeat === "daily") return { due: true, runKey };
  if (sch.repeat === "weekdays") return { due: local.dayOfWeek >= 1 && local.dayOfWeek <= 5, runKey };
  if (sch.repeat === "weekends") return { due: local.dayOfWeek === 0 || local.dayOfWeek === 6, runKey };
  if (sch.repeat === "custom") {
    return { due: Array.isArray(sch.days) && sch.days.includes(local.dayOfWeek), runKey };
  }
  return { due: false, runKey };
}

export async function runDueSchedules(
  env: RuntimeEnv,
  placeCallFn: (env: RuntimeEnv, override: CallOverride) => Promise<{ callSid: string }>,
  now = new Date(),
): Promise<Array<{ scheduleId: string; ok: boolean; callSid?: string; error?: string }>> {
  const [schedules, settings] = await Promise.all([getSchedules(env), getSettings(env)]);
  if (schedules.length === 0) return [];

  if (!env.RESOLVED_WORKER_URL) {
    console.warn("Scheduler skipped: WORKER_URL not configured yet. Open /admin once or set WORKER_URL.");
    return [];
  }

  let changed = false;
  const results: Array<{ scheduleId: string; ok: boolean; callSid?: string; error?: string }> = [];

  for (const sch of schedules) {
    const check = isScheduleDue(
      { ...sch, timezone: sch.timezone || settings.timezone || "Asia/Kolkata" },
      now,
      5,
    );
    if (!check.due) continue;

    sch.lastRunKey = check.runKey;
    sch.lastRunAt = now.toISOString();
    changed = true;

    try {
      const { callSid } = await placeCallFn(env, {
        agendaId: sch.agendaId || settings.activeAgendaId,
        contactId: sch.contactId || undefined,
        targetNumber: sch.targetNumber || undefined,
        extraContext: sch.extraContext || undefined,
        source: `schedule:${sch.name}`,
        scheduleId: sch.id,
      });
      sch.lastCallSid = callSid;
      sch.lastStatus = "ok";
      sch.lastError = "";
      results.push({ scheduleId: sch.id, ok: true, callSid });
    } catch (err) {
      sch.lastStatus = "error";
      sch.lastError = String(err).slice(0, 250);
      results.push({ scheduleId: sch.id, ok: false, error: sch.lastError });
    }

    if (sch.repeat === "once") {
      sch.enabled = false;
    }
    sch.updatedAt = now.toISOString();
  }

  if (changed) {
    await saveSchedules(env, schedules);
  }
  return results;
}
