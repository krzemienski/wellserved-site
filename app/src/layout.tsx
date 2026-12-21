import { NavLink, Outlet } from "react-router-dom";
import { hasRole, useSession, type Role } from "./session";

export const STAFF_RAIL: Array<{ label: string; to: string; roles: Role[] }> = [
  { label: "Applications", to: "/admin/applications", roles: ["verifier", "admin"] },
  { label: "Members", to: "/admin/members", roles: ["admin"] },
  { label: "Events", to: "/admin/events", roles: ["events", "admin"] },
  { label: "Partners", to: "/admin/partners", roles: ["partners", "admin"] },
  { label: "Mentors", to: "/admin/mentors", roles: ["mentorship", "admin"] },
  { label: "Jobs", to: "/admin/jobs", roles: ["jobs", "admin"] },
  { label: "Care", to: "/admin/care", roles: ["care_coordinator"] },
  { label: "Audit", to: "/admin/audit", roles: ["admin"] },
];

const MEMBER_NAV = [
  { label: "Home", to: "/app", end: true },
  { label: "Events", to: "/app/events" },
  { label: "Card", to: "/app/card" },
  { label: "Perks", to: "/app/perks" },
  { label: "More", to: "/app/more" },
];

const cls = ({ isActive }: { isActive: boolean }) => (isActive ? "active" : "");

export function MemberLayout() {
  return (
    <div className="shell">
      <nav className="rail" aria-label="Member">
        <a href="/" aria-label="Well Served public site"><span className="badge" aria-hidden="true" /></a>
        {MEMBER_NAV.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end} className={cls}>{n.label}</NavLink>
        ))}
        <NavLink to="/app/profile" className={cls}>Profile</NavLink>
      </nav>
      <main id="main" className="shell-main"><Outlet /></main>
      <nav className="tabbar" aria-label="Member tabs">
        {MEMBER_NAV.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end} className={cls}>{n.label}</NavLink>
        ))}
      </nav>
    </div>
  );
}

export function StaffLayout() {
  const s = useSession();
  const items = STAFF_RAIL.filter((i) => hasRole(s, ...i.roles));
  return (
    <div className="shell staff">
      <nav className="rail" aria-label="Staff">
        <a href="/" aria-label="Well Served public site"><span className="badge" aria-hidden="true" /></a>
        {items.map((n) => (
          <NavLink key={n.to} to={n.to} className={cls}>{n.label}</NavLink>
        ))}
      </nav>
      <main id="main" className="shell-main"><Outlet /></main>
    </div>
  );
}

export function NotFound() {
  const s = useSession();
  return (
    <div className="state">
      <h1 className="page-title">Nothing at this address.</h1>
      <a className="btn ghost" href={s.home}>Go to my home screen</a>
    </div>
  );
}
