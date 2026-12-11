import React from "react";

const NAV_ITEMS = [
  { id: "dashboard", label: "Attendance Dashboard", icon: "📋" },
  { id: "timetable", label: "Timetable", icon: "📅" },
  { id: "students", label: "Students", icon: "👥" },
  { id: "sections", label: "Sections", icon: "🏫" },
  { id: "history", label: "Attendance History", icon: "📜" }
];

export default function Header({
  activeTab,
  onChangeTab,
  soundEnabled,
  onToggleSound,
  onSubmit,
  isSubmitted,
  activeSection,
  dashboardStudentCount,
  totalStudentCount,
  timetableCount,
  sectionsCount,
  historyCount,
  settings,
  canInstallApp,
  onInstallApp,
  authUser,
  onSignOut,
  isCloudDb
}) {
  const institution = settings?.institution || "Faculty Attendance Portal";
  const semester = isCloudDb
    ? `Cloud DB (${authUser?.email || "Signed In"})`
    : settings?.semester || "Local Persistent Storage";

  const getBadgeCount = (id) => {
    if (id === "students") return totalStudentCount;
    if (id === "timetable") return timetableCount;
    if (id === "history") return historyCount;
    return null;
  };

  return (
    <header className="app-header">
      <div className="app-header-top">
        <div className="brand-section">
          <div className="brand-logo" aria-hidden="true">AP</div>
          <div className="brand-info">
            <h1>
              Attendance Portal
              <span className="brand-badge">{activeSection || "No Section"}</span>
              <span
                className="brand-badge-tech"
                style={{
                  marginLeft: "8px",
                  background: "#ecfdf5",
                  color: "#059669",
                  border: "1px solid #a7f3d0",
                  fontSize: "0.75rem",
                  padding: "2px 8px",
                  borderRadius: "12px",
                  fontWeight: "600"
                }}
              >
                {isCloudDb ? "Supabase PostgreSQL" : "React + Vite + Express"}
              </span>
            </h1>
            <p className="brand-subtitle">
              {institution} &bull; {semester} &bull; Session Roster ({dashboardStudentCount}) &bull; Total DB ({totalStudentCount})
            </p>
          </div>
        </div>

        <div className="header-actions">
          {canInstallApp && (
            <button
              type="button"
              onClick={onInstallApp}
              className="btn btn-secondary btn-sm"
              title="Install Attendance Portal as a Desktop App"
              style={{
                background: "#eff6ff",
                color: "#1d4ed8",
                borderColor: "#bfdbfe"
              }}
            >
              ⬇️ Install App
            </button>
          )}
          <button
            type="button"
            onClick={onToggleSound}
            className="btn btn-secondary btn-sm"
            title="Toggle audio synthesizer feedback"
            id="soundToggleBtn"
          >
            {soundEnabled ? "🔊 Sound ON" : "🔇 Sound OFF"}
          </button>

          {activeTab === "dashboard" ? (
            <button
              type="button"
              onClick={onSubmit}
              className="btn btn-primary btn-sm"
              title="Submit & Review Attendance"
              id="headerSubmitBtn"
            >
              {isSubmitted ? "🔄 Update Submission" : "🚀 Submit Attendance"}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onChangeTab("dashboard")}
              className="btn btn-primary btn-sm"
            >
              📋 Back to Attendance
            </button>
          )}
          {authUser && onSignOut && (
            <button
              type="button"
              onClick={onSignOut}
              className="btn btn-secondary btn-sm"
              title={`Signed in as ${authUser.email}`}
              style={{ color: "#dc2626", borderColor: "#fecaca", background: "#fef2f2" }}
            >
              🚪 Sign Out
            </button>
          )}
        </div>
      </div>

      {/* Integrated Primary Navigation */}
      <nav className="portal-nav" aria-label="Primary">
        <ul className="portal-nav-list">
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            const badge = getBadgeCount(item.id);
            return (
              <li key={item.id}>
                <button
                  type="button"
                  className={`portal-nav-btn ${isActive ? "active" : ""}`}
                  aria-current={isActive ? "page" : undefined}
                  onClick={() => onChangeTab(item.id)}
                >
                  <span aria-hidden="true">{item.icon}</span>
                  <span>{item.label}</span>
                  {badge !== null && badge > 0 && (
                    <span className="portal-nav-count">{badge}</span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      </nav>
    </header>
  );
}
