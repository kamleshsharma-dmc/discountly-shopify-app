
import { useEffect, useState } from "react";
import Sidebar from "../Sidebar";
import TopMenu from "../TopMenu";
import AdminFooter from "./AdminFooter";

export default function AdminLayout({
  children,
  username,
  pageTitle,
  isDarkTheme,
  onThemeToggle,
  onLogout,
}) {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const closeSidebar = () => {
    setSidebarOpen(false);
  };

  // Drawer khula ho to: Escape se band ho, aur peeche ka page scroll na ho
  useEffect(() => {
    if (!sidebarOpen) return undefined;

    const onKeyDown = (event) => {
      if (event.key === "Escape") setSidebarOpen(false);
    };
    const previousOverflow = document.body.style.overflow;

    document.addEventListener("keydown", onKeyDown);
    document.body.style.overflow = "hidden";

    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [sidebarOpen]);

  // Window desktop size par aaye to drawer state reset
  useEffect(() => {
    const query = window.matchMedia("(min-width: 1025px)");
    const onChange = (event) => {
      if (event.matches) setSidebarOpen(false);
    };

    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);

  return (
    <div className={`admin-layout${isDarkTheme ? " theme-dark" : ""}`}>

      {/* Mobile Sidebar Overlay */}
      {sidebarOpen && (
        <div
          className="sidebar-overlay"
          onClick={closeSidebar}
        />
      )}

      {/* Sidebar */}
      <div
        className={`admin-sidebar-wrapper ${
          sidebarOpen ? "is-open" : ""
        }`}
      >
        <Sidebar onNavigate={closeSidebar} />
      </div>

      <div className="admin-main">

        <TopMenu
          username={username}
          pageTitle={pageTitle}
          isDarkTheme={isDarkTheme}
          onThemeToggle={onThemeToggle}
          onLogout={onLogout}
          onMenuClick={() => setSidebarOpen((prev) => !prev)}
          sidebarOpen={sidebarOpen}
        />

        <main
          className={`app-shell dashboard-shell admin-page${
            isDarkTheme ? " theme-dark" : ""
          }`}
        >
          {children}
        </main>

        {/* <AdminFooter /> */}

      </div>
    </div>
  );
}
