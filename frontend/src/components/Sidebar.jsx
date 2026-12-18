import { useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import "./Sidebar.css";
import {
  TicketPercent,
  House,
  Percent,
  UserStar,
  ChartColumnIncreasing,
  ChevronDown,
  List,
  Plus,
  Upload,
  Layers,
  ScrollText,
  Settings,
  ChartPie,
  Ticket,
} from "lucide-react";

// Blueprint navigation: Campaign parent module; influencers aur codes uske andar se bhi manage hote hain
const navigationItems = [
  { to: "/dashboard", icon: <House size={18} />, label: "Dashboard" },
  {
    label: "Campaigns",
    icon: <TicketPercent size={18} />,
    children: [
      { to: "/campaigns", icon: <List size={15} />, label: "List" },
      { to: "/campaigns/new", icon: <Plus size={15} />, label: "Create" },
    ],
  },
  {
    label: "Influencers",
    icon: <UserStar size={18} />,
    children: [
      { to: "/influencer", icon: <List size={15} />, label: "List" },
      { to: "/influencer?import=1", icon: <Upload size={15} />, label: "Import" },
      { to: "/influencer-report", icon: <ChartColumnIncreasing size={15} />, label: "Reports" },
    ],
  },
  {
    label: "Discount Codes",
    icon: <Ticket size={18} />,
    children: [
      { to: "/codes", icon: <Layers size={15} />, label: "All Codes & Bulk Actions" },
      { to: "/discounts", icon: <Percent size={15} />, label: "Shopify Discounts" },
    ],
  },
  { to: "/reports", icon: <ChartPie size={18} />, label: "Reports" },
  { to: "/activity-logs", icon: <ScrollText size={18} />, label: "Activity Logs" },
  { to: "/settings", icon: <Settings size={18} />, label: "Settings" },
];

function isGroupActive(item, pathname) {
  return item.children.some((child) => {
    const path = child.to.split("?")[0];
    return pathname === path || pathname.startsWith(`${path}/`);
  });
}

// Jis group ka link active hai wahi khula rahe
function activeGroupLabel(pathname) {
  return navigationItems.find((item) => item.children && isGroupActive(item, pathname))?.label ?? null;
}

function SidebarGroup({ item, expanded, onToggle }) {
  const { pathname } = useLocation();
  const childActive = isGroupActive(item, pathname);
  const submenuId = `submenu-${item.label.toLowerCase()}`;

  return (
    <div className="sidebar-group">
      <button
        type="button"
        className={`sidebar-link sidebar-group-toggle${childActive ? " is-active" : ""}`}
        aria-expanded={expanded}
        aria-controls={submenuId}
        onClick={onToggle}
      >
        <span className="sidebar-link-icon" aria-hidden="true">{item.icon}</span>
        <span>{item.label}</span>
        <ChevronDown
          size={16}
          className={`sidebar-group-chevron${expanded ? " is-expanded" : ""}`}
          aria-hidden="true"
        />
      </button>

      {expanded && (
        <div className="sidebar-submenu" id={submenuId}>
          {item.children.map((child) => (
            <NavLink
              key={child.to}
              to={child.to}
              end
              className={({ isActive }) =>
                `sidebar-link sidebar-sublink${isActive ? " is-active" : ""}`
              }
            >
              <span className="sidebar-link-icon" aria-hidden="true">{child.icon}</span>
              <span>{child.label}</span>
            </NavLink>
          ))}
        </div>
      )}
    </div>
  );
}

export default function Sidebar({ onNavigate }) {
  const { pathname } = useLocation();
  // Accordion: ek time pe sirf ek group khula; route badalne pe active group khulta hai, baaki band
  const [openGroup, setOpenGroup] = useState(() => activeGroupLabel(pathname));
  const [lastPath, setLastPath] = useState(pathname);
  if (pathname !== lastPath) {
    setLastPath(pathname);
    setOpenGroup(activeGroupLabel(pathname));
  }

  // Mobile drawer: kisi bhi link par click hote hi drawer band ho jaye
  const handleClick = (event) => {
    if (event.target.closest("a")) onNavigate?.();
  };

  return (
    <aside className="admin-sidebar" id="admin-sidebar" onClick={handleClick}>
      <NavLink className="sidebar-brand" to="/dashboard" aria-label="Discount admin home">
        <span className="sidebar-brand-mark">DM</span>
        <span>
          <strong>Discountly</strong>
          <small>ADMIN CONSOLE</small>
        </span>
      </NavLink>

      <nav className="sidebar-navigation" aria-label="Main navigation">
        {navigationItems.map((item) =>
          item.children ? (
            <SidebarGroup
              item={item}
              key={item.label}
              expanded={openGroup === item.label}
              onToggle={() => setOpenGroup((current) => (current === item.label ? null : item.label))}
            />
          ) : (
            <NavLink
              className={({ isActive }) =>
                `sidebar-link${isActive ? " is-active" : ""}`
              }
              to={item.to}
              key={item.to}
            >
              {({ isActive }) => (
                <>
                  <span className="sidebar-link-icon" aria-hidden="true">{item.icon}</span>
                  <span>{item.label}</span>
                  {isActive && <span className="sidebar-active-mark" aria-hidden="true" />}
                </>
              )}
            </NavLink>
          )
        )}
      </nav>
    </aside>
  );
}