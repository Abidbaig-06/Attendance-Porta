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
import StudentsView from "./components/management/StudentsView";
import SectionsView from "./components/management/SectionsView";
import HistoryView from "./components/management/HistoryView";
import ConfirmDialog from "./components/ConfirmDialog";
import Toast from "./components/Toast";
import { sound } from "./utils/sound";
import {
  fetchStudents,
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
import { getDayNameFromDate } from "./data/timetable";
import { sortStudentsByRoll, compareSectionNames } from "./utils/excel";

function getTodayDateString() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function buildPresentAttendanceMap(studentList) {
  const map = {};
  studentList.forEach((s) => {
    map[s.roll] = "present";
  });
  return map;
}

export default function App() {
  const [activeTab, setActiveTab] = useState("dashboard"); // 'dashboard' | 'students' | 'sections' | 'history'
  const [isInitialLoading, setIsInitialLoading] = useState(true);

  const [allStudents, setAllStudents] = useState([]);
  const [savedSections, setSavedSections] = useState([]);
  const [studentUploadPresetSection, setStudentUploadPresetSection] = useState(null);
  const [settings] = useState({
    ...DEFAULT_SETTINGS,
    institution: "Faculty Attendance Portal",
    semester: "Local Persistent Storage",
    section: ""
  });

  const [date, setDate] = useState(getTodayDateString);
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

  // All unique sections across saved sections and student DB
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
    return Array.from(seen.values()).sort(compareSectionNames);
  }, [savedSections, allStudents]);

  const historySubjects = useMemo(() => {
    const set = new Set();
    historySessions.forEach((s) => {
      const clean = String(s?.subject || "").trim();
      if (clean) set.add(clean);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [historySessions]);

  // Active students shown on the Attendance Dashboard (ascending: numbers first, then alphabets)
  const dashboardStudents = useMemo(() => {
    if (loadedSnapshotStudents) {
      return sortStudentsByRoll(loadedSnapshotStudents);
    }
    if (!section || section === "ALL") {
      return sortStudentsByRoll(allStudents);
    }
    const targetLower = section.trim().toLowerCase();
    return sortStudentsByRoll(
      allStudents.filter(
        (s) => s.section && s.section.trim().toLowerCase() === targetLower
      )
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

  const refreshSections = async (cascadeRefresh = false) => {
    const secs = await fetchSections();
    const nextSecs = Array.isArray(secs) ? secs : [];
    setSavedSections(nextSecs);

    let nextRoster = allStudents;
    if (cascadeRefresh) {
      nextRoster = await refreshStudents();
    }

    if (nextSecs.length === 0 && nextRoster.length === 0) {
      setSection("");
      setSubject("");
      setStartTime("");
      setEndTime("");
      setClassroom("");
      setAttendance({});
      return nextSecs;
    }

    if (nextSecs.length > 0 && nextRoster.length === 0) {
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

  // Initial startup load
  useEffect(() => {
    async function loadInitialData() {
      const [roster, secs, sessions] = await Promise.all([
        fetchStudents(),
        fetchSections(),
        fetchSessions()
      ]);

      const resolvedRoster = Array.isArray(roster) ? roster : [];
      const resolvedSections = Array.isArray(secs) ? secs : [];

      setAllStudents(resolvedRoster);
      setSavedSections(resolvedSections);
      setHistorySessions(Array.isArray(sessions) ? sessions : []);

      try {
        const customFaculty = await fetchFacultyContacts();
        if (Array.isArray(customFaculty)) {
          setFacultyContacts(customFaculty);
          localStorage.setItem("faculty_whatsapp_contacts_v3", JSON.stringify(customFaculty));
        }
      } catch (err) {
        console.warn("Could not fetch faculty contacts:", err);
      }

      if (resolvedSections.length > 0) {
        const firstSection = resolvedSections[0].name;
        setSection(firstSection);
        const secRoster = resolvedRoster.filter(
          (s) => s.section && s.section.trim().toLowerCase() === firstSection.trim().toLowerCase()
        );
        setAttendance(buildPresentAttendanceMap(secRoster));
      } else if (resolvedRoster.length > 0) {
        const firstSection = resolvedRoster[0].section || "";
        setSection(firstSection);
        const secRoster = resolvedRoster.filter((s) => s.section === firstSection);
        setAttendance(buildPresentAttendanceMap(secRoster));
      }

      if (resolvedRoster.length > 0 || resolvedSections.length > 0) {
        showToast(
          `Ready: ${resolvedRoster.length} students across ${resolvedSections.length} sections loaded`,
          "info"
        );
      }
      setIsInitialLoading(false);
    }
    loadInitialData();
  }, []);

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
  };

  const handleSelectPeriod = ({ periodNumber }) => {
    setPeriod(String(periodNumber));
    setIsSubmitted(false);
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
    showToast(`Loaded ${targetRoster.length} student(s) for ${newSection}`, "info");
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

  if (isInitialLoading) {
    return (
      <div className="app-container">
        <div className="setup-entry-wrapper">
          <div className="setup-entry-card" style={{ textAlign: "center", padding: "3rem 2rem" }}>
            <div className="brand-logo" style={{ margin: "0 auto 1rem auto", width: "56px", height: "56px" }}>
              <img src="./logo.png" alt="Attendance Portal Logo" className="brand-logo-img" />
            </div>
            <h2 style={{ margin: 0 }}>Loading Attendance Portal...</h2>
          </div>
        </div>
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
        sectionsCount={availableSections.length}
        historyCount={historySessions.length}
        settings={settings}
        canInstallApp={Boolean(installPrompt)}
        onInstallApp={handleInstallApp}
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
            historySubjects={historySubjects}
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
            onSectionsUpdated={refreshSections}
            onSelectSectionForAttendance={(secName) => {
              handleChangeSection(secName);
              setActiveTab("dashboard");
            }}
            onUploadStudentsForSection={(secName) => {
              setStudentUploadPresetSection(secName);
              setActiveTab("students");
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
