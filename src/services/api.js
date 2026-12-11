import { DEFAULT_SETTINGS } from "../../data.js";
import { isHostedBrowserMode, localStore, syncLocalMirrors } from "./localStore.js";
import { isSupabaseConfigured } from "./supabaseClient.js";
import { supabaseStore } from "./supabaseStore.js";

const API_BASE = "/api";

export const FALLBACK_STUDENTS = [];
export { DEFAULT_SETTINGS };

async function apiRequest(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {})
    },
    ...options
  });

  const contentType = res.headers.get("content-type") || "";
  let json = {};
  if (contentType.includes("application/json")) {
    json = await res.json();
  }

  if (!res.ok) {
    const err = new Error(json?.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.payload = json;
    throw err;
  }

  return json;
}

/**
 * Storage router:
 * 1) Supabase PostgreSQL + Auth when configured via VITE_SUPABASE_URL & VITE_SUPABASE_ANON_KEY.
 * 2) Local Express JSON API on localhost with localStorage fallback if offline.
 * 3) Browser localStorage when hosted statically without Supabase.
 */
async function withBackendFallback(supabaseFn, remoteFn, localFn) {
  if (isSupabaseConfigured()) {
    return supabaseFn();
  }
  if (isHostedBrowserMode()) {
    return localFn();
  }
  try {
    return await remoteFn();
  } catch (err) {
    if (!err.status || err.status === 404 || err.status >= 500) {
      return localFn();
    }
    throw err;
  }
}

// --- Students API ---

export async function fetchStudents(params = {}) {
  return withBackendFallback(
    () => supabaseStore.fetchStudents(params),
    async () => {
      const qs = new URLSearchParams();
      if (params.section) qs.set("section", params.section);
      if (params.search) qs.set("search", params.search);
      const query = qs.toString() ? `?${qs.toString()}` : "";
      const json = await apiRequest(`/students${query}`);
      const data = json.data || [];
      if (!params.section && !params.search) syncLocalMirrors.students(data);
      return data;
    },
    () => localStore.fetchStudents(params)
  );
}

export async function fetchStudentsBySection(section) {
  return withBackendFallback(
    () => supabaseStore.fetchStudentsBySection(section),
    async () => {
      const json = await apiRequest(`/students/section/${encodeURIComponent(section)}`);
      return json.data || [];
    },
    () => localStore.fetchStudentsBySection(section)
  );
}

export async function createStudent(student) {
  return withBackendFallback(
    () => supabaseStore.createStudent(student),
    () =>
      apiRequest("/students", {
        method: "POST",
        body: JSON.stringify(student)
      }),
    () => localStore.createStudent(student)
  );
}

export async function updateStudent(id, student) {
  return withBackendFallback(
    () => supabaseStore.updateStudent(id, student),
    () =>
      apiRequest(`/students/${encodeURIComponent(id)}`, {
        method: "PUT",
        body: JSON.stringify(student)
      }),
    () => localStore.updateStudent(id, student)
  );
}

export async function deleteStudent(id) {
  return withBackendFallback(
    () => supabaseStore.deleteStudent(id),
    () =>
      apiRequest(`/students/${encodeURIComponent(id)}`, {
        method: "DELETE"
      }),
    () => localStore.deleteStudent(id)
  );
}

export async function clearAllStudents(rolls = []) {
  return withBackendFallback(
    () => supabaseStore.clearAllStudents(),
    async () => {
      const res = await apiRequest("/students", { method: "DELETE" });
      syncLocalMirrors.students([]);
      return res;
    },
    () => localStore.clearAllStudents(rolls)
  );
}

export async function bulkDeleteStudents(ids) {
  return withBackendFallback(
    () => supabaseStore.bulkDeleteStudents(ids),
    () =>
      apiRequest("/students/bulk-delete", {
        method: "POST",
        body: JSON.stringify({ ids })
      }),
    () => localStore.bulkDeleteStudents(ids)
  );
}

export async function bulkUpdateStudentSection(ids, section) {
  return withBackendFallback(
    () => supabaseStore.bulkUpdateStudentSection(ids, section),
    () =>
      apiRequest("/students/bulk-section", {
        method: "POST",
        body: JSON.stringify({ ids, section })
      }),
    () => localStore.bulkUpdateStudentSection(ids, section)
  );
}

export async function importStudentsBulk({ mode, targetSection, students }) {
  return withBackendFallback(
    () => supabaseStore.importStudentsBulk({ mode, targetSection, students }),
    async () => {
      const res = await apiRequest("/students/import", {
        method: "POST",
        body: JSON.stringify({ mode, targetSection, students })
      });
      if (Array.isArray(res?.data)) syncLocalMirrors.students(res.data);
      return res;
    },
    () => localStore.importStudentsBulk({ mode, targetSection, students })
  );
}

// --- Timetable API ---

export async function fetchTimetable(params = {}) {
  return withBackendFallback(
    () => supabaseStore.fetchTimetable(params),
    async () => {
      const qs = new URLSearchParams();
      if (params.section) qs.set("section", params.section);
      if (params.day) qs.set("day", params.day);
      const query = qs.toString() ? `?${qs.toString()}` : "";
      const json = await apiRequest(`/timetable${query}`);
      const data = json.data || [];
      if (!params.section && !params.day) syncLocalMirrors.timetable(data);
      return data;
    },
    () => localStore.fetchTimetable(params)
  );
}

export async function createTimetableEntry(entry) {
  return withBackendFallback(
    () => supabaseStore.createTimetableEntry(entry),
    () =>
      apiRequest("/timetable", {
        method: "POST",
        body: JSON.stringify(entry)
      }),
    () => localStore.createTimetableEntry(entry)
  );
}

export async function updateTimetableEntry(id, entry) {
  return withBackendFallback(
    () => supabaseStore.updateTimetableEntry(id, entry),
    () =>
      apiRequest(`/timetable/${encodeURIComponent(id)}`, {
        method: "PUT",
        body: JSON.stringify(entry)
      }),
    () => localStore.updateTimetableEntry(id, entry)
  );
}

export async function deleteTimetableEntry(id) {
  return withBackendFallback(
    () => supabaseStore.deleteTimetableEntry(id),
    () =>
      apiRequest(`/timetable/${encodeURIComponent(id)}`, {
        method: "DELETE"
      }),
    () => localStore.deleteTimetableEntry(id)
  );
}

export async function clearAllTimetable(ids = []) {
  return withBackendFallback(
    () => supabaseStore.clearAllTimetable(),
    async () => {
      const res = await apiRequest("/timetable", { method: "DELETE" });
      syncLocalMirrors.timetable([]);
      return res;
    },
    () => localStore.clearAllTimetable(ids)
  );
}

export async function importTimetableBulk({ mode, targetSection, entries }) {
  return withBackendFallback(
    () => supabaseStore.importTimetableBulk({ mode, targetSection, entries }),
    async () => {
      const res = await apiRequest("/timetable/import", {
        method: "POST",
        body: JSON.stringify({ mode, targetSection, entries })
      });
      if (Array.isArray(res?.data)) syncLocalMirrors.timetable(res.data);
      return res;
    },
    () => localStore.importTimetableBulk({ mode, targetSection, entries })
  );
}

// --- Sessions API ---

export async function fetchSessions() {
  return withBackendFallback(
    () => supabaseStore.fetchSessions(),
    async () => {
      const json = await apiRequest("/sessions");
      const data = json.data || [];
      syncLocalMirrors.sessions(data);
      return data;
    },
    () => localStore.fetchSessions()
  );
}

export async function saveSession(session) {
  return withBackendFallback(
    () => supabaseStore.saveSession(session),
    async () => {
      const json = await apiRequest("/sessions", {
        method: "POST",
        body: JSON.stringify(session)
      });
      const current = localStore.fetchSessions();
      const record = json.data || session;
      syncLocalMirrors.sessions([
        record,
        ...current.filter((s) => String(s.id) !== String(record.id))
      ].slice(0, 100));
      return json;
    },
    () => localStore.saveSession(session)
  );
}

export async function deleteSession(id) {
  return withBackendFallback(
    () => supabaseStore.deleteSession(id),
    async () => {
      const res = await apiRequest(`/sessions/${encodeURIComponent(id)}`, { method: "DELETE" });
      localStore.deleteSession(id);
      return res;
    },
    () => localStore.deleteSession(id)
  );
}

export async function clearAllSessions() {
  return withBackendFallback(
    () => supabaseStore.clearAllSessions(),
    async () => {
      const res = await apiRequest("/sessions", { method: "DELETE" });
      syncLocalMirrors.sessions([]);
      return res;
    },
    () => localStore.clearAllSessions()
  );
}

// --- Faculty Contacts API ---

export async function fetchFacultyContacts() {
  return withBackendFallback(
    () => supabaseStore.fetchFacultyContacts(),
    async () => {
      const json = await apiRequest("/faculty");
      const data = json.data || [];
      syncLocalMirrors.faculty(data);
      return data;
    },
    () => localStore.fetchFacultyContacts()
  );
}

export async function saveFacultyContacts(contacts) {
  return withBackendFallback(
    () => supabaseStore.saveFacultyContacts(contacts),
    async () => {
      const res = await apiRequest("/faculty", {
        method: "POST",
        body: JSON.stringify(contacts)
      });
      syncLocalMirrors.faculty(contacts);
      return res;
    },
    () => localStore.saveFacultyContacts(contacts)
  );
}

// --- Sections API ---

export async function fetchSections() {
  return withBackendFallback(
    () => supabaseStore.fetchSections(),
    async () => {
      const json = await apiRequest("/sections");
      const data = json.data || [];
      syncLocalMirrors.sections(data);
      return data;
    },
    () => localStore.fetchSections()
  );
}

export async function createSection({ name, description = "" }) {
  const cleanName = String(name || "").trim().replace(/\s+/g, " ");
  if (!cleanName) throw new Error("Section number is required.");

  return withBackendFallback(
    () => supabaseStore.createSection({ name: cleanName, description }),
    async () => {
      const res = await apiRequest("/sections", {
        method: "POST",
        body: JSON.stringify({ name: cleanName, description: description.trim() })
      });
      const current = localStore.fetchSections();
      if (!current.some((s) => s.name.toLowerCase() === cleanName.toLowerCase())) {
        syncLocalMirrors.sections([...current, res.data]);
      }
      return res;
    },
    () => localStore.createSection({ name: cleanName, description })
  );
}

export async function deleteSection(idOrName, { cascade = false } = {}) {
  return withBackendFallback(
    () => supabaseStore.deleteSection(idOrName, { cascade }),
    async () => {
      const res = await apiRequest(
        `/sections/${encodeURIComponent(idOrName)}?cascade=${cascade ? "true" : "false"}`,
        { method: "DELETE" }
      );
      localStore.deleteSection(idOrName, { cascade });
      return res;
    },
    () => localStore.deleteSection(idOrName, { cascade })
  );
}

// --- Backup API ---

export async function fetchBackupData() {
  return withBackendFallback(
    () => supabaseStore.fetchBackupData(),
    () => apiRequest("/backup"),
    () => localStore.fetchBackupData()
  );
}
