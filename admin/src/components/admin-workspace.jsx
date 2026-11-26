import { Link } from "react-router-dom";
import { resourceHref, visibleResourcePages } from "./admin-workspace.js";

export function ResourceSubnav({ current, user, links = [] }) {
  const resources = visibleResourcePages(user, current, links);
  if (resources.length < 2) return null;
  return <nav className="resource-subnav" aria-label="当前工作域资源导航">{resources.map((page) => <Link key={page.key} className={page.key === current ? "active" : ""} to={resourceHref(page.key)}>{page.label}<small>{page.description}</small></Link>)}</nav>;
}

