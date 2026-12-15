import { timeToMinutes } from "../../shared/timetableWorkbook.js";

const WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday"
];

export function getTodayLocalISO() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function getWeekdayFromDateString(dateStr) {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return WEEKDAYS[new Date().getDay()];
  }
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  return WEEKDAYS[dt.getDay()];
}

export function getCurrentLocalMinutes() {
  const now = new Date();
  return now.getHours() * 60 + now.getMinutes();
}

export function isFreeSubjectLabel(subject) {
  return /^(free(\s*(period|hour|slot))?|no\s*class(es)?|cancelled|canceled|class\s*cancelled)$/i.test(
    String(subject || "").trim()
  );
}

/**
 * Extracts a canonical trailing section token when comparing portal section numbers (e.g. "2")
 * with workbook banners like "III-2" or "Section 2" without false matches like "2" vs "12".
 */
function extractSectionToken(sec) {
  const s = String(sec || "").trim().toLowerCase().replace(/\s+/g, " ");
  if (!s) return "";
  const match = s.match(/(?:sec(?:tion)?\s*[-:]?\s*|^[ivx]+\s*[-/]\s*|[a-z]+\s*[-/]\s*)([a-z0-9]+)$/i);
  return match?.[1] ? match[1].toLowerCase() : s;
}

export function sectionsMatch(secA, secB) {
  const a = String(secA || "").trim().toLowerCase().replace(/\s+/g, " ");
  const b = String(secB || "").trim().toLowerCase().replace(/\s+/g, " ");
  if (!a || !b) return false;
  if (a === b) return true;
  if (a === "all sections" || b === "all sections") return true;

  const tokA = extractSectionToken(a);
  const tokB = extractSectionToken(b);
  return Boolean(tokA && tokB && tokA === tokB);
}

export function findMatchingRecordedSession(entry, dateStr, historySessions = []) {
  if (!entry || !dateStr || !Array.isArray(historySessions)) return null;

  const entrySub = String(entry.subject || "").trim().toLowerCase();
  const entryPeriod = String(entry.period || "").trim();

  return (
    historySessions.find((s) => {
      if (!s || s.date !== dateStr) return false;
      if (entry.id && s.timetableEntryId && String(s.timetableEntryId) === String(entry.id)) {
        return true;
      }
      if (!sectionsMatch(s.section, entry.section)) return false;
      const sesSub = String(s.subject || "").trim().toLowerCase();
      if (entrySub && sesSub && sesSub !== entrySub) return false;
      if (entryPeriod && s.period !== undefined && s.period !== null) {
        return String(s.period).trim() === entryPeriod;
      }
      return Boolean(entrySub && sesSub === entrySub);
    }) || null
  );
}

export function getTimetablePeriodState(entry, dateStr, historySessions = [], currentMinutes = getCurrentLocalMinutes()) {
  if (!entry) {
    return { state: "upcoming", label: "Upcoming", recordedSession: null };
  }

  if (entry.isFreePeriod || isFreeSubjectLabel(entry.subject)) {
    return {
      state: "free",
      label: /cancel/i.test(entry.subject || "") ? "Cancelled" : "Free Period",
      recordedSession: null
    };
  }

  const recordedSession = findMatchingRecordedSession(entry, dateStr, historySessions);
  if (recordedSession) {
    return {
      state: "completed",
      label: "Completed",
      attendanceMarked: true,
      recordedSession
    };
  }

  const todayStr = getTodayLocalISO();
  if (dateStr === todayStr && entry.startTime && entry.endTime) {
    const startMins = timeToMinutes(entry.startTime);
    const endMins = timeToMinutes(entry.endTime);
    if (startMins !== null && endMins !== null) {
      if (currentMinutes >= startMins && currentMinutes < endMins) {
        return { state: "ongoing", label: "Ongoing", recordedSession: null };
      }
      if (currentMinutes >= endMins) {
        return { state: "completed", label: "Completed", attendanceMarked: false, recordedSession: null };
      }
      return { state: "upcoming", label: "Upcoming", recordedSession: null };
    }
  }

  if (dateStr < todayStr) {
    return { state: "completed", label: "Completed", attendanceMarked: false, recordedSession: null };
  }

  return { state: "upcoming", label: "Upcoming", recordedSession: null };
}

/**
 * Computes separate attendance statistics per subject across recorded non-free sessions.
 */
export function computeSubjectAttendanceStats(historySessions = [], timetableEntries = []) {
  const codeBySubject = new Map();
  timetableEntries.forEach((t) => {
    const subKey = String(t.subject || "").trim().toLowerCase();
    if (subKey && t.subjectCode && !codeBySubject.has(subKey)) {
      codeBySubject.set(subKey, t.subjectCode);
    }
  });

  const bySubject = new Map();

  historySessions.forEach((session) => {
    const rawSubject = String(session?.subject || "").trim();
    if (!rawSubject || isFreeSubjectLabel(rawSubject) || session?.isFreePeriod) {
      return;
    }

    const key = rawSubject.toLowerCase();
    const present = Number(session.presentCount) || 0;
    const total = Number(session.total) || 0;

    if (!bySubject.has(key)) {
      bySubject.set(key, {
        subject: rawSubject,
        subjectCode: session.subjectCode || codeBySubject.get(key) || "",
        sessionsCount: 0,
        totalPresent: 0,
        totalStrength: 0
      });
    }

    const item = bySubject.get(key);
    if (!item.subjectCode && (session.subjectCode || codeBySubject.get(key))) {
      item.subjectCode = session.subjectCode || codeBySubject.get(key);
    }
    item.sessionsCount += 1;
    item.totalPresent += present;
    item.totalStrength += total;
  });

  return Array.from(bySubject.values())
    .map((item) => ({
      ...item,
      percentage:
        item.totalStrength > 0
          ? ((item.totalPresent / item.totalStrength) * 100).toFixed(1)
          : "0.0"
    }))
    .sort((a, b) => a.subject.localeCompare(b.subject));
}
