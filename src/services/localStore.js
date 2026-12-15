import seedStudents from "../../server/data/students.json";
import seedTimetable from "../../server/data/timetable.json";
import seedSections from "../../server/data/sections.json";
import seedFaculty from "../../server/data/faculty.json";
import { sortStudentsByRoll, compareSectionNames } from "../utils/excel.js";

const KEYS = {
  STUDENTS: "portal_students_v1",
  TIMETABLE: "portal_timetable_v1",
  TIMETABLE_META: "portal_timetable_meta_v1",
  SECTIONS: "portal_sections_v1",
  SESSIONS: "att_history",
  FACULTY: "faculty_whatsapp_contacts_v3"
};

const SEED_SIG_KEY = "portal_seed_signature_v2";
const USER_CUSTOMIZED_KEY = "portal_user_customized_v1";

const DEFAULT_SEEDS = {
  [KEYS.STUDENTS]: Array.isArray(seedStudents) ? seedStudents : [],
  [KEYS.TIMETABLE]: Array.isArray(seedTimetable) ? seedTimetable : [],
  [KEYS.SECTIONS]: Array.isArray(seedSections) ? seedSections : [],
  [KEYS.FACULTY]: Array.isArray(seedFaculty) ? seedFaculty : [],
  [KEYS.SESSIONS]: []
};

const SEED_SIGNATURE = JSON.stringify({
  st: DEFAULT_SEEDS[KEYS.STUDENTS].length,
  tt: DEFAULT_SEEDS[KEYS.TIMETABLE].length,
  sc: DEFAULT_SEEDS[KEYS.SECTIONS].length,
  fc: DEFAULT_SEEDS[KEYS.FACULTY].length,
  stFirst: DEFAULT_SEEDS[KEYS.STUDENTS][0]?.roll || "",
  stLast: DEFAULT_SEEDS[KEYS.STUDENTS][DEFAULT_SEEDS[KEYS.STUDENTS].length - 1]?.roll || "",
  ttFirst: DEFAULT_SEEDS[KEYS.TIMETABLE][0]?.id || "",
  scFirst: DEFAULT_SEEDS[KEYS.SECTIONS][0]?.name || ""
});

let hasCheckedInitialSeed = false;

function ensureSeededLocalStorage() {
  if (hasCheckedInitialSeed || typeof window === "undefined") return;
  hasCheckedInitialSeed = true;

  try {
    const prevSig = localStorage.getItem(SEED_SIG_KEY);
    const sigChanged = prevSig !== SEED_SIGNATURE;
    const isCustomized = localStorage.getItem(USER_CUSTOMIZED_KEY) === "true";

    Object.entries(DEFAULT_SEEDS).forEach(([key, seedList]) => {
      const raw = localStorage.getItem(key);
      if (raw === null) {
        localStorage.setItem(key, JSON.stringify(seedList));
      } else if (sigChanged && !isCustomized && key !== KEYS.SESSIONS) {
        localStorage.setItem(key, JSON.stringify(seedList));
      }
    });

    if (sigChanged) {
      localStorage.setItem(SEED_SIG_KEY, SEED_SIGNATURE);
    }
  } catch (err) {
    console.warn("Unable to initialize default seed data in localStorage:", err);
  }
}

const VALID_DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const SUBJECT_PALETTE = [
  "#2563eb",
  "#7c3aed",
  "#059669",
  "#d97706",
  "#dc2626",
  "#0891b2",
  "#db2777",
  "#4f46e5"
];

export function isHostedBrowserMode() {
  if (typeof window === "undefined") return false;
  const host = window.location.hostname;
  return host !== "localhost" && host !== "127.0.0.1";
}

function readList(key) {
  ensureSeededLocalStorage();
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeList(key, list, markCustomized = true) {
  try {
    localStorage.setItem(key, JSON.stringify(list));
    if (markCustomized && key !== KEYS.SESSIONS) {
      localStorage.setItem(USER_CUSTOMIZED_KEY, "true");
    }
  } catch (err) {
    console.warn(`Unable to persist ${key} in localStorage:`, err);
  }
}

function normalizeRoll(val) {
  return String(val || "").trim().toUpperCase();
}

function normalizeName(val) {
  return String(val || "").trim().replace(/\s+/g, " ");
}

function normalizeSection(val) {
  return String(val || "").trim().replace(/\s+/g, " ");
}

function normalizeDay(day) {
  const clean = String(day || "").trim().toLowerCase();
  const map = {
    mon: "Monday",
    monday: "Monday",
    tue: "Tuesday",
    tues: "Tuesday",
    tuesday: "Tuesday",
    wed: "Wednesday",
    wednesday: "Wednesday",
    thu: "Thursday",
    thur: "Thursday",
    thurs: "Thursday",
    thursday: "Thursday",
    fri: "Friday",
    friday: "Friday",
    sat: "Saturday",
    saturday: "Saturday"
  };
  return map[clean] || null;
}

function normalizeTime(timeStr) {
  const clean = String(timeStr || "").trim().replace(".", ":");
  const match = /^(\d{1,2}):(\d{2})$/.exec(clean);
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h < 0 || h > 23 || m < 0 || m > 59) return null;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function timeToMinutes(t) {
  const [h, m] = String(t || "00:00").split(":").map(Number);
  return h * 60 + m;
}

function pickSubjectColor(subject, explicitColor) {
  if (explicitColor && /^#[0-9a-fA-F]{6}$/.test(explicitColor)) return explicitColor;
  const str = String(subject || "");
  let hash = 0;
  for (let i = 0; i < str.length; i += 1) {
    hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
  }
  return SUBJECT_PALETTE[hash % SUBJECT_PALETTE.length];
}

function getUniqueSections(items) {
  const seen = new Set();
  const list = [];
  items.forEach((item) => {
    const sec = normalizeSection(item?.section);
    if (sec && !seen.has(sec.toLowerCase())) {
      seen.add(sec.toLowerCase());
      list.push(sec);
    }
  });
  return list.sort(compareSectionNames);
}

function makeError(message, status = 400, payload = {}) {
  const err = new Error(message);
  err.status = status;
  err.payload = { success: false, error: message, ...payload };
  return err;
}

function validateAndNormalizeTimetableEntry(payload, existingId = null) {
  const day = normalizeDay(payload.day);
  if (!day) return { error: "Day must be between Monday and Saturday." };

  const hasStartRaw = String(payload.startTime || "").trim() !== "";
  const hasEndRaw = String(payload.endTime || "").trim() !== "";
  const startTime = hasStartRaw ? normalizeTime(payload.startTime) : "";
  const endTime = hasEndRaw ? normalizeTime(payload.endTime) : "";

  if ((hasStartRaw && !startTime) || (hasEndRaw && !endTime)) {
    return { error: "Time values must be valid HH:MM times." };
  }
  if (startTime && endTime && timeToMinutes(endTime) <= timeToMinutes(startTime)) {
    return { error: "End time must be after start time." };
  }

  const subject = normalizeName(payload.subject);
  if (!subject) return { error: "Subject name is required." };

  const section = normalizeSection(payload.section || "All Sections");
  const classroom = normalizeName(payload.classroom || payload.room || "");
  const isFreePeriod =
    Boolean(payload.isFreePeriod) ||
    /^(free(\s*(period|hour|slot))?|no\s*class(es)?|cancelled|canceled|class\s*cancelled)$/i.test(
      subject
    );

  return {
    entry: {
      id: existingId || payload.id || `tt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      day,
      startTime,
      endTime,
      subject,
      subjectCode: normalizeName(payload.subjectCode || ""),
      section,
      classroom,
      faculty: normalizeName(payload.faculty || ""),
      facultyPhone: String(payload.facultyPhone || payload.phone || "").trim(),
      period: String(payload.period || "").trim(),
      periodRange: String(payload.periodRange || payload.period || "").trim(),
      subjectKey: String(payload.subjectKey || "").trim(),
      isFreePeriod,
      sourceSheet: String(payload.sourceSheet || "").trim(),
      color: isFreePeriod ? "#64748b" : pickSubjectColor(subject, payload.color)
    }
  };
}

function findTimetableConflict(entries, candidate, excludeId = null) {
  const candHasTimes = Boolean(candidate.startTime && candidate.endTime);
  const candStart = candHasTimes ? timeToMinutes(candidate.startTime) : null;
  const candEnd = candHasTimes ? timeToMinutes(candidate.endTime) : null;
  const candSection = candidate.section.toLowerCase();
  const candPeriod = String(candidate.period || "").trim();

  for (const existing of entries) {
    if (excludeId && String(existing.id) === String(excludeId)) continue;
    if (existing.day !== candidate.day) continue;
    if (normalizeSection(existing.section).toLowerCase() !== candSection) continue;

    if (candHasTimes && existing.startTime && existing.endTime) {
      const exStart = timeToMinutes(existing.startTime);
      const exEnd = timeToMinutes(existing.endTime);

      if (
        existing.startTime === candidate.startTime &&
        existing.endTime === candidate.endTime &&
        existing.subject.toLowerCase() === candidate.subject.toLowerCase()
      ) {
        return `Duplicate timetable entry: ${candidate.subject} (${candidate.section}) is already scheduled on ${candidate.day} at ${candidate.startTime}–${candidate.endTime}.`;
      }

      if (candStart < exEnd && candEnd > exStart) {
        return `Time conflict on ${candidate.day} for ${candidate.section}: overlaps with ${existing.subject} (${existing.startTime}–${existing.endTime}).`;
      }
    } else if (candPeriod && String(existing.period || "").trim() === candPeriod) {
      return `Conflict on ${candidate.day} Period ${candPeriod} for ${candidate.section}: overlaps with ${existing.subject}.`;
    }
  }
  return null;
}

function sortTimetableEntries(entries) {
  return [...entries].sort((a, b) => {
    const dayDiff = VALID_DAYS.indexOf(a.day) - VALID_DAYS.indexOf(b.day);
    if (dayDiff !== 0) return dayDiff;
    const aHas = Boolean(a.startTime && String(a.startTime).includes(":"));
    const bHas = Boolean(b.startTime && String(b.startTime).includes(":"));
    if (aHas && bHas) {
      const startDiff = timeToMinutes(a.startTime) - timeToMinutes(b.startTime);
      if (startDiff !== 0) return startDiff;
    }
    const aP = parseInt(a.period, 10);
    const bP = parseInt(b.period, 10);
    if (Number.isFinite(aP) && Number.isFinite(bP) && aP !== bP) return aP - bP;
    return normalizeSection(a.section).localeCompare(normalizeSection(b.section));
  });
}

// --- Mirrors for keeping localStorage synchronized when local Express is reachable ---
export const syncLocalMirrors = {
  students: (list) => writeList(KEYS.STUDENTS, Array.isArray(list) ? list : [], false),
  timetable: (list) => writeList(KEYS.TIMETABLE, Array.isArray(list) ? list : [], false),
  timetableMeta: (meta) => {
    try {
      localStorage.setItem(KEYS.TIMETABLE_META, JSON.stringify(meta || {}));
    } catch {}
  },
  sections: (list) => writeList(KEYS.SECTIONS, Array.isArray(list) ? list : [], false),
  sessions: (list) => writeList(KEYS.SESSIONS, Array.isArray(list) ? list : [], false),
  faculty: (list) => writeList(KEYS.FACULTY, Array.isArray(list) ? list : [], false)
};

// --- Local CRUD implementations matching Express backend responses ---
export const localStore = {
  // Students
  fetchStudents(params = {}) {
    let list = sortStudentsByRoll(readList(KEYS.STUDENTS));
    if (params.section && params.section.toLowerCase() !== "all") {
      const target = normalizeSection(params.section).toLowerCase();
      list = list.filter((s) => normalizeSection(s.section).toLowerCase() === target);
    }
    if (params.search) {
      const q = String(params.search).toLowerCase().trim();
      list = list.filter(
        (s) =>
          (s.roll && s.roll.toLowerCase().includes(q)) ||
          (s.name && s.name.toLowerCase().includes(q)) ||
          (s.section && s.section.toLowerCase().includes(q))
      );
    }
    return list;
  },

  fetchStudentsBySection(section) {
    const target = normalizeSection(section).toLowerCase();
    return sortStudentsByRoll(
      readList(KEYS.STUDENTS).filter(
        (s) => s.section && normalizeSection(s.section).toLowerCase() === target
      )
    );
  },

  createStudent(payload) {
    const roll = normalizeRoll(payload.roll);
    const name = normalizeName(payload.name);
    const section = normalizeSection(payload.section || "");
    if (!roll || !name || !section) {
      throw makeError("Roll number, student name, and section are all required.", 400);
    }

    const students = readList(KEYS.STUDENTS);
    const existingIdx = students.findIndex((s) => normalizeRoll(s.roll) === roll);
    if (existingIdx >= 0 && !payload.upsert) {
      throw makeError(`A student with roll number "${roll}" already exists.`, 409);
    }

    const obj = { id: roll, roll, name: name.toUpperCase(), section };
    if (existingIdx >= 0) students[existingIdx] = obj;
    else students.push(obj);

    writeList(KEYS.STUDENTS, sortStudentsByRoll(students));
    return { success: true, message: "Student saved successfully", data: obj };
  },

  updateStudent(id, payload) {
    const targetKey = normalizeRoll(id);
    const roll = normalizeRoll(payload.roll);
    const name = normalizeName(payload.name);
    const section = normalizeSection(payload.section);
    if (!roll || !name || !section) {
      throw makeError("Roll number, student name, and section are required.", 400);
    }

    const students = readList(KEYS.STUDENTS);
    const idx = students.findIndex(
      (s) => normalizeRoll(s.id) === targetKey || normalizeRoll(s.roll) === targetKey
    );
    if (idx < 0) throw makeError("Student not found.", 404);

    if (roll !== targetKey && students.some((s) => normalizeRoll(s.roll) === roll)) {
      throw makeError(`Another student with roll number "${roll}" already exists.`, 409);
    }

    const updated = { id: roll, roll, name: name.toUpperCase(), section };
    students[idx] = updated;
    writeList(KEYS.STUDENTS, sortStudentsByRoll(students));
    return { success: true, message: "Student updated successfully", data: updated };
  },

  deleteStudent(id) {
    const targetKey = normalizeRoll(id);
    const students = readList(KEYS.STUDENTS);
    const remaining = students.filter(
      (s) => normalizeRoll(s.id) !== targetKey && normalizeRoll(s.roll) !== targetKey
    );
    if (remaining.length === students.length) {
      throw makeError("Student not found.", 404);
    }
    writeList(KEYS.STUDENTS, remaining);
    return { success: true, message: "Student deleted successfully" };
  },

  clearAllStudents() {
    const existing = readList(KEYS.STUDENTS);
    writeList(KEYS.STUDENTS, []);
    return {
      success: true,
      removedCount: existing.length,
      message: `Cleared all ${existing.length} student(s) from the database.`,
      data: []
    };
  },

  bulkDeleteStudents(ids = []) {
    const idSet = new Set(ids.map(normalizeRoll));
    const students = readList(KEYS.STUDENTS);
    const remaining = students.filter(
      (s) => !idSet.has(normalizeRoll(s.id)) && !idSet.has(normalizeRoll(s.roll))
    );
    const removedCount = students.length - remaining.length;
    writeList(KEYS.STUDENTS, remaining);
    return {
      success: true,
      message: `Deleted ${removedCount} student(s).`,
      removedCount,
      data: remaining
    };
  },

  bulkUpdateStudentSection(ids = [], newSection) {
    const sec = normalizeSection(newSection);
    if (!ids.length || !sec) {
      throw makeError("Student IDs and target section are required.", 400);
    }
    const idSet = new Set(ids.map(normalizeRoll));
    let updatedCount = 0;
    const updated = readList(KEYS.STUDENTS).map((s) => {
      if (idSet.has(normalizeRoll(s.id)) || idSet.has(normalizeRoll(s.roll))) {
        updatedCount += 1;
        return { ...s, section: sec };
      }
      return s;
    });
    writeList(KEYS.STUDENTS, updated);
    return {
      success: true,
      message: `Moved ${updatedCount} student(s) to ${sec}.`,
      updatedCount,
      data: updated
    };
  },

  importStudentsBulk({ mode, targetSection, students: incoming = [] }) {
    if (mode !== "replace" && mode !== "upsert") {
      throw makeError("Import mode must be explicitly selected ('replace' or 'upsert').", 400);
    }
    if (!Array.isArray(incoming) || incoming.length === 0) {
      throw makeError("No valid student rows provided for import.", 400);
    }

    const seenRolls = new Set();
    const normalizedIncoming = [];
    const fallbackSec =
      targetSection && targetSection !== "ALL" && targetSection !== "MATCHING_SECTIONS"
        ? normalizeSection(targetSection)
        : "";

    for (let i = 0; i < incoming.length; i += 1) {
      const row = incoming[i];
      const roll = normalizeRoll(row.roll);
      const name = normalizeName(row.name);
      const section = normalizeSection(row.section || fallbackSec);
      if (!roll) throw makeError(`Row ${i + 1}: Missing roll number.`, 400);
      if (!name) throw makeError(`Row ${i + 1} (${roll}): Missing student name.`, 400);
      if (!section) throw makeError(`Row ${i + 1} (${roll}): Missing section.`, 400);
      if (seenRolls.has(roll)) {
        throw makeError(`Row ${i + 1}: Duplicate roll number "${roll}" in uploaded batch.`, 400);
      }
      seenRolls.add(roll);
      normalizedIncoming.push({ id: roll, roll, name: name.toUpperCase(), section });
    }

    const existing = readList(KEYS.STUDENTS);
    let finalStudents = [];
    let added = 0;
    let updated = 0;
    let removed = 0;

    if (mode === "replace") {
      if (!targetSection) {
        throw makeError("Target section is required for Replace mode.", 400);
      }
      let kept = [];
      if (targetSection === "ALL") {
        removed = existing.length;
        kept = [];
      } else if (targetSection === "MATCHING_SECTIONS") {
        const incomingSecs = new Set(normalizedIncoming.map((s) => s.section.toLowerCase()));
        kept = existing.filter((s) => !incomingSecs.has(normalizeSection(s.section).toLowerCase()));
        removed = existing.length - kept.length;
      } else {
        const targetLower = normalizeSection(targetSection).toLowerCase();
        kept = existing.filter((s) => normalizeSection(s.section).toLowerCase() !== targetLower);
        removed = existing.length - kept.length;
      }

      const keptRollMap = new Map(kept.map((s) => [normalizeRoll(s.roll), s]));
      const conflicts = normalizedIncoming.filter((s) => keptRollMap.has(s.roll));
      if (conflicts.length > 0) {
        const sample = conflicts
          .slice(0, 5)
          .map((c) => `${c.roll} (exists in ${keptRollMap.get(c.roll).section})`)
          .join(", ");
        throw makeError(`Roll number conflict with other section(s): ${sample}.`, 409);
      }

      added = normalizedIncoming.length;
      finalStudents = [...kept, ...normalizedIncoming];
    } else {
      finalStudents = [...existing];
      const indexByRoll = new Map(finalStudents.map((s, idx) => [normalizeRoll(s.roll), idx]));
      normalizedIncoming.forEach((student) => {
        const idx = indexByRoll.get(student.roll);
        if (idx !== undefined) {
          finalStudents[idx] = student;
          updated += 1;
        } else {
          indexByRoll.set(student.roll, finalStudents.length);
          finalStudents.push(student);
          added += 1;
        }
      });
    }

    finalStudents = sortStudentsByRoll(finalStudents);
    writeList(KEYS.STUDENTS, finalStudents);
    return {
      success: true,
      message:
        mode === "replace"
          ? `Replaced ${removed} student(s) with ${added} imported student(s).`
          : `Import complete: ${added} added, ${updated} updated.`,
      summary: { mode, added, updated, removed, total: finalStudents.length },
      sections: getUniqueSections(finalStudents),
      data: finalStudents
    };
  },

  // Timetable
  fetchTimetable(params = {}) {
    let entries = sortTimetableEntries(readList(KEYS.TIMETABLE));
    if (params.section && params.section.toLowerCase() !== "all") {
      const target = normalizeSection(params.section).toLowerCase();
      entries = entries.filter((e) => normalizeSection(e.section).toLowerCase() === target);
    }
    if (params.day && params.day.toLowerCase() !== "all") {
      const day = normalizeDay(params.day);
      if (day) entries = entries.filter((e) => e.day === day);
    }
    return entries;
  },

  createTimetableEntry(payload) {
    const { error, entry } = validateAndNormalizeTimetableEntry(payload || {});
    if (error) throw makeError(error, 400);

    const entries = readList(KEYS.TIMETABLE);
    const conflict = findTimetableConflict(entries, entry);
    if (conflict) throw makeError(conflict, 409);

    const updated = sortTimetableEntries([...entries, entry]);
    writeList(KEYS.TIMETABLE, updated);
    return {
      success: true,
      message: "Timetable entry added successfully",
      data: entry,
      sections: getUniqueSections(updated)
    };
  },

  updateTimetableEntry(id, payload) {
    const targetId = String(id || "");
    const entries = readList(KEYS.TIMETABLE);
    const idx = entries.findIndex((e) => String(e.id) === targetId);
    if (idx < 0) throw makeError("Timetable entry not found.", 404);

    const { error, entry } = validateAndNormalizeTimetableEntry(payload || {}, targetId);
    if (error) throw makeError(error, 400);

    const conflict = findTimetableConflict(entries, entry, targetId);
    if (conflict) throw makeError(conflict, 409);

    entries[idx] = entry;
    const updated = sortTimetableEntries(entries);
    writeList(KEYS.TIMETABLE, updated);
    return {
      success: true,
      message: "Timetable entry updated successfully",
      data: entry,
      sections: getUniqueSections(updated)
    };
  },

  deleteTimetableEntry(id) {
    const targetId = String(id || "");
    const entries = readList(KEYS.TIMETABLE);
    const remaining = entries.filter((e) => String(e.id) !== targetId);
    if (remaining.length === entries.length) throw makeError("Timetable entry not found.", 404);
    writeList(KEYS.TIMETABLE, remaining);
    return { success: true, message: "Timetable entry deleted successfully", data: remaining };
  },

  clearAllTimetable() {
    const existing = readList(KEYS.TIMETABLE);
    writeList(KEYS.TIMETABLE, []);
    return {
      success: true,
      removedCount: existing.length,
      message: `Cleared all ${existing.length} timetable session(s).`,
      data: []
    };
  },

  importTimetableBulk({ mode, targetSection, entries: incoming = [], meta = null }) {
    if (!Array.isArray(incoming) || incoming.length === 0) {
      throw makeError("No valid timetable entries provided.", 400);
    }

    const validated = [];
    for (let i = 0; i < incoming.length; i += 1) {
      const { error, entry } = validateAndNormalizeTimetableEntry({
        ...incoming[i],
        section:
          incoming[i].section || (targetSection && targetSection !== "ALL" ? targetSection : "")
      });
      if (error) throw makeError(`Row ${i + 1}: ${error}`, 400);
      const internalConflict = findTimetableConflict(validated, entry);
      if (internalConflict) throw makeError(`Row ${i + 1}: ${internalConflict}`, 409);
      validated.push(entry);
    }

    const existing = readList(KEYS.TIMETABLE);
    let finalEntries = [];
    let added = 0;
    let updatedCount = 0;

    if (mode === "replace") {
      let kept = [];
      if (targetSection && targetSection !== "ALL") {
        const targetLower = normalizeSection(targetSection).toLowerCase();
        kept = existing.filter((e) => normalizeSection(e.section).toLowerCase() !== targetLower);
      }
      for (const entry of validated) {
        const conflict = findTimetableConflict(kept, entry);
        if (conflict) throw makeError(conflict, 409);
      }
      added = validated.length;
      finalEntries = sortTimetableEntries([...kept, ...validated]);
    } else {
      finalEntries = [...existing];
      for (const entry of validated) {
        const matchIdx = finalEntries.findIndex(
          (e) =>
            e.day === entry.day &&
            normalizeSection(e.section).toLowerCase() === entry.section.toLowerCase() &&
            e.startTime === entry.startTime &&
            e.endTime === entry.endTime
        );
        if (matchIdx >= 0) {
          finalEntries[matchIdx] = { ...entry, id: finalEntries[matchIdx].id };
          updatedCount += 1;
        } else {
          const conflict = findTimetableConflict(finalEntries, entry);
          if (conflict) throw makeError(conflict, 409);
          finalEntries.push(entry);
          added += 1;
        }
      }
      finalEntries = sortTimetableEntries(finalEntries);
    }

    writeList(KEYS.TIMETABLE, finalEntries);
    let updatedMeta = {};
    try {
      const prevRaw = localStorage.getItem(KEYS.TIMETABLE_META);
      const prevMeta = prevRaw ? JSON.parse(prevRaw) : {};
      updatedMeta = {
        ...prevMeta,
        sourceType: meta?.sourceType || "excel-upload",
        workbookName: meta?.workbookName || "Uploaded Timetable.xlsx",
        sheetsScanned: meta?.sheetsScanned || [],
        lastSyncedAt: new Date().toISOString(),
        lastSyncStatus: "ok",
        lastSyncError: "",
        entriesCount: finalEntries.length,
        sectionsDetected: getUniqueSections(finalEntries)
      };
      localStorage.setItem(KEYS.TIMETABLE_META, JSON.stringify(updatedMeta));
    } catch {}
    return {
      success: true,
      message:
        mode === "replace"
          ? `Replaced timetable with ${added} entries.`
          : `Timetable imported: ${added} added, ${updatedCount} updated.`,
      summary: { added, updated: updatedCount, total: finalEntries.length },
      sections: getUniqueSections(finalEntries),
      meta: updatedMeta,
      data: finalEntries
    };
  },

  getTimetableMeta() {
    try {
      const raw = localStorage.getItem(KEYS.TIMETABLE_META);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  },

  // Sessions
  fetchSessions() {
    const list = readList(KEYS.SESSIONS);
    return [...list].sort(
      (a, b) => new Date(b.timestamp || b.id) - new Date(a.timestamp || a.id)
    );
  },

  saveSession(sessionData) {
    if (!sessionData || !sessionData.date || !sessionData.attendance) {
      throw makeError("Missing required attendance session payload", 400);
    }
    const sessions = readList(KEYS.SESSIONS);
    const sessionId = sessionData.id || `session_${Date.now()}`;
    const existingIdx = sessions.findIndex((s) => String(s.id) === String(sessionId));

    if (existingIdx < 0 && !sessionData.allowDuplicate) {
      const incomingSec = normalizeSection(sessionData.section || "").toLowerCase();
      const incomingSub = normalizeName(sessionData.subject || "").toLowerCase();
      const incomingTtId = sessionData.timetableEntryId || null;
      const incomingPeriod = String(sessionData.period || "").trim();

      const duplicate = sessions.find((s) => {
        if (s.date !== sessionData.date) return false;
        if (incomingTtId && s.timetableEntryId && String(s.timetableEntryId) === String(incomingTtId)) {
          return true;
        }
        const secMatch = normalizeSection(s.section || "").toLowerCase() === incomingSec;
        const subMatch = normalizeName(s.subject || "").toLowerCase() === incomingSub;
        const periodMatch =
          !incomingPeriod || !s.period || String(s.period).trim() === incomingPeriod;
        return secMatch && subMatch && periodMatch;
      });

      if (duplicate) {
        throw makeError(
          `Attendance for ${sessionData.subject} (${sessionData.section}) on ${sessionData.date} has already been recorded.`,
          409,
          { duplicate: true, existingId: duplicate.id, data: duplicate }
        );
      }
    }

    const record = {
      ...sessionData,
      id: sessionId,
      timestamp: sessionData.timestamp || new Date().toISOString()
    };

    if (existingIdx >= 0) {
      sessions[existingIdx] = record;
    } else {
      sessions.unshift(record);
    }
    writeList(KEYS.SESSIONS, sessions);
    return { success: true, data: record };
  },

  deleteSession(id) {
    const targetId = String(id || "");
    const sessions = readList(KEYS.SESSIONS);
    const updated = sessions.filter((s) => String(s.id) !== targetId);
    writeList(KEYS.SESSIONS, updated);
    return { success: true };
  },

  clearAllSessions() {
    const existing = readList(KEYS.SESSIONS);
    writeList(KEYS.SESSIONS, []);
    return {
      success: true,
      removedCount: existing.length,
      message: `Cleared all ${existing.length} attendance session(s) from history.`,
      data: []
    };
  },

  // Faculty contacts
  fetchFacultyContacts() {
    return readList(KEYS.FACULTY);
  },

  saveFacultyContacts(contacts) {
    const list = Array.isArray(contacts) ? contacts : [];
    writeList(KEYS.FACULTY, list);
    return { success: true, data: list };
  },

  // Sections
  fetchSections() {
    return readList(KEYS.SECTIONS);
  },

  createSection({ name, description = "" }) {
    const cleanName = normalizeSection(name);
    if (!cleanName) throw makeError("Section number is required.", 400);

    const current = readList(KEYS.SECTIONS);
    if (current.some((s) => s.name.toLowerCase() === cleanName.toLowerCase())) {
      throw makeError(`Section "${cleanName}" already exists.`, 409);
    }
    const newSec = {
      id: `sec_${Date.now()}`,
      name: cleanName,
      description: String(description || "").trim(),
      createdAt: new Date().toISOString()
    };
    const next = [...current, newSec].sort((a, b) => compareSectionNames(a.name, b.name));
    writeList(KEYS.SECTIONS, next);
    return { success: true, data: newSec };
  },

  deleteSection(idOrName, { cascade = false } = {}) {
    const current = readList(KEYS.SECTIONS);
    const target = current.find(
      (s) =>
        String(s.id) === String(idOrName) ||
        s.name.toLowerCase() === String(idOrName).toLowerCase()
    );
    const targetName = target ? target.name : String(idOrName);
    const next = current.filter(
      (s) =>
        String(s.id) !== String(idOrName) &&
        s.name.toLowerCase() !== String(idOrName).toLowerCase()
    );
    writeList(KEYS.SECTIONS, next);

    if (cascade && targetName) {
      const targetLower = targetName.toLowerCase();
      writeList(
        KEYS.STUDENTS,
        readList(KEYS.STUDENTS).filter((s) => normalizeSection(s.section).toLowerCase() !== targetLower)
      );
      writeList(
        KEYS.TIMETABLE,
        readList(KEYS.TIMETABLE).filter((t) => normalizeSection(t.section).toLowerCase() !== targetLower)
      );
    }

    return { success: true, message: `Section "${targetName}" deleted.`, data: next };
  },

  // Full backup
  fetchBackupData() {
    return {
      success: true,
      exportedAt: new Date().toISOString(),
      version: "2.1.0",
      students: readList(KEYS.STUDENTS),
      timetable: readList(KEYS.TIMETABLE),
      sections: readList(KEYS.SECTIONS),
      sessions: readList(KEYS.SESSIONS),
      faculty: readList(KEYS.FACULTY)
    };
  }
};
