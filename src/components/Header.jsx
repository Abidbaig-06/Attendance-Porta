import React, { useEffect, useState } from "react";

const NAV_ITEMS = [
  { id: "dashboard", label: "Attendance Dashboard", icon: "📋" },
  { id: "timetable", label: "Timetable", icon: "🗓️" },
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
  timetableCount = 0,
  sectionsCount,
  historyCount,
  settings,
  canInstallApp,
  onInstallApp
}) {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const institution = settings?.institution || "Faculty Attendance Portal";
  const semester = settings?.semester || "Local Persistent Storage";
  const activeNavItem = NAV_ITEMS.find((item) => item.id === activeTab) || NAV_ITEMS[0];

  const getBadgeCount = (id) => {
    if (id === "timetable") return timetableCount;
    if (id === "students") return totalStudentCount;
    if (id === "history") return historyCount;
    return null;
  };

  useEffect(() => {
    if (!mobileNavOpen) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        setMobileNavOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [mobileNavOpen]);

  const handleNavClick = (tabId) => {
    setMobileNavOpen(false);
    onChangeTab(tabId);
  };

  const activeBadge = getBadgeCount(activeNavItem.id);

  return (
    <header className="app-header">
      <div className="app-header-top">
        <div className="brand-section">
          <div className="brand-logo">
            <img src="./logo.png" alt="Attendance Portal Logo" className="brand-logo-img" />
          </div>
          <div className="brand-info">
            <h1>
              <span>Attendance Portal</span>
              <span className="brand-badge">{activeSection || "No Section"}</span>
              <span className="brand-badge-tech">React + Vite + Express</span>
            </h1>
            <p className="brand-subtitle">
              {institution} &bull; {semester} &bull; Session Roster ({dashboardStudentCount}) &bull; Total DB ({totalStudentCount})
            </p>
          </div>
        </div>

        {(canInstallApp || activeTab !== "dashboard") && (
          <div className="header-actions">
            {canInstallApp && (
              <button
                type="button"
                onClick={onInstallApp}
                className="btn btn-secondary btn-sm btn-install-pwa"
                title="Install Attendance Portal as a Desktop App"
              >
                ⬇️ Install App
              </button>
            )}
            {activeTab !== "dashboard" && (
              <button
                type="button"
                onClick={() => handleNavClick("dashboard")}
                className="btn btn-primary btn-sm"
              >
                📋 Back to Attendance
              </button>
            )}
          </div>
        )}
      </div>

      {/* Integrated Primary Navigation */}
      <nav className="portal-nav" aria-label="Primary">
        <div className="mobile-nav-bar">
          <div className="mobile-nav-current">
            <span aria-hidden="true">{activeNavItem.icon}</span>
            <span className="mobile-nav-current-label">{activeNavItem.label}</span>
            {activeBadge !== null && activeBadge > 0 && (
              <span className="portal-nav-count">{activeBadge}</span>
            )}
          </div>
          <button
            type="button"
            className="mobile-nav-toggle"
            aria-expanded={mobileNavOpen}
            aria-controls="primary-portal-nav-list"
            aria-label={mobileNavOpen ? "Close navigation menu" : "Open navigation menu"}
            onClick={() => setMobileNavOpen((prev) => !prev)}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              {mobileNavOpen ? (
                <>
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </>
              ) : (
                <>
                  <line x1="3" y1="6" x2="21" y2="6" />
                  <line x1="3" y1="12" x2="21" y2="12" />
                  <line x1="3" y1="18" x2="21" y2="18" />
                </>
              )}
            </svg>
            <span>{mobileNavOpen ? "Close" : "Menu"}</span>
          </button>
        </div>

        <ul
          id="primary-portal-nav-list"
          className={`portal-nav-list ${mobileNavOpen ? "is-open" : ""}`}
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            const badge = getBadgeCount(item.id);
            return (
              <li key={item.id}>
                <button
                  type="button"
                  className={`portal-nav-btn ${isActive ? "active" : ""}`}
                  aria-current={isActive ? "page" : undefined}
                  onClick={() => handleNavClick(item.id)}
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
