"use client";

import { useAppTranslations } from "@/i18n/shared";

import Link from "./pending-link";
import { usePathname, useSearchParams } from "next/navigation";
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  captainWorkspaceSection,
  playerWorkspaceSection,
  publicTournamentSection,
} from "@/lib/public-navigation";
import { supportsArchiveStatistics } from "@/lib/archive-statistics-model";
import { useMobileHeaderScroll } from "./use-mobile-header-scroll";
import styles from "./tournament-navigation.module.css";

function Navigation({
  slug,
  liveDraft,
  archived = false,
  mobileMenu = false,
  pickem = false,
}: {
  slug: string;
  liveDraft: boolean;
  archived?: boolean;
  mobileMenu?: boolean;
  pickem?: boolean;
}) {
  const tr = useAppTranslations();

  const pathname = usePathname() ?? "";
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const outside = (event: Event) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
    };
  }, [open]);
  const base = `/tournaments/${slug}`;
  const legacyLinks = [
    ["", "Overview"],
    ["schedule", archived ? "Matches & results" : "Schedule"],
    ["mappools", "Pools"],
    ["teams", "Teams"],
    ["bracket", "Bracket"],
    ["players", "Players"],
    ...(liveDraft ? [["draft", "Live draft"]] : []),
    ...(archived ? [["draft", "Draft results"]] : []),
    ...(archived ? [["staff", "Staff"]] : []),
    ...(archived && supportsArchiveStatistics(slug)
      ? [["statistics", "Player statistics"]]
      : []),
  ];
  const primaryLinks = mobileMenu
    ? [
        ["", "Main page"],
        ["players", "Players"],
        ["teams", "Teams"],
        ["draft", "Draft results"],
        ["schedule", "Schedule"],
        ["mappools", "Pools"],
        ...(!archived || supportsArchiveStatistics(slug)
          ? [["statistics", "Statistics"]]
          : []),
        ...(archived ? [["staff", "Staff"]] : []),
      ]
    : legacyLinks;
  const links = [
    ...primaryLinks,
    ...(!archived ? [["awards", "Weekly awards"]] : []),
    ...(pickem ? [["pickem", "Match predictions"]] : []),
  ];
  const section = publicTournamentSection(pathname, base);
  const active = mobileMenu && section === "bracket" ? "schedule" : section;
  return (
    <div
      ref={root}
      className="tournament-navigation"
      data-open={open || undefined}
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) {
          event.preventDefault();
          setOpen(false);
          trigger.current?.focus();
        }
      }}
    >
      {mobileMenu && (
        <button
          ref={trigger}
          type="button"
          className="secondary tournament-menu"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen(!open)}
        >
          {tr("Tournament menu ")}
          <span aria-hidden="true">{open ? "−" : "+"}</span>
        </button>
      )}
      <nav id={id} aria-label={tr("Tournament navigation")}>
        {links.map(([section, label]) => (
          <Link
            key={section}
            href={`${base}${section ? `/${section}` : ""}`}
            aria-current={active === section ? "page" : undefined}
            onClick={() => setOpen(false)}
          >
            {tr(label)}
          </Link>
        ))}
      </nav>
    </div>
  );
}
export function TournamentNavigation(props: {
  slug: string;
  liveDraft: boolean;
  archived?: boolean;
  mobileMenu?: boolean;
  pickem?: boolean;
}) {
  const path = usePathname();
  return <Navigation key={path} {...props} />;
}

/** Private tools use the sidebar; broadcast output retains its own appearance. */
export function TournamentShell({
  slug,
  name,
  liveDraft,
  archived = false,
  captainWorkspace,
  playerWorkspace = false,
  pickem = false,
  children,
}: {
  slug: string;
  name: string;
  liveDraft: boolean;
  archived?: boolean;
  captainWorkspace?: { directTools: boolean };
  playerWorkspace?: boolean;
  pickem?: boolean;
  children: ReactNode;
}) {
  const tr = useAppTranslations();

  const path = usePathname() ?? "";
  const search = useSearchParams();
  const base = `/tournaments/${slug}`;
  const captainSection = captainWorkspaceSection(path, base);
  const playerSection = playerWorkspaceSection(path, base);
  const collapsible = captainSection !== null || playerSection !== null;
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [openPath, setOpenPath] = useState<string | null>(null);
  const mobileOpen = openPath === path;
  const mobileToggle = useRef<HTMLButtonElement>(null);
  const sidebarId = useId();
  function closeMobileSidebar() {
    setOpenPath(null);
    mobileToggle.current?.focus({ preventScroll: true });
  }
  const privateView =
    (path === `${base}/draft` && search?.get("presenter") === "1") ||
    captainSection !== null ||
    playerSection !== null ||
    path.includes("/draft/overlay");
  const shell = useRef<HTMLDivElement>(null);
  const context = useRef<HTMLDivElement>(null);
  const [compact, setCompact] = useState(false);
  const scrollHidden = useMobileHeaderScroll(
    context,
    privateView,
    path,
    compact,
  );
  const hideContext = compact && scrollHidden;
  useLayoutEffect(() => {
    const node = shell.current;
    const bar = context.current;
    const header = document.querySelector<HTMLElement>(".site-header");
    if (!node || !bar) return;
    const menu = bar.querySelector<HTMLElement>(".tournament-menu");
    // Header controls can wrap with locale, appearance or viewport changes.
    // Share the measured stack with anchors, the rule index and mobile menu.
    const update = () => {
      // Follow the actual container-query layout, including tablet widths where
      // the site header stays visible while the tournament menu is collapsed.
      setCompact(Boolean(menu?.getClientRects().length));
      const hidden =
        window.matchMedia("(max-width: 760px)").matches &&
        header?.dataset.scrollHidden === "true";
      const headerHeight =
        !header || hidden ? 0 : header.getBoundingClientRect().height;
      const contextHeight =
        bar.dataset.scrollHidden === "true"
          ? 0
          : bar.getBoundingClientRect().height;
      node.style.setProperty("--tournament-header-height", `${headerHeight}px`);
      node.style.setProperty(
        "--tournament-scroll-offset",
        `${headerHeight + contextHeight + 16}px`,
      );
    };
    update();
    const observer = new ResizeObserver(update);
    if (header) observer.observe(header);
    if (menu) observer.observe(menu);
    observer.observe(bar);
    const visibility = new MutationObserver(update);
    for (const element of [header, bar]) {
      if (element)
        visibility.observe(element, {
          attributes: true,
          attributeFilter: ["data-scroll-hidden"],
        });
    }
    return () => {
      observer.disconnect();
      visibility.disconnect();
    };
  }, [privateView, path]);
  if (privateView)
    return (
      <div
        className={`container page workspace tournament-workspace${collapsible ? ` ${styles.collapsible}` : ""}`}
        data-sidebar-collapsed={collapsible ? sidebarCollapsed : undefined}
        data-mobile-open={collapsible ? mobileOpen : undefined}
      >
        {collapsible && (
          <div
            className={styles.toolbar}
            onKeyDown={(event) => {
              if (event.key === "Escape" && mobileOpen) {
                event.preventDefault();
                closeMobileSidebar();
              }
            }}
          >
            {[
              { mobile: false, expanded: !sidebarCollapsed },
              { mobile: true, expanded: mobileOpen },
            ].map(({ mobile, expanded }) => (
              <button
                key={String(mobile)}
                ref={mobile ? mobileToggle : undefined}
                type="button"
                className={`secondary ${styles.toggle} ${mobile ? styles.mobileToggle : styles.desktopToggle}`}
                data-workspace-toggle={mobile ? "mobile" : "desktop"}
                aria-label={tr("Menu")}
                title={tr("Menu")}
                aria-controls={sidebarId}
                aria-expanded={expanded}
                onClick={() =>
                  mobile
                    ? setOpenPath(mobileOpen ? null : path)
                    : setSidebarCollapsed((collapsed) => !collapsed)
                }
              >
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <path d="M4 6h16M4 12h16M4 18h16" />
                </svg>
              </button>
            ))}
            <span className={styles.workspaceTitle}>{name}</span>
          </div>
        )}
        <aside
          id={sidebarId}
          className={`sidebar ${styles.sidebar}`}
          onClick={(event) => {
            if (collapsible && (event.target as Element).closest("a[href]"))
              closeMobileSidebar();
          }}
          onKeyDown={(event) => {
            if (collapsible && event.key === "Escape" && mobileOpen) {
              event.preventDefault();
              closeMobileSidebar();
            }
          }}
        >
          <Link href="/tournaments" className="eyebrow">
            {tr("Tournaments")}
          </Link>
          <h2>{name}</h2>
          <TournamentNavigation
            slug={slug}
            liveDraft={liveDraft}
            archived={archived}
          />
          {captainWorkspace && (captainSection || playerSection) && (
            <section
              className={styles.captainSection}
              aria-labelledby="captain-workspace-heading"
            >
              <h3 id="captain-workspace-heading" className="eyebrow">
                {tr("CAPTAIN WORKSPACE")}
              </h3>
              <nav
                className={styles.links}
                aria-label={tr("CAPTAIN WORKSPACE")}
              >
                <Link
                  href={`${base}/team`}
                  aria-current={captainSection === "team" ? "page" : undefined}
                >
                  {tr("My team")}
                </Link>
                {captainWorkspace.directTools && (
                  <Link
                    href={`${base}/team/strategy`}
                    aria-current={
                      captainSection === "team/strategy" ? "page" : undefined
                    }
                  >
                    {tr("Ban/Pick workbench")}
                  </Link>
                )}
                <Link
                  href={`${base}/draft/captain`}
                  aria-current={
                    captainSection === "draft/captain" ? "page" : undefined
                  }
                >
                  {tr("Captain draft room")}
                </Link>
                {captainWorkspace.directTools && (
                  <Link
                    href={`${base}/schedule/requests`}
                    aria-current={
                      captainSection === "schedule/requests"
                        ? "page"
                        : undefined
                    }
                  >
                    {tr("Schedule requests")}
                  </Link>
                )}
              </nav>
            </section>
          )}
          {playerWorkspace && (captainSection || playerSection) && (
            <section
              className={styles.captainSection}
              aria-labelledby="player-workspace-heading"
            >
              <h3 id="player-workspace-heading" className="eyebrow">
                {tr("PLAYER WORKSPACE")}
              </h3>
              <nav className={styles.links} aria-label={tr("PLAYER WORKSPACE")}>
                <Link
                  href={`${base}/player/practice`}
                  aria-current={
                    playerSection === "player/practice" ? "page" : undefined
                  }
                >
                  {tr("Practice sheet")}
                </Link>
                <Link
                  href={`${base}/player/availability`}
                  aria-current={
                    playerSection === "player/availability" ? "page" : undefined
                  }
                >
                  {tr("Season timetable")}
                </Link>
              </nav>
            </section>
          )}
        </aside>
        <div className="workspace-main">{children}</div>
      </div>
    );
  return (
    <div className="public-tournament" ref={shell}>
      <div
        className="event-context"
        ref={context}
        data-scroll-hidden={hideContext}
      >
        <div className="event-identity">
          <Link href="/tournaments" className="context-link">
            {tr("Tournaments")}
          </Link>
          <span aria-hidden="true">/</span>
          <Link href={base} className="context-link" title={name}>
            {name}
          </Link>
        </div>
        <TournamentNavigation
          slug={slug}
          liveDraft={liveDraft}
          archived={archived}
          mobileMenu
          pickem={pickem}
        />
        {captainWorkspace && !playerWorkspace && (
          <Link className="button secondary" href={`${base}/team`}>
            {tr("CAPTAIN WORKSPACE")}
          </Link>
        )}
      </div>
      <div className="event-content">{children}</div>
    </div>
  );
}
