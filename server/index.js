import express from "express";
import cors from "cors";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { DEFAULT_SETTINGS } from "../data.js";
import {
  DEFAULT_SHAREPOINT_TIMETABLE_URL,
  sortNormalizedTimetableEntries
} from "../shared/timetableWorkbook.js";
import {
  createMicrosoftAuthUrl,
  disconnectMicrosoftAuth,
  getMicrosoftAuthPublicStatus,
  handleMicrosoftAuthCallback,
  syncTimetableFromSharePoint
} from "./services/sharepointTimetable.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Lightweight .env loader (no external dependency required)
function loadLocalEnv() {
  try {
    const envPath = path.join(__dirname, "../.env");
    if (!fs.existsSync(envPath)) return;
    const content = fs.readFileSync(envPath, "utf8");
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#")) continue;
      const eq = line.indexOf("=");
      if (eq <= 0) continue;
      const key = line.slice(0, eq).trim();
      let val = line.slice(eq + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (process.env[key] === undefined) {
        process.env[key] = val;
      }
    }
  } catch {
    // Ignore .env parse errors
  }
}
loadLocalEnv();

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json({ limit: "15mb" }));

const IS_VERCEL = !!process.env.VERCEL;
const DATA_DIR = IS_VERCEL ? "/tmp" : path.join(__dirname, "data");
const STUDENTS_FILE = path.join(DATA_DIR, "students.json");
const SESSIONS_FILE = path.join(DATA_DIR, "sessions.json");
const FACULTY_FILE = path.join(DATA_DIR, "faculty.json");
const TIMETABLE_FILE = path.join(DATA_DIR, "timetable.json");
const TIMETABLE_META_FILE = path.join(DATA_DIR, "timetable_meta.json");
const MS_OAUTH_FILE = path.join(DATA_DIR, "ms_oauth.json");
const SECTIONS_FILE = path.join(DATA_DIR, "sections.json");

const VALID_DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const SUBJECT_PALETTE = [
  "#2563eb",
  "#059669",
  "#7c3aed",
  "#d97706",
  "#0891b2",
  "#4f46e5",
  "#ea580c",
  "#dc2626",
  "#0d9488",
  "#db2777"
];

function readJSON(filePath, fallback = []) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const data = fs.readFileSync(filePath, "utf-8");
    if (!data || !data.trim()) return fallback;
    return JSON.parse(data);
  } catch (err) {
    console.error(`Error reading ${filePath}:`, err);
    return fallback;
  }
}

function writeJSON(filePath, data) {
  try {
    const dir = path.dirname(filePath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), "utf-8");
    return true;
  } catch (err) {
    console.error(`Error writing ${filePath}:`, err);
    return false;
  }
}

// Seed /tmp files from local data directory on Vercel cold starts
if (IS_VERCEL) {
  try {
    const localDir = path.join(__dirname, "data");
    ["students.json", "sessions.json", "faculty.json", "timetable.json", "sections.json"].forEach((f) => {
      const src = path.join(localDir, f);
      const dest = path.join(DATA_DIR, f);
      if (fs.existsSync(src) && !fs.existsSync(dest)) {
        fs.copyFileSync(src, dest);
      }
    });
  } catch (e) {
    console.warn("Could not seed data files to /tmp on Vercel:", e.message);
  }
}

// Initialize empty local JSON storage files on first run (never seeds pre-filled data)
function ensureInitialData() {
  if (!fs.existsSync(STUDENTS_FILE)) {
    writeJSON(STUDENTS_FILE, []);
  }
  if (!fs.existsSync(TIMETABLE_FILE)) {
    writeJSON(TIMETABLE_FILE, []);
  }
  if (!fs.existsSync(SESSIONS_FILE)) {
    writeJSON(SESSIONS_FILE, []);
  }
  if (!fs.existsSync(FACULTY_FILE)) {
    writeJSON(FACULTY_FILE, []);
  }
  if (!fs.existsSync(SECTIONS_FILE)) {
    writeJSON(SECTIONS_FILE, []);
  }
}

ensureInitialData();

let currentSettings = {
  ...DEFAULT_SETTINGS,
  institution: "Faculty Attendance Portal",
  semester: "Local Persistent Storage",
  section: ""
};

// --- Shared Validation & Normalization Helpers ---

function normalizeRoll(roll) {
  return String(roll || "").trim().toUpperCase();
}

function normalizeName(name) {
  return String(name || "").trim().replace(/\s+/g, " ");
}

function normalizeSection(section) {
  return String(section || "").trim().replace(/\s+/g, " ");
}

function compareRollNumbers(rollA, rollB) {
  const a = normalizeRoll(rollA);
  const b = normalizeRoll(rollB);
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

function sortStudentsByRoll(students = []) {
  return [...students].sort((a, b) => compareRollNumbers(a?.roll, b?.roll));
}

function compareSectionNames(secA, secB) {
  return normalizeSection(secA).localeCompare(normalizeSection(secB), undefined, {
    numeric: true,
    sensitivity: "base"
  });
}

function getUniqueSections(items) {
  const seen = new Map();
  items.forEach((item) => {
    const sec = normalizeSection(item.section);
    if (sec && !seen.has(sec.toLowerCase())) {
      seen.set(sec.toLowerCase(), sec);
    }
  });
  return Array.from(seen.values()).sort(compareSectionNames);
}

function normalizeTime(timeStr) {
  const raw = String(timeStr || "").trim().replace(".", ":");
  const match = raw.match(/^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/i);
  if (!match) return null;
  let hours = parseInt(match[1], 10);
  const mins = parseInt(match[2], 10);
  const meridiem = match[3] ? match[3].toUpperCase() : null;

  if (meridiem === "PM" && hours < 12) hours += 12;
  if (meridiem === "AM" && hours === 12) hours = 0;

  if (hours < 0 || hours > 23 || mins < 0 || mins > 59) return null;
  return `${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}`;
}

function timeToMinutes(hhmm) {
  const [h, m] = String(hhmm).split(":").map(Number);
  return h * 60 + m;
}

function pickSubjectColor(subject, explicitColor) {
  if (explicitColor && /^#[0-9A-Fa-f]{6}$/.test(explicitColor)) return explicitColor;
  const str = String(subject || "");
  let hash = 0;
  for (let i = 0; i < str.length; i += 1) {
    hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
  }
  return SUBJECT_PALETTE[hash % SUBJECT_PALETTE.length];
}

function normalizeDay(day) {
  const d = String(day || "").trim().toLowerCase();
  return VALID_DAYS.find((valid) => valid.toLowerCase() === d || valid.slice(0, 3).toLowerCase() === d) || null;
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
  if (startTime && endTime && timeToMinutes(startTime) >= timeToMinutes(endTime)) {
    return { error: "End time must be later than start time." };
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
  return sortNormalizedTimetableEntries(entries);
}

// 1. Health check
app.get("/api/health", (req, res) => {
  res.json({
    status: "healthy",
    service: "Faculty Attendance Portal API",
    version: "2.1.0",
    uptime: process.uptime(),
    timestamp: new Date().toISOString()
  });
});

// Settings endpoint
app.get("/api/settings", (req, res) => {
  res.json({ success: true, data: currentSettings });
});

// 2. Students roster endpoints
app.get("/api/students", (req, res) => {
  const allStudents = sortStudentsByRoll(readJSON(STUDENTS_FILE, []));
  const sections = getUniqueSections(allStudents);
  let students = [...allStudents];
  const { section, search } = req.query;

  if (section && section.toLowerCase() !== "all") {
    const targetSec = normalizeSection(section).toLowerCase();
    students = students.filter(
      (s) => s.section && normalizeSection(s.section).toLowerCase() === targetSec
    );
  }

  if (search) {
    const q = String(search).toLowerCase().trim();
    students = students.filter(
      (s) =>
        (s.roll && s.roll.toLowerCase().includes(q)) ||
        (s.name && s.name.toLowerCase().includes(q)) ||
        (s.section && s.section.toLowerCase().includes(q))
    );
  }

  res.json({
    success: true,
    count: students.length,
    totalCount: allStudents.length,
    sections,
    data: students
  });
});

app.get("/api/students/section/:section", (req, res) => {
  const targetSection = normalizeSection(decodeURIComponent(req.params.section || ""));
  const allStudents = sortStudentsByRoll(readJSON(STUDENTS_FILE, []));
  const filtered = allStudents.filter(
    (s) => s.section && normalizeSection(s.section).toLowerCase() === targetSection.toLowerCase()
  );
  res.json({
    success: true,
    section: targetSection,
    count: filtered.length,
    data: filtered
  });
});

app.post("/api/students", (req, res) => {
  const roll = normalizeRoll(req.body.roll);
  const name = normalizeName(req.body.name);
  const section = normalizeSection(req.body.section || "CSE - Sec 1");
  const allowUpsert = Boolean(req.body.upsert);

  if (!roll || !name || !section) {
    return res.status(400).json({
      success: false,
      error: "Roll number, student name, and section are all required."
    });
  }

  const students = readJSON(STUDENTS_FILE, []);
  const existingIndex = students.findIndex((s) => normalizeRoll(s.roll) === roll);

  if (existingIndex >= 0 && !allowUpsert) {
    return res.status(409).json({
      success: false,
      error: `A student with roll number "${roll}" already exists.`
    });
  }

  const studentObj = {
    id: roll,
    roll,
    name: name.toUpperCase(),
    section
  };

  if (existingIndex >= 0) {
    students[existingIndex] = studentObj;
  } else {
    students.push(studentObj);
  }

  writeJSON(STUDENTS_FILE, sortStudentsByRoll(students));
  res.status(existingIndex >= 0 ? 200 : 201).json({
    success: true,
    message: existingIndex >= 0 ? "Student updated successfully" : "Student added successfully",
    data: studentObj
  });
});

app.put("/api/students/:id", (req, res) => {
  const targetKey = normalizeRoll(decodeURIComponent(req.params.id || ""));
  const roll = normalizeRoll(req.body.roll);
  const name = normalizeName(req.body.name);
  const section = normalizeSection(req.body.section);

  if (!roll || !name || !section) {
    return res.status(400).json({
      success: false,
      error: "Roll number, student name, and section are required."
    });
  }

  const students = readJSON(STUDENTS_FILE, []);
  const targetIndex = students.findIndex(
    (s) => normalizeRoll(s.id) === targetKey || normalizeRoll(s.roll) === targetKey
  );

  if (targetIndex < 0) {
    return res.status(404).json({ success: false, error: "Student not found." });
  }

  const collisionIndex = students.findIndex(
    (s, idx) => idx !== targetIndex && normalizeRoll(s.roll) === roll
  );
  if (collisionIndex >= 0) {
    return res.status(409).json({
      success: false,
      error: `Another student already uses roll number "${roll}".`
    });
  }

  const updated = {
    id: roll,
    roll,
    name: name.toUpperCase(),
    section
  };
  students[targetIndex] = updated;
  writeJSON(STUDENTS_FILE, sortStudentsByRoll(students));

  res.json({
    success: true,
    message: "Student updated successfully",
    data: updated
  });
});

app.delete("/api/students/:id", (req, res) => {
  const targetKey = normalizeRoll(decodeURIComponent(req.params.id || ""));
  const students = readJSON(STUDENTS_FILE, []);
  const filtered = students.filter(
    (s) => normalizeRoll(s.id) !== targetKey && normalizeRoll(s.roll) !== targetKey
  );

  if (filtered.length === students.length) {
    return res.status(404).json({ success: false, error: "Student not found." });
  }

  writeJSON(STUDENTS_FILE, filtered);
  res.json({ success: true, message: "Student deleted successfully" });
});

app.delete("/api/students", (req, res) => {
  const existing = readJSON(STUDENTS_FILE, []);
  const removedCount = existing.length;
  writeJSON(STUDENTS_FILE, []);
  res.json({
    success: true,
    removedCount,
    message: `Cleared all ${removedCount} student(s) from the database.`,
    data: []
  });
});

app.post("/api/students/bulk-delete", (req, res) => {
  const ids = Array.isArray(req.body.ids) ? req.body.ids.map(normalizeRoll) : [];
  if (ids.length === 0) {
    return res.status(400).json({ success: false, error: "No student IDs provided." });
  }

  const idSet = new Set(ids);
  const students = readJSON(STUDENTS_FILE, []);
  const remaining = students.filter(
    (s) => !idSet.has(normalizeRoll(s.id)) && !idSet.has(normalizeRoll(s.roll))
  );
  const removedCount = students.length - remaining.length;

  writeJSON(STUDENTS_FILE, remaining);
  res.json({
    success: true,
    message: `Deleted ${removedCount} student(s).`,
    removedCount,
    data: remaining
  });
});

app.post("/api/students/bulk-section", (req, res) => {
  const ids = Array.isArray(req.body.ids) ? req.body.ids.map(normalizeRoll) : [];
  const newSection = normalizeSection(req.body.section);

  if (ids.length === 0 || !newSection) {
    return res.status(400).json({
      success: false,
      error: "Student IDs and target section are required."
    });
  }

  const idSet = new Set(ids);
  const students = readJSON(STUDENTS_FILE, []);
  let updatedCount = 0;

  const updated = students.map((s) => {
    if (idSet.has(normalizeRoll(s.id)) || idSet.has(normalizeRoll(s.roll))) {
      updatedCount += 1;
      return { ...s, section: newSection };
    }
    return s;
  });

  writeJSON(STUDENTS_FILE, updated);
  res.json({
    success: true,
    message: `Moved ${updatedCount} student(s) to ${newSection}.`,
    updatedCount,
    data: updated
  });
});

app.post("/api/students/import", (req, res) => {
  const { mode, targetSection, students: incoming } = req.body || {};

  if (mode !== "replace" && mode !== "upsert") {
    return res.status(400).json({
      success: false,
      error: "Import mode must be explicitly selected ('replace' or 'upsert')."
    });
  }

  if (!Array.isArray(incoming) || incoming.length === 0) {
    return res.status(400).json({
      success: false,
      error: "No valid student rows provided for import."
    });
  }

  const normalizedIncoming = [];
  const seenRolls = new Set();
  const rowErrors = [];

  incoming.forEach((row, index) => {
    const roll = normalizeRoll(row.roll);
    const name = normalizeName(row.name);
    const fallbackSec =
      targetSection && targetSection !== "ALL" && targetSection !== "MATCHING_SECTIONS"
        ? normalizeSection(targetSection)
        : "";
    const section = normalizeSection(row.section || fallbackSec);

    if (!roll) {
      rowErrors.push(`Row ${index + 1}: Missing roll number.`);
      return;
    }
    if (!name) {
      rowErrors.push(`Row ${index + 1} (${roll}): Missing student name.`);
      return;
    }
    if (!section) {
      rowErrors.push(`Row ${index + 1} (${roll}): Missing section.`);
      return;
    }
    if (seenRolls.has(roll)) {
      rowErrors.push(`Row ${index + 1}: Duplicate roll number "${roll}" in uploaded batch.`);
      return;
    }

    seenRolls.add(roll);
    normalizedIncoming.push({
      id: roll,
      roll,
      name: name.toUpperCase(),
      section
    });
  });

  if (rowErrors.length > 0) {
    return res.status(400).json({
      success: false,
      error: rowErrors[0],
      details: rowErrors.slice(0, 10)
    });
  }

  const existingStudents = readJSON(STUDENTS_FILE, []);
  let finalStudents = [];
  let added = 0;
  let updated = 0;
  let removed = 0;

  if (mode === "replace") {
    if (!targetSection) {
      return res.status(400).json({
        success: false,
        error: "Target section is required for Replace mode."
      });
    }

    let keptStudents = [];
    if (targetSection === "ALL") {
      removed = existingStudents.length;
      keptStudents = [];
    } else if (targetSection === "MATCHING_SECTIONS") {
      const incomingSections = new Set(normalizedIncoming.map((s) => s.section.toLowerCase()));
      keptStudents = existingStudents.filter(
        (s) => !incomingSections.has(normalizeSection(s.section).toLowerCase())
      );
      removed = existingStudents.length - keptStudents.length;
    } else {
      const targetLower = normalizeSection(targetSection).toLowerCase();
      keptStudents = existingStudents.filter(
        (s) => normalizeSection(s.section).toLowerCase() !== targetLower
      );
      removed = existingStudents.length - keptStudents.length;
    }

    const keptRollMap = new Map(keptStudents.map((s) => [normalizeRoll(s.roll), s]));
    const conflicts = normalizedIncoming.filter((s) => keptRollMap.has(s.roll));
    if (conflicts.length > 0) {
      const sample = conflicts
        .slice(0, 5)
        .map((c) => `${c.roll} (exists in ${keptRollMap.get(c.roll).section})`)
        .join(", ");
      return res.status(409).json({
        success: false,
        error: `Roll number conflict with other section(s): ${sample}. Use Add/Update mode or resolve duplicates first.`
      });
    }

    added = normalizedIncoming.length;
    finalStudents = [...keptStudents, ...normalizedIncoming];
  } else {
    // Mode B: Add/Update by roll number
    finalStudents = [...existingStudents];
    const indexByRoll = new Map(
      finalStudents.map((s, idx) => [normalizeRoll(s.roll), idx])
    );

    normalizedIncoming.forEach((student) => {
      const existingIdx = indexByRoll.get(student.roll);
      if (existingIdx !== undefined) {
        finalStudents[existingIdx] = student;
        updated += 1;
      } else {
        indexByRoll.set(student.roll, finalStudents.length);
        finalStudents.push(student);
        added += 1;
      }
    });
  }

  finalStudents = sortStudentsByRoll(finalStudents);
  writeJSON(STUDENTS_FILE, finalStudents);

  res.json({
    success: true,
    message:
      mode === "replace"
        ? `Replaced ${removed} student(s) with ${added} imported student(s).`
        : `Import complete: ${added} added, ${updated} updated.`,
    summary: {
      mode,
      added,
      updated,
      removed,
      total: finalStudents.length
    },
    sections: getUniqueSections(finalStudents),
    data: finalStudents
  });
});

// 3. Timetable Management Endpoints
app.get("/api/timetable", (req, res) => {
  const allEntries = sortTimetableEntries(readJSON(TIMETABLE_FILE, []));
  const sections = getUniqueSections(allEntries);
  let entries = allEntries;

  const { section, day } = req.query;
  if (section && section.toLowerCase() !== "all") {
    const targetSec = normalizeSection(section).toLowerCase();
    entries = entries.filter(
      (e) => e.section && normalizeSection(e.section).toLowerCase() === targetSec
    );
  }
  if (day && day.toLowerCase() !== "all") {
    const normalizedDay = normalizeDay(day);
    if (normalizedDay) {
      entries = entries.filter((e) => e.day === normalizedDay);
    }
  }

  res.json({
    success: true,
    count: entries.length,
    totalCount: allEntries.length,
    sections,
    data: entries
  });
});

app.post("/api/timetable", (req, res) => {
  const { error, entry } = validateAndNormalizeTimetableEntry(req.body || {});
  if (error) {
    return res.status(400).json({ success: false, error });
  }

  const entries = readJSON(TIMETABLE_FILE, []);
  const conflict = findTimetableConflict(entries, entry);
  if (conflict) {
    return res.status(409).json({ success: false, error: conflict });
  }

  const updated = sortTimetableEntries([...entries, entry]);
  writeJSON(TIMETABLE_FILE, updated);

  res.status(201).json({
    success: true,
    message: "Timetable entry added successfully",
    data: entry,
    sections: getUniqueSections(updated)
  });
});

app.put("/api/timetable/:id", (req, res) => {
  const targetId = String(req.params.id || "");
  const entries = readJSON(TIMETABLE_FILE, []);
  const existingIndex = entries.findIndex((e) => String(e.id) === targetId);

  if (existingIndex < 0) {
    return res.status(404).json({ success: false, error: "Timetable entry not found." });
  }

  const { error, entry } = validateAndNormalizeTimetableEntry(req.body || {}, targetId);
  if (error) {
    return res.status(400).json({ success: false, error });
  }

  const conflict = findTimetableConflict(entries, entry, targetId);
  if (conflict) {
    return res.status(409).json({ success: false, error: conflict });
  }

  entries[existingIndex] = entry;
  const sorted = sortTimetableEntries(entries);
  writeJSON(TIMETABLE_FILE, sorted);

  res.json({
    success: true,
    message: "Timetable entry updated successfully",
    data: entry,
    sections: getUniqueSections(sorted)
  });
});

app.delete("/api/timetable/:id", (req, res) => {
  const targetId = String(req.params.id || "");
  const entries = readJSON(TIMETABLE_FILE, []);
  const filtered = entries.filter((e) => String(e.id) !== targetId);

  if (filtered.length === entries.length) {
    return res.status(404).json({ success: false, error: "Timetable entry not found." });
  }

  writeJSON(TIMETABLE_FILE, filtered);
  res.json({
    success: true,
    message: "Timetable entry deleted successfully",
    sections: getUniqueSections(filtered)
  });
});

app.delete("/api/timetable", (req, res) => {
  const existing = readJSON(TIMETABLE_FILE, []);
  const removedCount = existing.length;
  writeJSON(TIMETABLE_FILE, []);
  res.json({
    success: true,
    removedCount,
    message: `Cleared all ${removedCount} timetable session(s).`,
    sections: [],
    data: []
  });
});

app.post("/api/timetable/import", (req, res) => {
  const { mode = "upsert", targetSection, entries: incoming, meta = null } = req.body || {};

  if (mode !== "replace" && mode !== "upsert") {
    return res.status(400).json({
      success: false,
      error: "Import mode must be 'replace' or 'upsert'."
    });
  }

  if (!Array.isArray(incoming) || incoming.length === 0) {
    return res.status(400).json({
      success: false,
      error: "No timetable entries provided."
    });
  }

  const validated = [];
  for (let i = 0; i < incoming.length; i += 1) {
    const raw = { ...incoming[i] };
    if (!raw.section && targetSection && targetSection !== "ALL") {
      raw.section = targetSection;
    }
    const { error, entry } = validateAndNormalizeTimetableEntry(raw);
    if (error) {
      return res.status(400).json({
        success: false,
        error: `Row ${i + 1}: ${error}`
      });
    }
    const internalConflict = findTimetableConflict(validated, entry);
    if (internalConflict) {
      return res.status(400).json({
        success: false,
        error: `Row ${i + 1}: ${internalConflict}`
      });
    }
    validated.push(entry);
  }

  const existing = readJSON(TIMETABLE_FILE, []);
  let finalEntries = [];
  let added = 0;
  let updatedCount = 0;

  if (mode === "replace") {
    let kept = [];
    if (targetSection && targetSection !== "ALL") {
      const targetLower = normalizeSection(targetSection).toLowerCase();
      kept = existing.filter(
        (e) => normalizeSection(e.section).toLowerCase() !== targetLower
      );
    }
    for (const entry of validated) {
      const conflict = findTimetableConflict(kept, entry);
      if (conflict) {
        return res.status(409).json({ success: false, error: conflict });
      }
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
        if (conflict) {
          return res.status(409).json({ success: false, error: conflict });
        }
        finalEntries.push(entry);
        added += 1;
      }
    }
    finalEntries = sortTimetableEntries(finalEntries);
  }

  writeJSON(TIMETABLE_FILE, finalEntries);
  const prevMeta = readJSON(TIMETABLE_META_FILE, {});
  const updatedMeta = {
    ...prevMeta,
    sharePointUrl: meta?.sharePointUrl || prevMeta?.sharePointUrl || DEFAULT_SHAREPOINT_TIMETABLE_URL,
    sourceType: meta?.sourceType || "excel-upload",
    workbookName: meta?.workbookName || prevMeta?.workbookName || "Uploaded Timetable.xlsx",
    sheetsScanned: meta?.sheetsScanned || prevMeta?.sheetsScanned || [],
    lastSyncedAt: new Date().toISOString(),
    lastSyncStatus: "ok",
    lastSyncError: "",
    entriesCount: finalEntries.length,
    sectionsDetected: getUniqueSections(finalEntries)
  };
  writeJSON(TIMETABLE_META_FILE, updatedMeta);

  res.json({
    success: true,
    message:
      mode === "replace"
        ? `Replaced timetable with ${added} entries.`
        : `Timetable imported: ${added} added, ${updatedCount} updated.`,
    summary: { added, updated: updatedCount, total: finalEntries.length },
    sections: getUniqueSections(finalEntries),
    meta: updatedMeta,
    data: finalEntries
  });
});

// 3b. Microsoft Entra ID OAuth & SharePoint Timetable Sync Endpoints
app.get("/api/microsoft/status", (req, res) => {
  const status = getMicrosoftAuthPublicStatus({ req, oauthFile: MS_OAUTH_FILE });
  res.json({ success: true, data: status });
});

app.get("/api/microsoft/auth/login", (req, res) => {
  const returnTo = String(req.query.returnTo || "/");
  const result = createMicrosoftAuthUrl({ req, oauthFile: MS_OAUTH_FILE, returnTo });
  if (result.error) {
    return res.status(400).json({
      success: false,
      ...result
    });
  }
  if (String(req.query.format || "") === "json") {
    return res.json({ success: true, authUrl: result.authUrl, redirectUri: result.redirectUri });
  }
  return res.redirect(result.authUrl);
});

app.get("/api/microsoft/auth/callback", async (req, res) => {
  try {
    const result = await handleMicrosoftAuthCallback({
      query: req.query,
      req,
      oauthFile: MS_OAUTH_FILE
    });

    const safePayload = JSON.stringify({
      type: "ms-auth-complete",
      success: Boolean(result.success),
      accountName: result.accountName || "",
      accountEmail: result.accountEmail || "",
      error: result.error || ""
    });

    if (!result.success) {
      return res.status(result.status || 400).send(`<!DOCTYPE html><html><body style="font-family:sans-serif;padding:2rem;">
        <h2>Microsoft Sign-In Failed</h2>
        <p>${String(result.error || "Unknown authentication error").replace(/</g, "&lt;")}</p>
        <script>if (window.opener) { window.opener.postMessage(${safePayload}, "*"); setTimeout(() => window.close(), 1500); }</script>
      </body></html>`);
    }

    const redirectTarget = String(result.returnTo || "/");
    return res.send(`<!DOCTYPE html><html><body style="font-family:sans-serif;padding:2rem;">
      <h2>Microsoft Account Connected</h2>
      <p>Signed in as ${String(result.accountEmail || result.accountName || "Microsoft User").replace(/</g, "&lt;")}. Returning to Attendance Portal...</p>
      <script>
        if (window.opener) {
          window.opener.postMessage(${safePayload}, "*");
          window.close();
        } else {
          window.location.href = ${JSON.stringify(redirectTarget)};
        }
      </script>
    </body></html>`);
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message || "OAuth callback failed." });
  }
});

app.post("/api/microsoft/auth/logout", (req, res) => {
  disconnectMicrosoftAuth(MS_OAUTH_FILE);
  res.json({ success: true, message: "Microsoft account disconnected." });
});

app.get("/api/sharepoint/timetable/status", (req, res) => {
  const entries = sortTimetableEntries(readJSON(TIMETABLE_FILE, []));
  const meta = readJSON(TIMETABLE_META_FILE, {
    sharePointUrl: process.env.SHAREPOINT_TIMETABLE_URL || DEFAULT_SHAREPOINT_TIMETABLE_URL,
    lastSyncedAt: null,
    lastSyncStatus: "never",
    lastSyncError: ""
  });
  const auth = getMicrosoftAuthPublicStatus({ req, oauthFile: MS_OAUTH_FILE });

  res.json({
    success: true,
    meta: {
      ...meta,
      sharePointUrl: meta?.sharePointUrl || auth.defaultShareUrl,
      entriesCount: entries.length,
      sectionsDetected: getUniqueSections(entries)
    },
    auth,
    entriesCount: entries.length
  });
});

app.post("/api/sharepoint/timetable/sync", async (req, res) => {
  const { shareUrl, force = false } = req.body || {};
  const existingEntries = sortTimetableEntries(readJSON(TIMETABLE_FILE, []));
  const prevMeta = readJSON(TIMETABLE_META_FILE, {});
  const targetUrl = String(
    shareUrl || prevMeta?.sharePointUrl || process.env.SHAREPOINT_TIMETABLE_URL || DEFAULT_SHAREPOINT_TIMETABLE_URL
  ).trim();

  try {
    const syncResult = await syncTimetableFromSharePoint({
      shareUrl: targetUrl,
      force: Boolean(force),
      req,
      oauthFile: MS_OAUTH_FILE,
      cachedMeta: prevMeta,
      cachedEntriesCount: existingEntries.length
    });

    if (syncResult.notModified) {
      const updatedMeta = {
        ...prevMeta,
        sharePointUrl: targetUrl,
        lastCheckedAt: new Date().toISOString(),
        lastSyncStatus: "ok",
        lastSyncError: "",
        entriesCount: existingEntries.length,
        sectionsDetected: getUniqueSections(existingEntries)
      };
      writeJSON(TIMETABLE_META_FILE, updatedMeta);
      return res.json({
        success: true,
        notModified: true,
        fromCache: true,
        message: "Timetable is already up to date with SharePoint.",
        meta: updatedMeta,
        data: existingEntries
      });
    }

    const normalized = [];
    for (const raw of syncResult.entries || []) {
      const { error, entry } = validateAndNormalizeTimetableEntry(raw);
      if (!error && entry) normalized.push(entry);
    }

    const finalEntries = sortTimetableEntries(normalized);
    writeJSON(TIMETABLE_FILE, finalEntries);

    const updatedMeta = {
      sharePointUrl: targetUrl,
      sourceType: "sharepoint-graph",
      workbookName: syncResult.workbookName || "SharePoint Timetable.xlsx",
      sheetsScanned: syncResult.sheetsScanned || [],
      sheetSummaries: syncResult.sheetSummaries || [],
      eTag: syncResult.eTag || "",
      remoteLastModified: syncResult.remoteLastModified || "",
      lastSyncedAt: new Date().toISOString(),
      lastCheckedAt: new Date().toISOString(),
      lastSyncStatus: "ok",
      lastSyncError: "",
      entriesCount: finalEntries.length,
      sectionsDetected: getUniqueSections(finalEntries)
    };
    writeJSON(TIMETABLE_META_FILE, updatedMeta);

    return res.json({
      success: true,
      notModified: false,
      fromCache: false,
      message: `Synchronized ${finalEntries.length} period(s) from SharePoint (${updatedMeta.workbookName}).`,
      meta: updatedMeta,
      sections: updatedMeta.sectionsDetected,
      data: finalEntries
    });
  } catch (err) {
    const errorMeta = {
      ...prevMeta,
      sharePointUrl: targetUrl,
      lastCheckedAt: new Date().toISOString(),
      lastSyncStatus: "error",
      lastSyncError: err.message || "SharePoint synchronization failed.",
      entriesCount: existingEntries.length,
      sectionsDetected: getUniqueSections(existingEntries)
    };
    writeJSON(TIMETABLE_META_FILE, errorMeta);

    return res.status(err.status || 502).json({
      success: false,
      code: err.code || "SHAREPOINT_SYNC_FAILED",
      error: err.message || "Failed to synchronize SharePoint timetable.",
      cachedAvailable: existingEntries.length > 0,
      meta: errorMeta,
      data: existingEntries
    });
  }
});

// 4. Sessions (Attendance records)
app.get("/api/sessions", (req, res) => {
  const sessions = readJSON(SESSIONS_FILE, []);
  sessions.sort((a, b) => new Date(b.timestamp || b.id) - new Date(a.timestamp || a.id));
  res.json({ success: true, count: sessions.length, data: sessions });
});

app.get("/api/sessions/:id", (req, res) => {
  const sessions = readJSON(SESSIONS_FILE, []);
  const session = sessions.find((s) => String(s.id) === req.params.id);
  if (!session) {
    return res.status(404).json({ success: false, error: "Session not found" });
  }
  res.json({ success: true, data: session });
});

app.post("/api/sessions", (req, res) => {
  const sessionData = req.body;
  if (!sessionData || !sessionData.date || !sessionData.attendance) {
    return res.status(400).json({
      success: false,
      error: "Missing required attendance session payload"
    });
  }

  const sessions = readJSON(SESSIONS_FILE, []);
  const sessionId = sessionData.id || `session_${Date.now()}`;
  const existingByIdIndex = sessions.findIndex((s) => String(s.id) === String(sessionId));

  // Prevent duplicate submission for the same date + section + subject + timetable slot
  if (existingByIdIndex < 0 && !sessionData.allowDuplicate) {
    const incomingSec = normalizeSection(sessionData.section || "").toLowerCase();
    const incomingSub = normalizeName(sessionData.subject || "").toLowerCase();
    const incomingTtId = sessionData.timetableEntryId || null;
    const incomingPeriod = String(sessionData.period || "").trim();

    const duplicate = sessions.find((s) => {
      if (s.date !== sessionData.date) return false;
      if (normalizeSection(s.section || "").toLowerCase() !== incomingSec) return false;
      if (normalizeName(s.subject || "").toLowerCase() !== incomingSub) return false;
      if (incomingTtId && s.timetableEntryId) {
        return String(s.timetableEntryId) === String(incomingTtId);
      }
      return String(s.period || "").trim() === incomingPeriod;
    });

    if (duplicate) {
      return res.status(409).json({
        success: false,
        duplicate: true,
        existingId: duplicate.id,
        data: duplicate,
        error: `Attendance already recorded for ${sessionData.subject} (${sessionData.section}) on ${sessionData.date} (${sessionData.period}). Load the existing record to update it.`
      });
    }
  }

  const newSession = {
    ...sessionData,
    id: sessionId,
    timestamp: sessionData.timestamp || new Date().toISOString()
  };

  if (existingByIdIndex >= 0) {
    sessions[existingByIdIndex] = newSession;
  } else {
    sessions.unshift(newSession);
  }

  writeJSON(SESSIONS_FILE, sessions);
  res.json({
    success: true,
    message:
      existingByIdIndex >= 0
        ? "Attendance session updated"
        : "Attendance session recorded",
    data: newSession
  });
});

app.delete("/api/sessions/:id", (req, res) => {
  const sessions = readJSON(SESSIONS_FILE, []);
  const filtered = sessions.filter((s) => String(s.id) !== req.params.id);
  if (filtered.length === sessions.length) {
    return res.status(404).json({ success: false, error: "Session not found to delete" });
  }

  writeJSON(SESSIONS_FILE, filtered);
  res.json({ success: true, message: "Session deleted successfully" });
});

app.delete("/api/sessions", (req, res) => {
  const existing = readJSON(SESSIONS_FILE, []);
  const removedCount = existing.length;
  writeJSON(SESSIONS_FILE, []);
  res.json({
    success: true,
    removedCount,
    message: `Cleared all ${removedCount} attendance session(s) from history.`,
    data: []
  });
});

// 5. Faculty WhatsApp Contacts endpoints
app.get("/api/faculty", (req, res) => {
  const contacts = readJSON(FACULTY_FILE, []);
  res.json({ success: true, data: contacts });
});

app.post("/api/faculty", (req, res) => {
  const contacts = req.body;
  if (!Array.isArray(contacts)) {
    return res.status(400).json({ success: false, error: "Expected an array of contacts" });
  }

  writeJSON(FACULTY_FILE, contacts);
  res.json({ success: true, message: "Faculty contacts updated", data: contacts });
});

// 5b. Sections Management Endpoints
app.get("/api/sections", (req, res) => {
  const saved = readJSON(SECTIONS_FILE, []);
  const students = readJSON(STUDENTS_FILE, []);
  const timetable = readJSON(TIMETABLE_FILE, []);

  // Ensure any sections created via student/timetable Excel import appear in sections list
  const byLower = new Map();
  saved.forEach((sec) => {
    const name = normalizeSection(sec.name);
    if (name && !byLower.has(name.toLowerCase())) {
      byLower.set(name.toLowerCase(), { ...sec, name });
    }
  });

  let addedMissing = false;
  [...students, ...timetable].forEach((item) => {
    const name = normalizeSection(item.section);
    if (name && !byLower.has(name.toLowerCase())) {
      byLower.set(name.toLowerCase(), {
        id: `sec_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name,
        description: "",
        createdAt: new Date().toISOString()
      });
      addedMissing = true;
    }
  });

  const merged = Array.from(byLower.values()).sort((a, b) => compareSectionNames(a.name, b.name));
  if (addedMissing) {
    writeJSON(SECTIONS_FILE, merged);
  }

  res.json({
    success: true,
    count: merged.length,
    data: merged
  });
});

app.post("/api/sections", (req, res) => {
  const name = normalizeSection(req.body?.name);
  const description = normalizeName(req.body?.description || "");
  if (!name) {
    return res.status(400).json({ success: false, error: "Section name is required." });
  }

  const sections = readJSON(SECTIONS_FILE, []);
  const exists = sections.some(
    (s) => normalizeSection(s.name).toLowerCase() === name.toLowerCase()
  );
  if (exists) {
    return res.status(409).json({
      success: false,
      error: `Section "${name}" already exists.`
    });
  }

  const newSec = {
    id: `sec_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name,
    description,
    createdAt: new Date().toISOString()
  };

  const updated = [...sections, newSec].sort((a, b) => compareSectionNames(a.name, b.name));
  writeJSON(SECTIONS_FILE, updated);

  res.status(201).json({
    success: true,
    message: `Section "${name}" added successfully.`,
    data: newSec
  });
});

app.delete("/api/sections/:id", (req, res) => {
  const targetKey = decodeURIComponent(req.params.id || "").trim();
  const cascade = String(req.query.cascade || "").toLowerCase() === "true";

  const sections = readJSON(SECTIONS_FILE, []);
  const targetObj = sections.find(
    (s) =>
      String(s.id) === targetKey ||
      normalizeSection(s.name).toLowerCase() === normalizeSection(targetKey).toLowerCase()
  );

  const sectionNameToDelete = targetObj ? normalizeSection(targetObj.name) : normalizeSection(targetKey);
  const remainingSections = sections.filter(
    (s) =>
      String(s.id) !== targetKey &&
      normalizeSection(s.name).toLowerCase() !== sectionNameToDelete.toLowerCase()
  );

  let removedStudents = 0;
  let removedTimetable = 0;

  if (cascade && sectionNameToDelete) {
    const targetLower = sectionNameToDelete.toLowerCase();
    const students = readJSON(STUDENTS_FILE, []);
    const keptStudents = students.filter(
      (s) => normalizeSection(s.section).toLowerCase() !== targetLower
    );
    removedStudents = students.length - keptStudents.length;
    if (removedStudents > 0) writeJSON(STUDENTS_FILE, keptStudents);

    const timetable = readJSON(TIMETABLE_FILE, []);
    const keptTimetable = timetable.filter(
      (t) => normalizeSection(t.section).toLowerCase() !== targetLower
    );
    removedTimetable = timetable.length - keptTimetable.length;
    if (removedTimetable > 0) writeJSON(TIMETABLE_FILE, keptTimetable);
  }

  if (!targetObj && removedStudents === 0 && removedTimetable === 0) {
    return res.status(404).json({ success: false, error: "Section not found." });
  }

  writeJSON(SECTIONS_FILE, remainingSections);
  res.json({
    success: true,
    message: `Deleted section "${sectionNameToDelete}"${
      cascade ? ` (${removedStudents} students, ${removedTimetable} timetable entries removed)` : ""
    }.`,
    removedStudents,
    removedTimetable
  });
});

// 6. Aggregate Stats & Full Backup
app.get("/api/stats/overview", (req, res) => {
  const sessions = readJSON(SESSIONS_FILE, []);
  const students = readJSON(STUDENTS_FILE, []);
  const timetable = readJSON(TIMETABLE_FILE, []);

  const totalSessions = sessions.length;
  let totalPercentages = 0;
  let totalAbsentees = 0;

  sessions.forEach((s) => {
    totalPercentages += Number(s.percentage) || 0;
    totalAbsentees += Number(s.absentCount) || 0;
  });

  const avgPercentage = totalSessions > 0 ? (totalPercentages / totalSessions).toFixed(1) : "0.0";

  res.json({
    success: true,
    data: {
      totalStudents: students.length,
      totalTimetableEntries: timetable.length,
      totalSessions,
      avgPercentage,
      totalAbsenteesRecorded: totalAbsentees
    }
  });
});

app.get("/api/backup", (req, res) => {
  res.json({
    success: true,
    exportedAt: new Date().toISOString(),
    data: {
      students: readJSON(STUDENTS_FILE, []),
      timetable: readJSON(TIMETABLE_FILE, []),
      sections: readJSON(SECTIONS_FILE, []),
      sessions: readJSON(SESSIONS_FILE, []),
      faculty: readJSON(FACULTY_FILE, [])
    }
  });
});

// Start Server for local development
if (process.env.NODE_ENV !== "test" && !process.env.VERCEL) {
  app.listen(PORT, () => {
    console.log(`[API Server] Running at http://localhost:${PORT}`);
    console.log(`[API Server] Health: http://localhost:${PORT}/api/health`);
    console.log(`[API Server] Students: http://localhost:${PORT}/api/students`);
    console.log(`[API Server] Timetable: http://localhost:${PORT}/api/timetable`);
  });
}

export default app;
