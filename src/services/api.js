import { DEFAULT_SETTINGS } from "../../data.js";
import { isHostedBrowserMode, localStore, syncLocalMirrors } from "./localStore.js";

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
 * Runs against Express on localhost and uses browser-local storage automatically on hosted sites
 * (Vercel/GitHub Pages/PWA offline) or whenever the local backend server is offline.
 */
async function withBackendFallback(remoteFn, localFn) {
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
    async () => {
      const json = await apiRequest(`/students/section/${encodeURIComponent(section)}`);
      return json.data || [];
    },
    () => localStore.fetchStudentsBySection(section)
  );
}

export async function createStudent(student) {
  return withBackendFallback(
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
    () =>
      apiRequest(`/students/${encodeURIComponent(id)}`, {
        method: "DELETE"
      }),
    () => localStore.deleteStudent(id)
  );
}

export async function clearAllStudents(rolls = []) {
  return withBackendFallback(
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
    () =>
      apiRequest(`/timetable/${encodeURIComponent(id)}`, {
        method: "DELETE"
      }),
    () => localStore.deleteTimetableEntry(id)
  );
}

export async function clearAllTimetable(ids = []) {
  return withBackendFallback(
    async () => {
      const res = await apiRequest("/timetable", { method: "DELETE" });
      syncLocalMirrors.timetable([]);
      return res;
    },
    () => localStore.clearAllTimetable(ids)
  );
}

export async function importTimetableBulk({ mode, targetSection, entries, meta }) {
  return withBackendFallback(
    async () => {
      const res = await apiRequest("/timetable/import", {
        method: "POST",
        body: JSON.stringify({ mode, targetSection, entries, meta })
      });
      if (Array.isArray(res?.data)) syncLocalMirrors.timetable(res.data);
      if (res?.meta) syncLocalMirrors.timetableMeta(res.meta);
      return res;
    },
    () => localStore.importTimetableBulk({ mode, targetSection, entries, meta })
  );
}

// --- Microsoft SharePoint Timetable Sync API ---

export async function fetchMicrosoftStatus() {
  return withBackendFallback(
    async () => {
      const json = await apiRequest("/microsoft/status");
      return json.data || {};
    },
    () => ({
      configured: false,
      authenticated: false,
      offlineMode: true
    })
  );
}

export async function getMicrosoftLoginUrl() {
  return apiRequest("/microsoft/auth/login?format=json");
}

export async function logoutMicrosoft() {
  return apiRequest("/microsoft/auth/logout", { method: "POST" });
}

export async function fetchSharePointTimetableStatus() {
  return withBackendFallback(
    async () => {
      const json = await apiRequest("/sharepoint/timetable/status");
      if (json?.meta) syncLocalMirrors.timetableMeta(json.meta);
      return json;
    },
    () => ({
      success: true,
      meta: localStore.getTimetableMeta(),
      auth: { configured: false, authenticated: false, offlineMode: true },
      entriesCount: localStore.fetchTimetable().length
    })
  );
}

export async function syncSharePointTimetable({ shareUrl, force = false } = {}) {
  try {
    const res = await apiRequest("/sharepoint/timetable/sync", {
      method: "POST",
      body: JSON.stringify({ shareUrl, force })
    });
    if (Array.isArray(res?.data)) syncLocalMirrors.timetable(res.data);
    if (res?.meta) syncLocalMirrors.timetableMeta(res.meta);
    return res;
  } catch (err) {
    // Graceful fallback: preserve & return last successfully synchronized timetable on any failure
    const cachedData =
      Array.isArray(err?.payload?.data) && err.payload.data.length > 0
        ? err.payload.data
        : localStore.fetchTimetable();
    const cachedMeta = err?.payload?.meta || localStore.getTimetableMeta();
    return {
      success: false,
      code: err?.payload?.code || "SHAREPOINT_SYNC_FAILED",
      error: err.message || "SharePoint sync unavailable. Showing cached timetable.",
      cachedAvailable: cachedData.length > 0,
      meta: cachedMeta,
      data: cachedData
    };
  }
}

// --- Sessions API ---

export async function fetchSessions() {
  return withBackendFallback(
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
    () => apiRequest("/backup"),
    () => localStore.fetchBackupData()
  );
}
