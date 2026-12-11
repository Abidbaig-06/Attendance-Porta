import React, { useState, useEffect, useRef, useMemo } from "react";
import Header from "./components/Header";
import SessionBar from "./components/SessionBar";
import Toolbar from "./components/Toolbar";
import MatrixView from "./components/views/MatrixView";
import CardGridView from "./components/views/CardGridView";
import TableView from "./components/views/TableView";
import SubmissionSummary from "./components/SubmissionSummary";
import QuickKeyModal from "./components/QuickKeyModal";
import FacultyWhatsAppModal from "./components/FacultyWhatsAppModal";
import TimetableModal from "./components/TimetableModal";
import TimetableView from "./components/management/TimetableView";
import StudentsView from "./components/management/StudentsView";
import SectionsView from "./components/management/SectionsView";
import HistoryView from "./components/management/HistoryView";
import ConfirmDialog from "./components/ConfirmDialog";
import SetupEntryPage from "./components/SetupEntryPage";
import AuthPage from "./components/AuthPage";
import Toast from "./components/Toast";
import { isSupabaseConfigured, supabase } from "./services/supabaseClient";
import { sound } from "./utils/sound";
import {
  fetchStudents,
  fetchTimetable,
  fetchSections,
  fetchSessions,
  saveSession,
  deleteSession,
  clearAllSessions,
  fetchFacultyContacts,
  saveFacultyContacts
} from "./services/api";
import { DEFAULT_SETTINGS } from "../data.js";
import { generateWhatsAppMessage, openWhatsAppChat } from "./utils/whatsapp";
import { getDayNameFromDate, getDynamicSessionsForDate } from "./data/timetable";
import { VALID_DAYS, stripSubjectSessionType } from "./utils/excel";

function getTodayDateString() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getDateForWeekday(baseDateStr, targetDayName) {
  if (getDayNameFromDate(baseDateStr) === targetDayName) return baseDateStr;
  const targetIdx = VALID_DAYS.indexOf(targetDayName);
  if (targetIdx < 0) return baseDateStr;
  const targetJsDay = targetIdx + 1; // Monday=1..Saturday=6
  const parts = String(baseDateStr).split("-");
  const base =
    parts.length === 3
      ? new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]))
      : new Date();
  const diff = targetJsDay - base.getDay();
  base.setDate(base.getDate() + diff);
  const y = base.getFullYear();
  const m = String(base.getMonth() + 1).padStart(2, "0");
  const d = String(base.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function buildPresentAttendanceMap(studentList) {
  const map = {};
  studentList.forEach((s) => {
    map[s.roll] = "present";
  });
  return map;
}

export default function App() {
  const isCloudDb = isSupabaseConfigured();
  const [authChecked, setAuthChecked] = useState(!isCloudDb);
  const [authUser, setAuthUser] = useState(null);

  const [activeTab, setActiveTab] = useState("dashboard"); // 'dashboard' | 'timetable' | 'students' | 'history'
  const [isInitialLoading, setIsInitialLoading] = useState(true);
  const [needsFirstTimeSetup, setNeedsFirstTimeSetup] = useState(false);

  const [allStudents, setAllStudents] = useState([]);
  const [timetable, setTimetable] = useState([]);
  const [savedSections, setSavedSections] = useState([]);
  const [timetableUploadPresetSection, setTimetableUploadPresetSection] = useState(null);
  const [studentUploadPresetSection, setStudentUploadPresetSection] = useState(null);
  const [settings] = useState({
    ...DEFAULT_SETTINGS,
    institution: "Faculty Attendance Portal",
    semester: "Local Persistent Storage",
    section: ""
  });

  const [date, setDate] = useState(getTodayDateString);
  const [selectedTimetableId, setSelectedTimetableId] = useState("");
  const [period, setPeriod] = useState("1");
  const [startTime, setStartTime] = useState("");
  const [endTime, setEndTime] = useState("");
  const [classroom, setClassroom] = useState("");
  const [subject, setSubject] = useState("");
  const [section, setSection] = useState("");

  const [loadedSnapshotStudents, setLoadedSnapshotStudents] = useState(null);
  const [activeSessionId, setActiveSessionId] = useState(null);

  const [attendance, setAttendance] = useState({});

  // Faculty WhatsApp Contacts State
  const [facultyContacts, setFacultyContacts] = useState(() => {
    const saved = localStorage.getItem("faculty_whatsapp_contacts_v3");
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch (e) { }
    }
    return [];
  });

  const [selectedFacultyId, setSelectedFacultyId] = useState(() => {
    return localStorage.getItem("selected_faculty_id") || "custom";
  });

  const [customFacultyPhone, setCustomFacultyPhone] = useState(() => {
    return localStorage.getItem("custom_faculty_phone") || "";
  });

  const [autoSendWhatsApp, setAutoSendWhatsApp] = useState(() => {
    const saved = localStorage.getItem("auto_send_whatsapp");
    return saved !== null ? saved === "true" : true;
  });

  const [showFacultyModal, setShowFacultyModal] = useState(false);
  const [showTimetableModal, setShowTimetableModal] = useState(false);
  const [showQuickKeyModal, setShowQuickKeyModal] = useState(false);
  const [duplicateConfirm, setDuplicateConfirm] = useState(null);

  const activeFaculty =
    selectedFacultyId === "custom"
      ? { id: "custom", name: "Faculty Contact", phone: customFacultyPhone }
      : facultyContacts.find((c) => c.id === selectedFacultyId) || {
        id: "custom",
        name: "Faculty Contact",
        phone: customFacultyPhone
      };

  const [viewMode, setViewMode] = useState("matrix");
  const [filterMode, setFilterMode] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");

  const [soundEnabled, setSoundEnabled] = useState(sound.enabled);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [historySessions, setHistorySessions] = useState([]);
  const [toasts, setToasts] = useState([]);
  const [installPrompt, setInstallPrompt] = useState(null);

  useEffect(() => {
    const handleBeforeInstallPrompt = (event) => {
      event.preventDefault();
      setInstallPrompt(event);
    };
    const handleAppInstalled = () => {
      setInstallPrompt(null);
    };
    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, []);

  const handleInstallApp = async () => {
    if (!installPrompt) return;
    installPrompt.prompt();
    try {
      await installPrompt.userChoice;
    } catch { }
    setInstallPrompt(null);
  };

  const summaryRef = useRef(null);
  const stickyInputRef = useRef(null);
  const [stickyInput, setStickyInput] = useState("");

  const showToast = (message, type = "info") => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  };

  const dismissToast = (id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  // All unique sections across saved sections, student DB, and timetable
  const availableSections = useMemo(() => {
    const seen = new Map();
    const addSec = (val) => {
      const clean = String(val || "").trim();
      if (clean && !seen.has(clean.toLowerCase())) {
        seen.set(clean.toLowerCase(), clean);
      }
    };
    savedSections.forEach((sec) => addSec(sec.name));
    allStudents.forEach((s) => addSec(s.section));
    timetable.forEach((t) => addSec(t.section));
    return Array.from(seen.values()).sort((a, b) => a.localeCompare(b));
  }, [savedSections, allStudents, timetable]);

  // Active students shown on the Attendance Dashboard
  const dashboardStudents = useMemo(() => {
    if (loadedSnapshotStudents) {
      return loadedSnapshotStudents;
    }
    if (!section || section === "ALL") {
      return allStudents;
    }
    const targetLower = section.trim().toLowerCase();
    return allStudents.filter(
      (s) => s.section && s.section.trim().toLowerCase() === targetLower
    );
  }, [allStudents, section, loadedSnapshotStudents]);

  // Keep attendance map synchronized whenever dashboardStudents changes
  useEffect(() => {
    setAttendance((prev) => {
      const next = {};
      dashboardStudents.forEach((s) => {
        next[s.roll] = prev[s.roll] || "present";
      });
      return next;
    });
  }, [dashboardStudents]);

  // Apply a timetable entry to the Attendance Dashboard
  const applyTimetableEntry = (
    entry,
    rosterSource = allStudents,
    silent = false,
    periodNumOverride = null,
    ttSource = timetable
  ) => {
    setLoadedSnapshotStudents(null);
    setActiveSessionId(null);
    setIsSubmitted(false);

    if (!entry) {
      setSelectedTimetableId("");
      setStartTime("");
      setEndTime("");
      setClassroom("");
      return;
    }

    const cleanSubject = stripSubjectSessionType(entry.subject);
    setSelectedTimetableId(entry.id);
    setSubject(cleanSubject);
    setStartTime(entry.startTime || "");
    setEndTime(entry.endTime || "");
    setClassroom(entry.classroom || "");

    // Resolve clean Period number (1, 2, 3, 4, 5...)
    let resolvedPeriod = periodNumOverride ? String(periodNumOverride) : "";
    if (!resolvedPeriod) {
      const sameDayList = ttSource
        .filter(
          (t) =>
            t.day === entry.day &&
            String(t.section || "").trim().toLowerCase() ===
            String(entry.section || "").trim().toLowerCase()
        )
        .sort((a, b) => String(a.startTime || "").localeCompare(String(b.startTime || "")));
      const idx = sameDayList.findIndex((t) => String(t.id) === String(entry.id));
      resolvedPeriod = idx >= 0 ? String(idx + 1) : String(entry.period || "1");
    }
    setPeriod(resolvedPeriod);

    const targetLower = String(entry.section || "").trim().toLowerCase();
    const sectionRoster = rosterSource.filter(
      (s) => s.section && s.section.trim().toLowerCase() === targetLower
    );
    const currentRoster = rosterSource.filter(
      (s) => s.section && s.section.trim().toLowerCase() === String(section || "").trim().toLowerCase()
    );

    let activeSecLabel = entry.section;
    let activeRoster = sectionRoster;
    if (sectionRoster.length > 0) {
      setSection(entry.section);
      setAttendance(buildPresentAttendanceMap(sectionRoster));
    } else if (currentRoster.length > 0) {
      // Keep current section's students loaded if timetable uses a different section label
      activeSecLabel = section;
      activeRoster = currentRoster;
    } else if (rosterSource.length > 0) {
      // Fallback to first section that actually has students in the DB
      const fallbackSec = rosterSource[0].section || entry.section;
      const fallbackRoster = rosterSource.filter(
        (s) => s.section && s.section.trim().toLowerCase() === String(fallbackSec).trim().toLowerCase()
      );
      setSection(fallbackSec);
      setAttendance(buildPresentAttendanceMap(fallbackRoster));
      activeSecLabel = fallbackSec;
      activeRoster = fallbackRoster;
    } else {
      setSection(entry.section);
      setAttendance({});
    }

    if (entry.facultyPhone || entry.faculty) {
      const matched = facultyContacts.find(
        (f) =>
          (entry.facultyPhone && f.phone === entry.facultyPhone) ||
          (entry.faculty && f.name.toLowerCase().includes(entry.faculty.toLowerCase()))
      );
      if (matched) {
        setSelectedFacultyId(matched.id);
        localStorage.setItem("selected_faculty_id", matched.id);
      } else if (entry.facultyPhone) {
        setSelectedFacultyId("custom");
        setCustomFacultyPhone(entry.facultyPhone);
      }
    }

    if (!silent) {
      showToast(
        `📅 Period ${resolvedPeriod}: ${cleanSubject} (${activeSecLabel} • ${activeRoster.length} students)`,
        "info"
      );
    }
  };

  const refreshSections = async (cascadeRefresh = false, wasDelete = false) => {
    const secs = await fetchSections();
    const nextSecs = Array.isArray(secs) ? secs : [];
    setSavedSections(nextSecs);

    let nextRoster = allStudents;
    let nextTt = timetable;
    if (cascadeRefresh) {
      const [r, t] = await Promise.all([refreshStudents(), refreshTimetable()]);
      nextRoster = r;
      nextTt = t;
    }

    if (
      nextSecs.length === 0 &&
      (wasDelete || (nextRoster.length === 0 && nextTt.length === 0))
    ) {
      try {
        localStorage.removeItem("portal_setup_completed");
      } catch (e) {}
      setSection("");
      setSubject("");
      setSelectedTimetableId("");
      setStartTime("");
      setEndTime("");
      setClassroom("");
      setAttendance({});
      setNeedsFirstTimeSetup(true);
      return nextSecs;
    }

    if (nextSecs.length > 0 && nextRoster.length === 0 && nextTt.length === 0) {
      const currentExists = nextSecs.some(
        (s) => String(s.name).trim().toLowerCase() === String(section || "").trim().toLowerCase()
      );
      if (!currentExists) {
        setSection(nextSecs[0].name);
      }
    }
    return nextSecs;
  };

  const refreshStudents = async () => {
    const roster = await fetchStudents();
    if (Array.isArray(roster)) {
      setAllStudents(roster);
    }
    return roster || [];
  };

  const refreshTimetable = async (preferredSection = null) => {
    const entries = await fetchTimetable();
    if (Array.isArray(entries)) {
      setTimetable(entries);
      const targetSec = preferredSection || section || "all";
      const daySessions = getDynamicSessionsForDate(entries, date, targetSec);
      const fallbackSessions =
        daySessions.length > 0 ? daySessions : getDynamicSessionsForDate(entries, date, "all");
      if (fallbackSessions.length > 0) {
        const cleanNum = parseInt(String(period || "1").split(/[^0-9]/)[0], 10);
        const matchIdx =
          cleanNum >= 1 && cleanNum <= fallbackSessions.length ? cleanNum - 1 : 0;
        applyTimetableEntry(
          fallbackSessions[matchIdx],
          allStudents,
          true,
          String(matchIdx + 1),
          entries
        );
      } else {
        if (preferredSection) setSection(preferredSection);
        setSelectedTimetableId("");
        setStartTime("");
        setEndTime("");
        setClassroom("");
      }
      if (preferredSection) {
        const secs = await fetchSections();
        if (Array.isArray(secs)) setSavedSections(secs);
      }
    }
    return entries || [];
  };

  // Supabase Auth session subscription when Cloud DB is enabled
  useEffect(() => {
    if (!isCloudDb || !supabase) return undefined;

    let mounted = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      setAuthUser(data?.session?.user || null);
      setAuthChecked(true);
      if (!data?.session?.user) {
        setIsInitialLoading(false);
      }
    });

    const { data: subscription } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return;
      const nextUser = nextSession?.user || null;
      setAuthUser(nextUser);
      setAuthChecked(true);
      if (!nextUser) {
        setAllStudents([]);
        setTimetable([]);
        setSavedSections([]);
        setHistorySessions([]);
        setFacultyContacts([]);
        setSection("");
        setSubject("");
        setSelectedTimetableId("");
        setStartTime("");
        setEndTime("");
        setClassroom("");
        setAttendance({});
        setNeedsFirstTimeSetup(false);
        setIsInitialLoading(false);
      }
    });

    return () => {
      mounted = false;
      subscription?.subscription?.unsubscribe();
    };
  }, [isCloudDb]);

  const handleSignOut = async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
    showToast("Signed out safely.", "info");
  };

  // Initial startup load (re-runs whenever authenticated user changes in Cloud DB mode)
  useEffect(() => {
    if (!authChecked) return;
    if (isCloudDb && !authUser) {
      setIsInitialLoading(false);
      return;
    }

    let cancelled = false;
    async function loadInitialData() {
      setIsInitialLoading(true);
      try {
        const [roster, ttEntries, secs, sessions] = await Promise.all([
          fetchStudents(),
          fetchTimetable(),
          fetchSections(),
          fetchSessions()
        ]);
        if (cancelled) return;

        const resolvedRoster = Array.isArray(roster) ? roster : [];
        const resolvedTimetable = Array.isArray(ttEntries) ? ttEntries : [];
        const resolvedSections = Array.isArray(secs) ? secs : [];

        setAllStudents(resolvedRoster);
        setTimetable(resolvedTimetable);
        setSavedSections(resolvedSections);
        setHistorySessions(Array.isArray(sessions) ? sessions : []);

        try {
          const customFaculty = await fetchFacultyContacts();
          if (!cancelled && Array.isArray(customFaculty)) {
            setFacultyContacts(customFaculty);
            if (!isCloudDb) {
              localStorage.setItem("faculty_whatsapp_contacts_v3", JSON.stringify(customFaculty));
            }
          }
        } catch (err) {
          console.warn("Could not fetch faculty contacts:", err);
        }

        // Auto-select today's Period 1 if scheduled
        const todayStr = getTodayDateString();
        const todaySessions = getDynamicSessionsForDate(resolvedTimetable, todayStr, "all");
        if (todaySessions.length > 0) {
          applyTimetableEntry(todaySessions[0], resolvedRoster, true, "1", resolvedTimetable);
        } else if (resolvedRoster.length > 0) {
          const firstSection = resolvedRoster[0].section || "CSE - Sec 1";
          setSection(firstSection);
          const secRoster = resolvedRoster.filter((s) => s.section === firstSection);
          setAttendance(buildPresentAttendanceMap(secRoster));
        } else if (resolvedSections.length > 0) {
          setSection(resolvedSections[0].name);
        }

        const hasAnyData =
          resolvedRoster.length > 0 ||
          resolvedTimetable.length > 0 ||
          resolvedSections.length > 0;

        if (!hasAnyData) {
          try {
            localStorage.removeItem("portal_setup_completed");
          } catch (e) {}
          setNeedsFirstTimeSetup(true);
        } else {
          setNeedsFirstTimeSetup(false);
          try {
            localStorage.setItem("portal_setup_completed", "true");
          } catch (e) {}
          showToast(
            `Ready: ${resolvedRoster.length} students & ${resolvedTimetable.length} timetable sessions loaded`,
            "info"
          );
        }
      } catch (err) {
        if (!cancelled) {
          showToast(err.message || "Could not load portal data.", "error");
        }
      } finally {
        if (!cancelled) {
          setIsInitialLoading(false);
        }
      }
    }
    loadInitialData();
    return () => {
      cancelled = true;
    };
  }, [authChecked, isCloudDb, authUser?.id]);

  const handleSetupComplete = async (createdSection) => {
    const [roster, ttEntries, secs] = await Promise.all([
      fetchStudents(),
      fetchTimetable(),
      fetchSections()
    ]);

    const resolvedRoster = Array.isArray(roster) ? roster : [];
    const resolvedTimetable = Array.isArray(ttEntries) ? ttEntries : [];
    const resolvedSections = Array.isArray(secs) ? secs : [];

    setAllStudents(resolvedRoster);
    setTimetable(resolvedTimetable);
    setSavedSections(resolvedSections);
    setSection(createdSection);

    const todayStr = getTodayDateString();
    const todaySecSessions = getDynamicSessionsForDate(
      resolvedTimetable,
      todayStr,
      createdSection
    );
    const fallbackSessions =
      todaySecSessions.length > 0
        ? todaySecSessions
        : getDynamicSessionsForDate(resolvedTimetable, todayStr, "all");

    if (fallbackSessions.length > 0) {
      applyTimetableEntry(fallbackSessions[0], resolvedRoster, true, "1", resolvedTimetable);
    } else {
      const secRoster = resolvedRoster.filter(
        (s) => s.section && s.section.trim().toLowerCase() === createdSection.toLowerCase()
      );
      setAttendance(buildPresentAttendanceMap(secRoster));
    }

    setActiveTab("dashboard");
    setNeedsFirstTimeSetup(false);
  };

  // Faculty WhatsApp handlers
  const handleSaveFacultyContacts = async (contacts) => {
    setFacultyContacts(contacts);
    localStorage.setItem("faculty_whatsapp_contacts_v3", JSON.stringify(contacts));
    await saveFacultyContacts(contacts);
  };

  const handleSelectFacultyId = (id) => {
    setSelectedFacultyId(id);
    localStorage.setItem("selected_faculty_id", id);
  };

  const handleChangeCustomPhone = (phone) => {
    setCustomFacultyPhone(phone);
    localStorage.setItem("custom_faculty_phone", phone);
  };

  const handleToggleAutoSend = (val) => {
    setAutoSendWhatsApp(val);
    localStorage.setItem("auto_send_whatsapp", String(val));
    showToast(val ? "WhatsApp auto-send enabled" : "WhatsApp auto-send disabled", "info");
  };

  // Date, Period, Section Selection Handlers
  const handleDateChange = (newDate) => {
    setDate(newDate);
    setLoadedSnapshotStudents(null);
    setActiveSessionId(null);
    setIsSubmitted(false);

    const secSessions =
      section && section !== "ALL"
        ? getDynamicSessionsForDate(timetable, newDate, section)
        : [];
    const sessionsOnDay =
      secSessions.length > 0 ? secSessions : getDynamicSessionsForDate(timetable, newDate, "all");
    if (sessionsOnDay.length > 0) {
      applyTimetableEntry(sessionsOnDay[0], allStudents, false, "1", timetable);
    } else {
      setSelectedTimetableId("");
      setPeriod("1");
      setStartTime("");
      setEndTime("");
      setClassroom("");
      showToast(`No scheduled classes on ${getDayNameFromDate(newDate)} (Manual mode)`, "info");
    }
  };

  const handleSelectPeriod = ({ periodNumber, entry }) => {
    if (entry) {
      applyTimetableEntry(entry, allStudents, false, periodNumber, timetable);
    } else {
      setPeriod(String(periodNumber));
      setSelectedTimetableId("");
      setStartTime("");
      setEndTime("");
      setClassroom("");
      setIsSubmitted(false);
    }
  };

  const handleChangeSection = (newSection) => {
    setSection(newSection);
    setLoadedSnapshotStudents(null);
    setActiveSessionId(null);
    setIsSubmitted(false);

    const targetRoster =
      newSection === "ALL"
        ? allStudents
        : allStudents.filter(
          (s) => s.section && s.section.trim().toLowerCase() === newSection.trim().toLowerCase()
        );
    setAttendance(buildPresentAttendanceMap(targetRoster));

    const secSessions =
      newSection !== "ALL"
        ? getDynamicSessionsForDate(timetable, date, newSection)
        : getDynamicSessionsForDate(timetable, date, "all");
    if (secSessions.length > 0) {
      const cleanNum = parseInt(String(period || "1").split(/[^0-9]/)[0], 10);
      const matchIdx = cleanNum >= 1 && cleanNum <= secSessions.length ? cleanNum - 1 : 0;
      const matched = secSessions[matchIdx];
      setSelectedTimetableId(matched.id);
      setPeriod(String(matchIdx + 1));
      setSubject(stripSubjectSessionType(matched.subject));
      setStartTime(matched.startTime || "");
      setEndTime(matched.endTime || "");
      setClassroom(matched.classroom || "");
    } else {
      setSelectedTimetableId("");
    }

    showToast(`Loaded ${targetRoster.length} student(s) for ${newSection}`, "info");
  };

  const handleSelectSlotFromModalOrView = (entry) => {
    const alignedDate = getDateForWeekday(date, entry.day);
    setDate(alignedDate);
    applyTimetableEntry(entry, allStudents, false, null, timetable);
    setActiveTab("dashboard");
  };

  const handleToggleSound = () => {
    const nextState = sound.toggle();
    setSoundEnabled(nextState);
    showToast(nextState ? "Audio Synthesizer ON" : "Audio Synthesizer OFF", "info");
  };

  const handleToggleStudent = (roll) => {
    setAttendance((prev) => {
      const current = prev[roll] || "present";
      const next = current === "present" ? "absent" : "present";
      if (next === "absent") sound.playUncheck();
      else sound.playCheck();
      return { ...prev, [roll]: next };
    });
  };

  const handleMarkAll = (status) => {
    const updated = {};
    dashboardStudents.forEach((s) => {
      updated[s.roll] = status;
    });
    setAttendance(updated);
    if (status === "present") sound.playSuccess();
    else sound.playUncheck();

    showToast(
      status === "present"
        ? `Marked all ${dashboardStudents.length} students Present`
        : `Marked all ${dashboardStudents.length} students Absent`,
      status === "present" ? "success" : "warning"
    );
  };

  const handleInvert = () => {
    setAttendance((prev) => {
      const inverted = {};
      dashboardStudents.forEach((s) => {
        inverted[s.roll] = prev[s.roll] === "absent" ? "present" : "absent";
      });
      return inverted;
    });
    sound.playCheck();
    showToast("Inverted attendance selection", "info");
  };

  const handleClearAll = () => {
    handleMarkAll("present");
  };

  const handleApplyAbsentKeys = (absentRolls) => {
    setAttendance((prev) => {
      const updated = { ...prev };
      absentRolls.forEach((r) => {
        updated[r] = "absent";
      });
      return updated;
    });
    sound.playUncheck();
    showToast(`Marked ${absentRolls.length} roll number(s) as Absent`, "warning");
  };

  const handleStickyRollSubmit = (e) => {
    e.preventDefault();
    const query = stickyInput.trim().toUpperCase();
    if (!query) return;

    const tokens = query.split(/[\s,;]+/).filter(Boolean);
    const matchedStudents = [];

    tokens.forEach((tok) => {
      const matched = dashboardStudents.find((s, idx) => {
        const roll = s.roll.toUpperCase();
        const seq = String(idx + 1);
        return roll === tok || roll.endsWith(tok) || roll.includes(tok) || seq === tok;
      });
      if (matched && !matchedStudents.some((m) => m.roll === matched.roll)) {
        matchedStudents.push(matched);
      }
    });

    if (matchedStudents.length > 0) {
      const summaryNotes = [];
      setAttendance((prev) => {
        const updated = { ...prev };
        matchedStudents.forEach((student) => {
          const current = updated[student.roll] || "present";
          const next = current === "present" ? "absent" : "present";
          updated[student.roll] = next;

          if (next === "absent") {
            sound.playUncheck();
            summaryNotes.push(`✕ ${student.roll} (${student.name}) marked Absent`);
          } else {
            sound.playCheck();
            summaryNotes.push(`✓ ${student.roll} (${student.name}) marked Present`);
          }
        });
        return updated;
      });

      showToast(summaryNotes.join(" • "), "info");
      setStickyInput("");
      if (stickyInputRef.current) stickyInputRef.current.focus();
    } else {
      showToast(`No student found matching "${query}" in ${section}`, "warning");
    }
  };

  const submitAttendancePayload = async (overrideSessionId = null) => {
    if (dashboardStudents.length === 0) {
      showToast("No students loaded for the selected section.", "warning");
      return;
    }

    const presentStudents = dashboardStudents.filter((s) => attendance[s.roll] === "present");
    const absentStudents = dashboardStudents.filter((s) => attendance[s.roll] === "absent");
    const presentCount = presentStudents.length;
    const absentCount = absentStudents.length;
    const percentage =
      dashboardStudents.length > 0
        ? ((presentCount / dashboardStudents.length) * 100).toFixed(1)
        : "0.0";

    const sessionIdToUse = overrideSessionId || activeSessionId || `session_${Date.now()}`;

    const sessionPayload = {
      id: sessionIdToUse,
      date,
      period,
      startTime,
      endTime,
      classroom,
      timetableEntryId: selectedTimetableId || null,
      subject,
      section,
      facultyName: activeFaculty.name,
      facultyPhone: activeFaculty.phone,
      total: dashboardStudents.length,
      presentCount,
      absentCount,
      percentage,
      absentRolls: absentStudents.map((s) => ({
        roll: s.roll,
        name: s.name,
        section: s.section
      })),
      presentRolls: presentStudents.map((s) => ({
        roll: s.roll,
        name: s.name,
        section: s.section
      })),
      attendance,
      timestamp: new Date().toISOString()
    };

    try {
      const res = await saveSession(sessionPayload);
      const saved = res.data || sessionPayload;
      setActiveSessionId(saved.id);
      setIsSubmitted(true);
      sound.playSuccess();

      setHistorySessions((prev) => [saved, ...prev.filter((s) => s.id !== saved.id)]);

      if (autoSendWhatsApp && activeFaculty.phone) {
        const waMessage = generateWhatsAppMessage({
          date,
          period,
          section,
          subject,
          facultyName: activeFaculty.name,
          total: dashboardStudents.length,
          presentCount,
          absentCount,
          absentStudents
        });

        const { cleanNumber, opened } = openWhatsAppChat({
          phone: activeFaculty.phone,
          message: waMessage
        });

        if (opened) {
          showToast(
            `Attendance Saved! Opening WhatsApp for ${activeFaculty.name} (+${cleanNumber})...`,
            "success"
          );
        } else {
          showToast(
            `Attendance Saved! (Click 'Send to WhatsApp' in summary below)`,
            "info"
          );
        }
      } else {
        showToast(
          `Attendance Saved! ${presentCount} Present, ${absentCount} Absent (${percentage}%)`,
          "success"
        );
      }

      setTimeout(() => {
        if (summaryRef.current) {
          summaryRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      }, 100);
    } catch (err) {
      if (err.status === 409 && err.payload?.duplicate) {
        setDuplicateConfirm({
          existingId: err.payload.existingId,
          message: err.message
        });
      } else {
        showToast(err.message || "Failed to save attendance session.", "danger");
      }
    }
  };

  const handleLoadSession = (sessionItem) => {
    if (sessionItem.date) setDate(sessionItem.date);
    if (sessionItem.period) setPeriod(sessionItem.period);
    setStartTime(sessionItem.startTime || "");
    setEndTime(sessionItem.endTime || "");
    setClassroom(sessionItem.classroom || "");
    setSelectedTimetableId(sessionItem.timetableEntryId || "");
    if (sessionItem.subject) setSubject(sessionItem.subject);
    if (sessionItem.section) setSection(sessionItem.section);

    if (sessionItem.facultyPhone) {
      const match = facultyContacts.find((c) => c.phone === sessionItem.facultyPhone);
      if (match) {
        setSelectedFacultyId(match.id);
      } else {
        setSelectedFacultyId("custom");
        setCustomFacultyPhone(sessionItem.facultyPhone);
      }
    }

    // Reconstruct historical snapshot roster so changes to student DB never corrupt old sessions
    const snapshotMap = new Map();
    (sessionItem.presentRolls || []).forEach((s) => {
      if (s && s.roll) {
        snapshotMap.set(s.roll, {
          id: s.roll,
          roll: s.roll,
          name: s.name || s.roll,
          section: s.section || sessionItem.section || ""
        });
      }
    });
    (sessionItem.absentRolls || []).forEach((s) => {
      const roll = s?.roll || s;
      if (roll) {
        snapshotMap.set(roll, {
          id: roll,
          roll,
          name: s?.name || roll,
          section: s?.section || sessionItem.section || ""
        });
      }
    });

    const snapshotList = Array.from(snapshotMap.values());
    if (snapshotList.length > 0) {
      setLoadedSnapshotStudents(snapshotList);
    } else {
      setLoadedSnapshotStudents(null);
    }

    if (sessionItem.attendance) {
      setAttendance(sessionItem.attendance);
    } else if (sessionItem.absentRolls) {
      const restored = buildPresentAttendanceMap(snapshotList);
      sessionItem.absentRolls.forEach((item) => {
        const roll = item.roll || item;
        restored[roll] = "absent";
      });
      setAttendance(restored);
    }

    setActiveSessionId(sessionItem.id);
    setIsSubmitted(true);
    setActiveTab("dashboard");
    sound.playSuccess();
    showToast(
      `Loaded historical session: ${sessionItem.subject} (${sessionItem.date})`,
      "info"
    );
  };

  const handleDeleteSession = async (id) => {
    await deleteSession(id);
    setHistorySessions((prev) => prev.filter((s) => String(s.id) !== String(id)));
    if (activeSessionId === id) {
      setActiveSessionId(null);
      setIsSubmitted(false);
    }
    showToast("Session removed from records", "info");
  };

  const handleClearHistory = async () => {
    const res = await clearAllSessions(historySessions.map((s) => s.id));
    setHistorySessions([]);
    setActiveSessionId(null);
    setIsSubmitted(false);
    showToast(res?.message || "Cleared all attendance history.", "info");
  };

  // Dashboard filters
  const filteredDashboardStudents = dashboardStudents.filter((s) => {
    const status = attendance[s.roll] || "present";
    if (filterMode === "present" && status !== "present") return false;
    if (filterMode === "absent" && status !== "absent") return false;

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      const matchRoll = s.roll.toLowerCase().includes(q);
      const matchName = s.name && s.name.toLowerCase().includes(q);
      if (!matchRoll && !matchName) return false;
    }

    return true;
  });

  const counts = {
    total: dashboardStudents.length,
    present: dashboardStudents.filter((s) => attendance[s.roll] === "present").length,
    absent: dashboardStudents.filter((s) => attendance[s.roll] === "absent").length
  };

  if (!authChecked || isInitialLoading) {
    return (
      <div className="app-container">
        <div className="setup-entry-wrapper">
          <div className="setup-entry-card" style={{ textAlign: "center", padding: "3rem 2rem" }}>
            <div className="brand-logo" style={{ margin: "0 auto 1rem auto" }}>AP</div>
            <h2 style={{ margin: 0 }}>Loading Attendance Portal...</h2>
          </div>
        </div>
      </div>
    );
  }

  if (isCloudDb && !authUser) {
    return (
      <div className="app-container">
        <Toast toasts={toasts} onDismiss={dismissToast} />
        <AuthPage onShowToast={showToast} />
      </div>
    );
  }

  if (needsFirstTimeSetup) {
    return (
      <div className="app-container">
        <Toast toasts={toasts} onDismiss={dismissToast} />
        <SetupEntryPage
          onSetupComplete={handleSetupComplete}
          onShowToast={showToast}
          authUser={authUser}
          onSignOut={handleSignOut}
        />
      </div>
    );
  }

  return (
    <div className="app-container">
      <Toast toasts={toasts} onDismiss={dismissToast} />

      <Header
        activeTab={activeTab}
        onChangeTab={setActiveTab}
        soundEnabled={soundEnabled}
        onToggleSound={handleToggleSound}
        onSubmit={() => submitAttendancePayload(null)}
        isSubmitted={isSubmitted}
        activeSection={section}
        dashboardStudentCount={dashboardStudents.length}
        totalStudentCount={allStudents.length}
        timetableCount={timetable.length}
        sectionsCount={availableSections.length}
        historyCount={historySessions.length}
        settings={settings}
        canInstallApp={Boolean(installPrompt)}
        onInstallApp={handleInstallApp}
        authUser={authUser}
        onSignOut={handleSignOut}
        isCloudDb={isCloudDb}
      />

      {activeTab === "dashboard" && (
        <>
          {loadedSnapshotStudents && (
            <div className="alert-banner alert-info" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "1rem" }}>
              <span>
                📜 Viewing preserved historical snapshot for <strong>{subject}</strong> ({section}) on{" "}
                <strong>{date}</strong>. Editing will update this record.
              </span>
              <button
                type="button"
                className="btn btn-xs btn-secondary"
                onClick={() => {
                  setLoadedSnapshotStudents(null);
                  setActiveSessionId(null);
                  setIsSubmitted(false);
                }}
              >
                Return to Live Roster
              </button>
            </div>
          )}

          <SessionBar
            date={date}
            onChangeDate={handleDateChange}
            timetable={timetable}
            selectedTimetableId={selectedTimetableId}
            onSelectPeriod={handleSelectPeriod}
            period={period}
            startTime={startTime}
            endTime={endTime}
            classroom={classroom}
            subject={subject}
            onChangeSubject={(val) => {
              setSubject(val);
              setIsSubmitted(false);
            }}
            section={section}
            onChangeSection={handleChangeSection}
            availableSections={availableSections}
            studentCount={dashboardStudents.length}
            onOpenTimetable={() => setShowTimetableModal(true)}
            facultyContacts={facultyContacts}
            selectedFacultyId={selectedFacultyId}
            onChangeFacultyId={handleSelectFacultyId}
            customFacultyPhone={customFacultyPhone}
            onChangeCustomFacultyPhone={handleChangeCustomPhone}
            onOpenManageFaculty={() => setShowFacultyModal(true)}
            autoSendWhatsApp={autoSendWhatsApp}
            onToggleAutoSendWhatsApp={handleToggleAutoSend}
            onMarkAll={handleMarkAll}
            onInvert={handleInvert}
            onClearAll={handleClearAll}
          />

          <Toolbar
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            filterMode={filterMode}
            onFilterChange={setFilterMode}
            viewMode={viewMode}
            onViewChange={setViewMode}
            counts={counts}
            onOpenQuickKey={() => setShowQuickKeyModal(true)}
          />

          <main className="roster-view-container" id="studentViewContainer">
            {viewMode === "matrix" && (
              <MatrixView
                students={filteredDashboardStudents}
                attendance={attendance}
                onToggleStudent={handleToggleStudent}
              />
            )}
            {viewMode === "cards" && (
              <CardGridView
                students={filteredDashboardStudents}
                attendance={attendance}
                onToggleStudent={handleToggleStudent}
              />
            )}
            {viewMode === "table" && (
              <TableView
                students={filteredDashboardStudents}
                attendance={attendance}
                onToggleStudent={handleToggleStudent}
              />
            )}
          </main>

          {isSubmitted && (
            <SubmissionSummary
              summaryRef={summaryRef}
              date={date}
              period={period}
              subject={subject}
              section={section}
              facultyName={activeFaculty.name}
              facultyPhone={activeFaculty.phone}
              students={dashboardStudents}
              attendance={attendance}
              onToggleStudent={handleToggleStudent}
              onShowToast={showToast}
            />
          )}

          {/* Sticky Bottom Bar */}
          <div className="sticky-action-bar">
            <div className="sticky-action-inner">
              <div className="sticky-info">
                <span>
                  Present: <strong className="text-success">{counts.present}</strong>
                </span>
                <span className="divider">|</span>
                <span>
                  Absent: <strong className="text-danger">{counts.absent}</strong>
                </span>
                {activeFaculty.phone && (
                  <span className="sticky-target-faculty">
                    &bull; WhatsApp: <strong>{activeFaculty.phone}</strong>
                  </span>
                )}
              </div>

              <form className="sticky-quick-input-form" onSubmit={handleStickyRollSubmit}>
                <div className="sticky-input-wrapper">
                  <span className="sticky-input-icon" aria-hidden="true">⚡</span>
                  <input
                    ref={stickyInputRef}
                    type="text"
                    className="sticky-roll-input"
                    placeholder="Enter roll or number (e.g. 35, 54, 4035) & press Enter to toggle..."
                    value={stickyInput}
                    onChange={(e) => setStickyInput(e.target.value)}
                    aria-label="Enter student roll number or suffix to toggle attendance"
                  />
                  {stickyInput && (
                    <button
                      type="button"
                      className="sticky-input-clear"
                      onClick={() => {
                        setStickyInput("");
                        if (stickyInputRef.current) stickyInputRef.current.focus();
                      }}
                      title="Clear input"
                    >
                      ✕
                    </button>
                  )}
                </div>
              </form>

              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => submitAttendancePayload(null)}
                style={{ minWidth: "160px" }}
              >
                {isSubmitted ? "Update Submission" : "Submit Attendance"}
              </button>
            </div>
          </div>
        </>
      )}

      {activeTab === "timetable" && (
        <main>
          <TimetableView
            timetable={timetable}
            availableSections={availableSections}
            onTimetableUpdated={refreshTimetable}
            onTakeAttendanceForSession={handleSelectSlotFromModalOrView}
            uploadPresetSection={timetableUploadPresetSection}
            onConsumeUploadPreset={() => setTimetableUploadPresetSection(null)}
            onShowToast={showToast}
          />
        </main>
      )}

      {activeTab === "students" && (
        <main>
          <StudentsView
            students={allStudents}
            timetableSections={availableSections}
            onStudentsUpdated={refreshStudents}
            uploadPresetSection={studentUploadPresetSection}
            onConsumeUploadPreset={() => setStudentUploadPresetSection(null)}
            onShowToast={showToast}
          />
        </main>
      )}

      {activeTab === "sections" && (
        <main>
          <SectionsView
            sections={savedSections}
            students={allStudents}
            timetable={timetable}
            onSectionsUpdated={refreshSections}
            onSelectSectionForAttendance={(secName) => {
              handleChangeSection(secName);
              setActiveTab("dashboard");
            }}
            onUploadStudentsForSection={(secName) => {
              setStudentUploadPresetSection(secName);
              setActiveTab("students");
            }}
            onUploadTimetableForSection={(secName) => {
              setTimetableUploadPresetSection(secName);
              setActiveTab("timetable");
            }}
            onShowToast={showToast}
          />
        </main>
      )}

      {activeTab === "history" && (
        <main>
          <HistoryView
            sessions={historySessions}
            onLoadSession={handleLoadSession}
            onDeleteSession={handleDeleteSession}
            onClearHistory={handleClearHistory}
            onShowToast={showToast}
          />
        </main>
      )}

      {/* Quick Roll Key-In Modal */}
      <QuickKeyModal
        isOpen={showQuickKeyModal}
        onClose={() => setShowQuickKeyModal(false)}
        students={dashboardStudents}
        onApplyAbsentKeys={handleApplyAbsentKeys}
      />

      {/* Faculty WhatsApp Contacts Manager Modal */}
      <FacultyWhatsAppModal
        isOpen={showFacultyModal}
        onClose={() => setShowFacultyModal(false)}
        contacts={facultyContacts}
        onSaveContacts={handleSaveFacultyContacts}
        selectedId={selectedFacultyId}
        onSelectFaculty={handleSelectFacultyId}
      />

      {/* Live Weekly Timetable Quick Picker Modal */}
      <TimetableModal
        isOpen={showTimetableModal}
        onClose={() => setShowTimetableModal(false)}
        timetable={timetable}
        currentDate={date}
        selectedTimetableId={selectedTimetableId}
        onSelectSlot={handleSelectSlotFromModalOrView}
        onOpenTimetableManager={() => setActiveTab("timetable")}
      />

      {/* Duplicate Session Confirmation Dialog */}
      <ConfirmDialog
        isOpen={Boolean(duplicateConfirm)}
        title="Attendance Already Recorded"
        message={duplicateConfirm?.message || ""}
        details="To prevent duplicate records for the same class session, you can update the existing attendance record instead."
        confirmLabel="Update Existing Record"
        confirmVariant="warning"
        onConfirm={async () => {
          const id = duplicateConfirm?.existingId;
          setDuplicateConfirm(null);
          if (id) {
            await submitAttendancePayload(id);
          }
        }}
        onCancel={() => setDuplicateConfirm(null)}
      />
    </div>
  );
}
