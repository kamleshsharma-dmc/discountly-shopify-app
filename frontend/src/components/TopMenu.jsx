import { useEffect, useRef, useState } from "react";

function getInitials(name) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("") || "A";
}

export default function TopMenu({
  username,
  pageTitle,
  isDarkTheme,
  onThemeToggle,
  onLogout,
  onMenuClick,
  sidebarOpen,
}) {
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const profileRef = useRef(null);
  const displayName = username || "Admin";

  useEffect(() => {
    function handlePointerDown(event) {
      if (!profileRef.current?.contains(event.target)) setIsProfileOpen(false);
    }

    function handleKeyDown(event) {
      if (event.key === "Escape") setIsProfileOpen(false);
    }

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  return (
    <header className="admin-top-menu">
      <div className="top-menu-start">
        {/* Sirf tablet / mobile par dikhta hai (CSS) */}
        <button
          type="button"
          className="top-menu-hamburger"
          onClick={onMenuClick}
          aria-label={sidebarOpen ? "Close navigation menu" : "Open navigation menu"}
          aria-expanded={Boolean(sidebarOpen)}
          aria-controls="admin-sidebar"
        >
          <span aria-hidden="true" />
          <span aria-hidden="true" />
          <span aria-hidden="true" />
        </button>

        <div className="top-menu-heading">
          {/* <span className="top-menu-eyebrow">ADMINISTRATION</span> */}
          <strong>{pageTitle}</strong>
        </div>
      </div>

      <div className="top-menu-actions">
        <button
          type="button"
          className="top-menu-theme-toggle"
          onClick={onThemeToggle}
          aria-label={`Switch to ${isDarkTheme ? "light" : "dark"} theme`}
          aria-pressed={isDarkTheme}
        >
          <span aria-hidden="true">{isDarkTheme ? "☀" : "☾"}</span>
          <span>{isDarkTheme ? "Light mode" : "Dark mode"}</span>
        </button>

        <div className="profile-menu" ref={profileRef}>
          <button
            type="button"
            className="profile-trigger"
            aria-expanded={isProfileOpen}
            aria-haspopup="menu"
            onClick={() => setIsProfileOpen((open) => !open)}
          >
            <span className="profile-avatar" aria-hidden="true">{getInitials(displayName)}</span>
            <span className="profile-identity">
              <strong>{displayName}</strong>
              <small>Shopify store</small>
            </span>
            <span className={`profile-chevron${isProfileOpen ? " is-open" : ""}`} aria-hidden="true">⌄</span>
          </button>

          {isProfileOpen && (
            <div className="profile-dropdown" role="menu">
              <div className="profile-dropdown-identity">
                <strong>{displayName}</strong>
                <span>Connected store</span>
              </div>
              {onLogout && (
              <button
                type="button"
                className="profile-logout"
                role="menuitem"
                onClick={() => {
                  setIsProfileOpen(false);
                  onLogout();
                }}
              >
                <span aria-hidden="true">↪</span>
                Log out
              </button>
              )}
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
