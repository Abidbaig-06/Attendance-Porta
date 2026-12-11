import { supabase } from "./supabaseClient.js";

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

function makeError(message, status = 400, payload = {}) {
  const err = new Error(message);
  err.status = status;
  err.payload = { success: false, error: message, ...payload };
  return err;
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
  return list.sort((a, b) => a.localeCompare(b));
}

function sortTimetableEntries(entries) {
  return [...entries].sort((a, b) => {
    const dayDiff = VALID_DAYS.indexOf(a.day) - VALID_DAYS.indexOf(b.day);
    if (dayDiff !== 0) return dayDiff;
    const startDiff = timeToMinutes(a.startTime) - timeToMinutes(b.startTime);
    if (startDiff !== 0) return startDiff;
    return normalizeSection(a.section).localeCompare(normalizeSection(b.section));
  });
}

function validateTimetableEntry(payload, existingId = null) {
  const day = normalizeDay(payload.day);
  if (!day) return { error: "Day must be between Monday and Saturday." };

  const startTime = normalizeTime(payload.startTime);
  const endTime = normalizeTime(payload.endTime);
  if (!startTime || !endTime) {
    return { error: "Start time and end time must be valid HH:MM times." };
  }
  if (timeToMinutes(endTime) <= timeToMinutes(startTime)) {
    return { error: "End time must be after start time." };
  }

  const subject = normalizeName(payload.subject);
  if (!subject) return { error: "Subject name is required." };

  const section = normalizeSection(payload.section);
  if (!section) return { error: "Section is required." };

  const classroom = normalizeName(payload.classroom || payload.room || "");
  if (!classroom) return { error: "Classroom / room is required." };

  return {
    entry: {
      id: existingId || payload.id || `tt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      day,
      startTime,
      endTime,
      subject,
      section,
      classroom,
      faculty: normalizeName(payload.faculty || ""),
      facultyPhone: String(payload.facultyPhone || payload.phone || "").trim(),
      period: String(payload.period || "").trim(),
      subjectKey: String(payload.subjectKey || "").trim(),
      color: pickSubjectColor(subject, payload.color)
    }
  };
}

function findTimetableConflict(entries, candidate, excludeId = null) {
  const candStart = timeToMinutes(candidate.startTime);
  const candEnd = timeToMinutes(candidate.endTime);
  const candSection = candidate.section.toLowerCase();

  for (const existing of entries) {
    if (excludeId && String(existing.id) === String(excludeId)) continue;
    if (existing.day !== candidate.day) continue;
    if (normalizeSection(existing.section).toLowerCase() !== candSection) continue;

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
  }
  return null;
}

async function requireUserId() {
  if (!supabase) throw makeError("Supabase is not configured.", 500);
  const { data, error } = await supabase.auth.getUser();
  if (error || !data?.user) {
    throw makeError("Please sign in to access your cloud database.", 401);
  }
  return data.user.id;
}

function assertNoDbError(error, fallbackMsg = "Database request failed") {
  if (!error) return;
  if (error.code === "23505") {
    throw makeError("Duplicate record already exists.", 409);
  }
  throw makeError(error.message || fallbackMsg, 400);
}

function mapStudentRow(row) {
  return {
    id: row.roll,
    roll: row.roll,
    name: row.name,
    section: row.section
  };
}

function mapTimetableRow(row) {
  return {
    id: row.id,
    day: row.day,
    startTime: row.start_time,
    endTime: row.end_time,
    subject: row.subject,
    section: row.section,
    classroom: row.classroom,
    faculty: row.faculty || "",
    facultyPhone: row.faculty_phone || "",
    period: row.period || "",
    subjectKey: row.subject_key || "",
    color: row.color || "#2563eb"
  };
}

function toDbTimetableRow(entry, userId) {
  return {
    id: entry.id,
    user_id: userId,
    day: entry.day,
    start_time: entry.startTime,
    end_time: entry.endTime,
    subject: entry.subject,
    section: entry.section,
    classroom: entry.classroom,
    faculty: entry.faculty || "",
    faculty_phone: entry.facultyPhone || "",
    period: entry.period || "",
    subject_key: entry.subjectKey || "",
    color: entry.color || "#2563eb"
  };
}

function mapSessionRow(row) {
  return {
    id: row.id,
    date: row.date,
    period: row.period || "",
    startTime: row.start_time || "",
    endTime: row.end_time || "",
    classroom: row.classroom || "",
    timetableEntryId: row.timetable_entry_id || null,
    subject: row.subject || "",
    section: row.section || "",
    facultyName: row.faculty_name || "",
    facultyPhone: row.faculty_phone || "",
    total: Number(row.total || 0),
    presentCount: Number(row.present_count || 0),
    absentCount: Number(row.absent_count || 0),
    percentage: String(row.percentage || "0.0"),
    absentRolls: Array.isArray(row.absent_rolls) ? row.absent_rolls : [],
    presentRolls: Array.isArray(row.present_rolls) ? row.present_rolls : [],
    attendance: row.attendance && typeof row.attendance === "object" ? row.attendance : {},
    timestamp: row.timestamp
  };
}

export const supabaseStore = {
  // --- Students ---
  async fetchStudents(params = {}) {
    const userId = await requireUserId();
    const { data, error } = await supabase
      .from("students")
      .select("roll, name, section")
      .eq("user_id", userId)
      .order("roll", { ascending: true });
    assertNoDbError(error, "Failed to load students");

    let list = (data || []).map(mapStudentRow);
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

  async fetchStudentsBySection(section) {
    return this.fetchStudents({ section });
  },

  async createStudent(payload) {
    const userId = await requireUserId();
    const roll = normalizeRoll(payload.roll);
    const name = normalizeName(payload.name).toUpperCase();
    const section = normalizeSection(payload.section || "");
    if (!roll || !name || !section) {
      throw makeError("Roll number, student name, and section are all required.", 400);
    }

    if (!payload.upsert) {
      const { data: existing } = await supabase
        .from("students")
        .select("roll")
        .eq("user_id", userId)
        .eq("roll", roll)
        .maybeSingle();
      if (existing) {
        throw makeError(`A student with roll number "${roll}" already exists.`, 409);
      }
      const { data, error } = await supabase
        .from("students")
        .insert({ user_id: userId, roll, name, section })
        .select("roll, name, section")
        .single();
      assertNoDbError(error, "Failed to add student");
      return { success: true, message: "Student added successfully", data: mapStudentRow(data) };
    }

    const { data: existingRow } = await supabase
      .from("students")
      .select("id")
      .eq("user_id", userId)
      .eq("roll", roll)
      .maybeSingle();

    if (existingRow) {
      const { data, error } = await supabase
        .from("students")
        .update({ name, section, updated_at: new Date().toISOString() })
        .eq("id", existingRow.id)
        .eq("user_id", userId)
        .select("roll, name, section")
        .single();
      assertNoDbError(error, "Failed to update student");
      return { success: true, message: "Student updated successfully", data: mapStudentRow(data) };
    }

    const { data, error } = await supabase
      .from("students")
      .insert({ user_id: userId, roll, name, section })
      .select("roll, name, section")
      .single();
    assertNoDbError(error, "Failed to add student");
    return { success: true, message: "Student added successfully", data: mapStudentRow(data) };
  },

  async updateStudent(id, payload) {
    const userId = await requireUserId();
    const targetKey = normalizeRoll(id);
    const roll = normalizeRoll(payload.roll);
    const name = normalizeName(payload.name).toUpperCase();
    const section = normalizeSection(payload.section);
    if (!roll || !name || !section) {
      throw makeError("Roll number, student name, and section are required.", 400);
    }

    if (roll !== targetKey) {
      const { data: conflict } = await supabase
        .from("students")
        .select("roll")
        .eq("user_id", userId)
        .eq("roll", roll)
        .maybeSingle();
      if (conflict) {
        throw makeError(`Another student with roll number "${roll}" already exists.`, 409);
      }
    }

    const { data, error } = await supabase
      .from("students")
      .update({ roll, name, section, updated_at: new Date().toISOString() })
      .eq("user_id", userId)
      .eq("roll", targetKey)
      .select("roll, name, section");
    assertNoDbError(error, "Failed to update student");
    if (!data || data.length === 0) throw makeError("Student not found.", 404);

    return { success: true, message: "Student updated successfully", data: mapStudentRow(data[0]) };
  },

  async deleteStudent(id) {
    const userId = await requireUserId();
    const targetKey = normalizeRoll(id);
    const { data, error } = await supabase
      .from("students")
      .delete()
      .eq("user_id", userId)
      .eq("roll", targetKey)
      .select("roll");
    assertNoDbError(error, "Failed to delete student");
    if (!data || data.length === 0) throw makeError("Student not found.", 404);
    return { success: true, message: "Student deleted successfully" };
  },

  async clearAllStudents() {
    const userId = await requireUserId();
    const { data, error } = await supabase
      .from("students")
      .delete()
      .eq("user_id", userId)
      .select("roll");
    assertNoDbError(error, "Failed to clear students");
    const removedCount = (data || []).length;
    return {
      success: true,
      removedCount,
      message: `Cleared all ${removedCount} student(s) from the database.`,
      data: []
    };
  },

  async bulkDeleteStudents(ids = []) {
    const userId = await requireUserId();
    const rolls = ids.map(normalizeRoll).filter(Boolean);
    if (rolls.length === 0) throw makeError("No student IDs provided.", 400);

    const { data, error } = await supabase
      .from("students")
      .delete()
      .eq("user_id", userId)
      .in("roll", rolls)
      .select("roll");
    assertNoDbError(error, "Failed to delete selected students");
    const remaining = await this.fetchStudents();
    return {
      success: true,
      message: `Deleted ${(data || []).length} student(s).`,
      removedCount: (data || []).length,
      data: remaining
    };
  },

  async bulkUpdateStudentSection(ids = [], newSection) {
    const userId = await requireUserId();
    const rolls = ids.map(normalizeRoll).filter(Boolean);
    const sec = normalizeSection(newSection);
    if (!rolls.length || !sec) {
      throw makeError("Student IDs and target section are required.", 400);
    }

    const { data, error } = await supabase
      .from("students")
      .update({ section: sec, updated_at: new Date().toISOString() })
      .eq("user_id", userId)
      .in("roll", rolls)
      .select("roll");
    assertNoDbError(error, "Failed to update sections");
    const updatedList = await this.fetchStudents();
    return {
      success: true,
      message: `Moved ${(data || []).length} student(s) to ${sec}.`,
      updatedCount: (data || []).length,
      data: updatedList
    };
  },

  async importStudentsBulk({ mode, targetSection, students: incoming = [] }) {
    const userId = await requireUserId();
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
      const name = normalizeName(row.name).toUpperCase();
      const section = normalizeSection(row.section || fallbackSec);
      if (!roll) throw makeError(`Row ${i + 1}: Missing roll number.`, 400);
      if (!name) throw makeError(`Row ${i + 1} (${roll}): Missing student name.`, 400);
      if (!section) throw makeError(`Row ${i + 1} (${roll}): Missing section.`, 400);
      if (seenRolls.has(roll)) {
        throw makeError(`Row ${i + 1}: Duplicate roll number "${roll}" in uploaded batch.`, 400);
      }
      seenRolls.add(roll);
      normalizedIncoming.push({ roll, name, section });
    }

    const existing = await this.fetchStudents();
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
      finalStudents = [...kept, ...normalizedIncoming].map((s) => ({
        user_id: userId,
        roll: s.roll,
        name: s.name,
        section: s.section
      }));
    } else {
      const mergedMap = new Map(existing.map((s) => [normalizeRoll(s.roll), { ...s }]));
      normalizedIncoming.forEach((student) => {
        if (mergedMap.has(student.roll)) updated += 1;
        else added += 1;
        mergedMap.set(student.roll, student);
      });
      finalStudents = Array.from(mergedMap.values()).map((s) => ({
        user_id: userId,
        roll: normalizeRoll(s.roll),
        name: normalizeName(s.name).toUpperCase(),
        section: normalizeSection(s.section)
      }));
    }

    const { error: delErr } = await supabase.from("students").delete().eq("user_id", userId);
    assertNoDbError(delErr, "Failed to update student roster");

    if (finalStudents.length > 0) {
      const { error: insErr } = await supabase.from("students").insert(finalStudents);
      assertNoDbError(insErr, "Failed to save imported students");
    }

    const saved = await this.fetchStudents();
    return {
      success: true,
      message:
        mode === "replace"
          ? `Replaced ${removed} student(s) with ${added} imported student(s).`
          : `Import complete: ${added} added, ${updated} updated.`,
      summary: { mode, added, updated, removed, total: saved.length },
      sections: getUniqueSections(saved),
      data: saved
    };
  },

  // --- Timetable ---
  async fetchTimetable(params = {}) {
    const userId = await requireUserId();
    const { data, error } = await supabase
      .from("timetable_entries")
      .select("*")
      .eq("user_id", userId);
    assertNoDbError(error, "Failed to load timetable");

    let entries = sortTimetableEntries((data || []).map(mapTimetableRow));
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

  async createTimetableEntry(payload) {
    const userId = await requireUserId();
    const { error: valErr, entry } = validateTimetableEntry(payload || {});
    if (valErr) throw makeError(valErr, 400);

    const existing = await this.fetchTimetable();
    const conflict = findTimetableConflict(existing, entry);
    if (conflict) throw makeError(conflict, 409);

    const { error } = await supabase
      .from("timetable_entries")
      .insert(toDbTimetableRow(entry, userId));
    assertNoDbError(error, "Failed to add timetable entry");

    const updated = sortTimetableEntries([...existing, entry]);
    return {
      success: true,
      message: "Timetable entry added successfully",
      data: entry,
      sections: getUniqueSections(updated)
    };
  },

  async updateTimetableEntry(id, payload) {
    const userId = await requireUserId();
    const targetId = String(id || "");
    const existing = await this.fetchTimetable();
    if (!existing.some((e) => String(e.id) === targetId)) {
      throw makeError("Timetable entry not found.", 404);
    }

    const { error: valErr, entry } = validateTimetableEntry(payload || {}, targetId);
    if (valErr) throw makeError(valErr, 400);

    const conflict = findTimetableConflict(existing, entry, targetId);
    if (conflict) throw makeError(conflict, 409);

    const dbRow = toDbTimetableRow(entry, userId);
    delete dbRow.id;
    delete dbRow.user_id;

    const { error } = await supabase
      .from("timetable_entries")
      .update(dbRow)
      .eq("user_id", userId)
      .eq("id", targetId);
    assertNoDbError(error, "Failed to update timetable entry");

    const updated = await this.fetchTimetable();
    return {
      success: true,
      message: "Timetable entry updated successfully",
      data: entry,
      sections: getUniqueSections(updated)
    };
  },

  async deleteTimetableEntry(id) {
    const userId = await requireUserId();
    const targetId = String(id || "");
    const { data, error } = await supabase
      .from("timetable_entries")
      .delete()
      .eq("user_id", userId)
      .eq("id", targetId)
      .select("id");
    assertNoDbError(error, "Failed to delete timetable entry");
    if (!data || data.length === 0) throw makeError("Timetable entry not found.", 404);

    const remaining = await this.fetchTimetable();
    return { success: true, message: "Timetable entry deleted successfully", data: remaining };
  },

  async clearAllTimetable() {
    const userId = await requireUserId();
    const { data, error } = await supabase
      .from("timetable_entries")
      .delete()
      .eq("user_id", userId)
      .select("id");
    assertNoDbError(error, "Failed to clear timetable");
    const removedCount = (data || []).length;
    return {
      success: true,
      removedCount,
      message: `Cleared all ${removedCount} timetable session(s).`,
      data: []
    };
  },

  async importTimetableBulk({ mode, targetSection, entries: incoming = [] }) {
    const userId = await requireUserId();
    if (!Array.isArray(incoming) || incoming.length === 0) {
      throw makeError("No valid timetable entries provided.", 400);
    }

    const validated = [];
    for (let i = 0; i < incoming.length; i += 1) {
      const { error, entry } = validateTimetableEntry({
        ...incoming[i],
        section:
          incoming[i].section || (targetSection && targetSection !== "ALL" ? targetSection : "")
      });
      if (error) throw makeError(`Row ${i + 1}: ${error}`, 400);
      const internalConflict = findTimetableConflict(validated, entry);
      if (internalConflict) throw makeError(`Row ${i + 1}: ${internalConflict}`, 409);
      validated.push(entry);
    }

    const existing = await this.fetchTimetable();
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

    const { error: delErr } = await supabase
      .from("timetable_entries")
      .delete()
      .eq("user_id", userId);
    assertNoDbError(delErr, "Failed to update timetable");

    if (finalEntries.length > 0) {
      const { error: insErr } = await supabase
        .from("timetable_entries")
        .insert(finalEntries.map((entry) => toDbTimetableRow(entry, userId)));
      assertNoDbError(insErr, "Failed to save imported timetable");
    }

    return {
      success: true,
      message:
        mode === "replace"
          ? `Replaced timetable with ${added} entries.`
          : `Timetable imported: ${added} added, ${updatedCount} updated.`,
      summary: { added, updated: updatedCount, total: finalEntries.length },
      sections: getUniqueSections(finalEntries),
      data: finalEntries
    };
  },

  // --- Attendance Sessions ---
  async fetchSessions() {
    const userId = await requireUserId();
    const { data, error } = await supabase
      .from("attendance_sessions")
      .select("*")
      .eq("user_id", userId)
      .order("timestamp", { ascending: false });
    assertNoDbError(error, "Failed to load attendance history");
    return (data || []).map(mapSessionRow);
  },

  async saveSession(sessionData) {
    const userId = await requireUserId();
    if (!sessionData || !sessionData.date || !sessionData.attendance) {
      throw makeError("Missing required attendance session payload", 400);
    }

    const sessions = await this.fetchSessions();
    const sessionId = sessionData.id || `session_${Date.now()}`;
    const existing = sessions.find((s) => String(s.id) === String(sessionId));

    if (!existing && !sessionData.allowDuplicate) {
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
          { duplicateSessionId: duplicate.id }
        );
      }
    }

    const timestamp = sessionData.timestamp || new Date().toISOString();
    const dbRecord = {
      id: sessionId,
      user_id: userId,
      date: sessionData.date,
      period: String(sessionData.period || ""),
      start_time: String(sessionData.startTime || ""),
      end_time: String(sessionData.endTime || ""),
      classroom: String(sessionData.classroom || ""),
      timetable_entry_id: sessionData.timetableEntryId || null,
      subject: String(sessionData.subject || ""),
      section: String(sessionData.section || ""),
      faculty_name: String(sessionData.facultyName || ""),
      faculty_phone: String(sessionData.facultyPhone || ""),
      total: Number(sessionData.total || 0),
      present_count: Number(sessionData.presentCount || 0),
      absent_count: Number(sessionData.absentCount || 0),
      percentage: String(sessionData.percentage || "0.0"),
      absent_rolls: Array.isArray(sessionData.absentRolls) ? sessionData.absentRolls : [],
      present_rolls: Array.isArray(sessionData.presentRolls) ? sessionData.presentRolls : [],
      attendance: sessionData.attendance || {},
      timestamp
    };

    const { data, error } = await supabase
      .from("attendance_sessions")
      .upsert(dbRecord, { onConflict: "id" })
      .select("*")
      .single();
    assertNoDbError(error, "Failed to save attendance session");

    return { success: true, data: mapSessionRow(data) };
  },

  async deleteSession(id) {
    const userId = await requireUserId();
    const { error } = await supabase
      .from("attendance_sessions")
      .delete()
      .eq("user_id", userId)
      .eq("id", String(id || ""));
    assertNoDbError(error, "Failed to delete attendance session");
    return { success: true };
  },

  async clearAllSessions() {
    const userId = await requireUserId();
    const { data, error } = await supabase
      .from("attendance_sessions")
      .delete()
      .eq("user_id", userId)
      .select("id");
    assertNoDbError(error, "Failed to clear attendance history");
    const removedCount = (data || []).length;
    return {
      success: true,
      removedCount,
      message: `Cleared all ${removedCount} attendance session(s) from history.`,
      data: []
    };
  },

  // --- Faculty Contacts ---
  async fetchFacultyContacts() {
    const userId = await requireUserId();
    const { data, error } = await supabase
      .from("faculty_contacts")
      .select("id, name, phone")
      .eq("user_id", userId)
      .order("created_at", { ascending: true });
    assertNoDbError(error, "Failed to load faculty contacts");
    return (data || []).map((r) => ({ id: r.id, name: r.name, phone: r.phone }));
  },

  async saveFacultyContacts(contacts) {
    const userId = await requireUserId();
    const list = Array.isArray(contacts) ? contacts : [];

    const { error: delErr } = await supabase
      .from("faculty_contacts")
      .delete()
      .eq("user_id", userId);
    assertNoDbError(delErr, "Failed to update faculty contacts");

    if (list.length > 0) {
      const rows = list.map((c, idx) => ({
        id: String(c.id || `faculty_${Date.now()}_${idx}`),
        user_id: userId,
        name: String(c.name || "").trim(),
        phone: String(c.phone || "").trim()
      }));
      const { error: insErr } = await supabase.from("faculty_contacts").insert(rows);
      assertNoDbError(insErr, "Failed to save faculty contacts");
    }

    return { success: true, data: list };
  },

  // --- Sections ---
  async fetchSections() {
    const userId = await requireUserId();
    const { data, error } = await supabase
      .from("sections")
      .select("id, name, description, created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: true });
    assertNoDbError(error, "Failed to load sections");
    return (data || []).map((s) => ({
      id: s.id,
      name: s.name,
      description: s.description || "",
      createdAt: s.created_at
    }));
  },

  async createSection({ name, description = "" }) {
    const userId = await requireUserId();
    const cleanName = normalizeSection(name);
    if (!cleanName) throw makeError("Section number is required.", 400);

    const existing = await this.fetchSections();
    if (existing.some((s) => s.name.toLowerCase() === cleanName.toLowerCase())) {
      throw makeError(`Section "${cleanName}" already exists.`, 409);
    }

    const newSec = {
      id: `sec_${Date.now()}`,
      user_id: userId,
      name: cleanName,
      description: String(description || "").trim(),
      created_at: new Date().toISOString()
    };

    const { data, error } = await supabase
      .from("sections")
      .insert(newSec)
      .select("id, name, description, created_at")
      .single();
    assertNoDbError(error, "Failed to create section");

    return {
      success: true,
      data: {
        id: data.id,
        name: data.name,
        description: data.description || "",
        createdAt: data.created_at
      }
    };
  },

  async deleteSection(idOrName, { cascade = false } = {}) {
    const userId = await requireUserId();
    const current = await this.fetchSections();
    const target = current.find(
      (s) =>
        String(s.id) === String(idOrName) ||
        s.name.toLowerCase() === String(idOrName).toLowerCase()
    );
    const targetName = target ? target.name : String(idOrName);

    if (target) {
      const { error } = await supabase
        .from("sections")
        .delete()
        .eq("user_id", userId)
        .eq("id", target.id);
      assertNoDbError(error, "Failed to delete section");
    }

    if (cascade && targetName) {
      const targetLower = targetName.toLowerCase();
      const [students, timetable] = await Promise.all([
        this.fetchStudents(),
        this.fetchTimetable()
      ]);

      const matchingRolls = students
        .filter((s) => normalizeSection(s.section).toLowerCase() === targetLower)
        .map((s) => s.roll);
      if (matchingRolls.length > 0) {
        await supabase.from("students").delete().eq("user_id", userId).in("roll", matchingRolls);
      }

      const matchingTtIds = timetable
        .filter((t) => normalizeSection(t.section).toLowerCase() === targetLower)
        .map((t) => t.id);
      if (matchingTtIds.length > 0) {
        await supabase
          .from("timetable_entries")
          .delete()
          .eq("user_id", userId)
          .in("id", matchingTtIds);
      }
    }

    const next = await this.fetchSections();
    return { success: true, message: `Section "${targetName}" deleted.`, data: next };
  },

  // --- Full Backup ---
  async fetchBackupData() {
    const [students, timetable, sections, sessions, faculty] = await Promise.all([
      this.fetchStudents(),
      this.fetchTimetable(),
      this.fetchSections(),
      this.fetchSessions(),
      this.fetchFacultyContacts()
    ]);

    return {
      success: true,
      exportedAt: new Date().toISOString(),
      version: "2.2.0-supabase",
      students,
      timetable,
      sections,
      sessions,
      faculty
    };
  }
};
