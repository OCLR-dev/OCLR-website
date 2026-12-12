"use client";

import { useAppTranslations } from "@/i18n/shared";

import Link from "./pending-link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { Avatar } from "./avatar";
import { OclrLogo } from "./oclr-logo";
import { ThemeControl } from "./theme-control";
import type { Theme, ThemePreference, Appearance } from "@/lib/preferences";
import type { WorkspaceEdition } from "@/lib/tournament-reads";
import { AppearanceControl } from "./appearance-control";
import { LanguageControl } from "./language-control";
import { useMobileHeaderScroll } from "./use-mobile-header-scroll";
type Account = {
  osuId: number;
  username: string;
  staff?: boolean;
  developer?: boolean;
  streaming?: boolean;
  workspaceEditions?: WorkspaceEdition[];
};
function AccountControl({
  user,
  path,
  onOpen,
}: {
  user: Account;
  path: string;
  onOpen: () => void;
}) {
  const tr = useAppTranslations();

  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const last = useRef(false);
  const id = useId();
  const routeSlug = /^\/(?:tournaments|admin\/tournaments|streaming)\/([^/]+)/.exec(
    path,
  )?.[1];
  const currentEdition = user.workspaceEditions?.find(
    ({ slug }) => slug === routeSlug,
  );
  const items: { href: string; label: string; edition?: string }[] = [
    { href: "/dashboard", label: tr("Player dashboard") },
  ];
  for (const [access, base, page, label] of [
    ["player", "/tournaments", "player/practice", tr("PLAYER WORKSPACE")],
    ["captain", "/tournaments", "team", tr("CAPTAIN WORKSPACE")],
    [
      "mappools",
      "/admin/tournaments",
      "mappools",
      tr("Mappool administration"),
    ],
    ["fixtures", "/admin/tournaments", "matches", tr("Fixtures & results")],
    ["streaming", "/admin/tournaments", "streaming", tr("Streaming tasks")],
  ] as const) {
    const edition = currentEdition?.[access]
      ? currentEdition
      : user.workspaceEditions?.find((entry) => entry[access]);
    if (edition)
      items.push({
        href: `${base}/${edition.slug}/${page}`,
        label,
        edition: edition.name,
      });
  }
  if (user.staff) {
    items.push({ href: "/admin", label: tr("Staff dashboard") });
    if (user.developer)
      items.push({ href: "/developer", label: tr("Developer API access") });
    if (user.streaming)
      items.push({ href: "/streaming", label: tr("Streaming API access") });
  }
  const isCurrent = (href: string) =>
    path === href || path.startsWith(`${href}/`);
  useEffect(() => {
    if (!open) return;
    const items =
      root.current!.querySelectorAll<HTMLAnchorElement>('[role="menuitem"]');
    items[last.current ? items.length - 1 : 0]?.focus();
    function outside(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    function escape(event: globalThis.KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        setOpen(false);
        trigger.current?.focus();
      }
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  const content = (
    <>
      <Avatar osuId={user.osuId} username={user.username} />
      <span className="account-label">{tr("Dashboard")}</span>
    </>
  );
  if (items.length === 1)
    return (
      <Link
        href="/dashboard"
        className="button secondary account-control"
        title={user.username}
        aria-current={isCurrent("/dashboard") ? "page" : undefined}
        onClick={onOpen}
      >
        {content}
      </Link>
    );
  function keyboard(event: KeyboardEvent<HTMLDivElement>) {
    const items = [
      ...root.current!.querySelectorAll<HTMLAnchorElement>('[role="menuitem"]'),
    ];
    const current = items.indexOf(document.activeElement as HTMLAnchorElement);
    const index =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? items.length - 1
          : event.key === "ArrowDown"
            ? (current + 1) % items.length
            : event.key === "ArrowUp"
              ? (current - 1 + items.length) % items.length
              : -1;
    if (index >= 0) {
      event.preventDefault();
      items[index]?.focus();
    }
    if (event.key === "Tab") setOpen(false);
    if (event.key === " ") {
      event.preventDefault();
      (event.target as HTMLAnchorElement).click();
    }
  }
  return (
    <div
      className="account-menu"
      ref={root}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <button
        type="button"
        className="secondary account-control"
        ref={trigger}
        title={user.username}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={id}
        data-active={items.some(({ href }) => isCurrent(href)) || undefined}
        onClick={() => {
          last.current = false;
          onOpen();
          setOpen(!open);
        }}
        onKeyDown={(event) => {
          if (["ArrowDown", "ArrowUp"].includes(event.key)) {
            event.preventDefault();
            last.current = event.key === "ArrowUp";
            onOpen();
            setOpen(true);
          }
        }}
      >
        {content}
        <svg
          aria-hidden="true"
          className="account-chevron"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="m4 6 4 4 4-4" />
        </svg>
      </button>
      <div
        hidden={!open}
        style={{ display: open ? undefined : "none" }}
        className="account-dropdown"
        id={id}
        role="menu"
        aria-label={tr("Dashboards")}
        onKeyDown={keyboard}
      >
        {items.map(({ href, label, edition }) => (
          <Link
            key={href}
            href={href}
            role="menuitem"
            tabIndex={-1}
            aria-current={isCurrent(href) ? "page" : undefined}
            onClick={() => setOpen(false)}
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              {href === "/admin" ? (
                <path d="m10 2 6 2.5V9c0 4-3 7-6 9-3-2-6-5-6-9V4.5L10 2Z" />
              ) : (
                <>
                  <circle cx="10" cy="6" r="3" />
                  <path d="M4 17v-1a6 6 0 0 1 12 0v1" />
                </>
              )}
            </svg>
            <span className="account-link-label">
              {label}
              {edition && (
                <small className="account-link-edition">{edition}</small>
              )}
            </span>
          </Link>
        ))}
      </div>
    </div>
  );
}
export function Header({
  remote = false,
  user,
  themePreference,
  systemTheme,
  appearance = "default",
  defaultAppearance = "default",
  appearancePreference,
}: {
  remote?: boolean;
  user: Account | null;
  themePreference: ThemePreference;
  systemTheme: Theme;
  appearance?: Appearance;
  defaultAppearance?: Appearance;
  appearancePreference?: Appearance;
}) {
  const tr = useAppTranslations();

  const links: {
    href: string;
    label: string;
    children?: { href: string; label: string }[];
  }[] = [
    { href: "/", label: tr("navigation_home") },
    {
      href: "/tournaments",
      label: tr("Tournaments"),
      children: [
        { href: "/tournaments/s11", label: tr("S11 · Nebula Bloom") },
        { href: "/tournaments/s10", label: tr("S10 · Skyline Pop") },
        { href: "/tournaments/s9", label: tr("S9 · Glacier Blue") },
        { href: "/tournaments/s8", label: tr("S8 · Sakura Circuit") },
        { href: "/tournaments/s7", label: tr("S7 · Graphite Arena") },
        { href: "/tournaments/s6", label: tr("S6 · Orbital Pulse") },
        { href: "/tournaments/s5", label: tr("S5 · Prism Overture") },
        { href: "/tournaments/s4", label: tr("S4 · Azure Brush") },
        { href: "/tournaments/s3", label: tr("S3 · Frost Waltz") },
        { href: "/tournaments/s2", label: tr("S2 · Verdant Prelude") },
        { href: "/tournaments/s1", label: tr("S1 · Chromatic Origins") },
      ],
    },
    {
      href: "/ranking",
      label: tr("Ranking"),
      children: [
        { href: "/ranking/performance", label: tr("Performance") },
        { href: "/ranking/team", label: tr("Teams") },
        { href: "/ranking/beatmap", label: tr("Beatmap") },
        { href: "/ranking/career", label: tr("Career") },
        { href: "/ranking/dominance", label: tr("Dominance graph") },
      ],
    },
    {
      href: "/docs",
      label: tr("Resources"),
      children: [
        { href: "/docs/news", label: tr("Announcements") },
        { href: "/docs/article", label: tr("Articles") },
        { href: "/docs/about", label: tr("About") },
      ],
    },
    {
      href: "/amusement",
      label: tr("Entertainment"),
      children: [
        { href: "/amusement/liru", label: tr("Mascot") },
        { href: "/amusement/gallery", label: tr("Gallery") },
        { href: "/amusement/chess", label: tr("Chess") },
      ],
    },
  ];
  const [open, setOpen] = useState(false);
  const [expandedGroup, setExpandedGroup] = useState<string | null>(null);
  const navigationId = useId();
  const path = usePathname() ?? "/";
  const header = useRef<HTMLElement>(null);
  const scrollHidden = useMobileHeaderScroll(header, open, path);
  const menuTrigger = useRef<HTMLButtonElement>(null);
  const navigation = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    if (navigation.current) navigation.current.scrollTop = 0;
    function outside(event: PointerEvent) {
      const target = event.target as Node;
      if (target instanceof Element && target.closest(".mobile-menu-backdrop"))
        return;
      if (
        !navigation.current?.contains(target) &&
        !menuTrigger.current?.contains(target)
      )
        setOpen(false);
    }
    function escape(event: globalThis.KeyboardEvent) {
      if (event.key !== "Escape") return;
      if (
        navigation.current?.querySelector(
          '[aria-haspopup="menu"][aria-expanded="true"]',
        )
      )
        return;
      event.preventDefault();
      setOpen(false);
      menuTrigger.current?.focus();
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  return (
    <header
      className="site-header"
      ref={header}
      data-player-dashboard={path === "/dashboard" || undefined}
      data-scroll-hidden={scrollHidden && !open}
    >
      <div className="nav-wrap">
        <Link href="/" className="brand" aria-label={tr("OCLR home")}>
          <OclrLogo />
        </Link>
        <button
          type="button"
          ref={menuTrigger}
          className="menu-toggle secondary"
          aria-label={open ? tr("Close") : tr("Menu")}
          aria-expanded={open}
          aria-controls="header-menu-panel"
          onClick={() => {
            setExpandedGroup(null);
            setOpen(!open);
          }}
        >
          <svg
            aria-hidden="true"
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
          >
            <path
              d={open ? "m6 6 12 12M6 18 18 6" : "M4 6h16M4 12h16M4 18h16"}
            />
          </svg>
        </button>
        {open && (
          <button
            type="button"
            className="mobile-menu-backdrop"
            aria-label={tr("Close")}
            tabIndex={-1}
            onClick={() => {
              setOpen(false);
              menuTrigger.current?.focus();
            }}
          />
        )}
        <div
          id="header-menu-panel"
          className={open ? "header-menu-panel open" : "header-menu-panel"}
          ref={navigation}
          onBlur={(event) => {
            if (
              window.matchMedia("(max-width: 760px)").matches &&
              event.relatedTarget &&
              !event.currentTarget.contains(event.relatedTarget) &&
              !menuTrigger.current?.contains(event.relatedTarget)
            )
              setOpen(false);
          }}
        >
          <nav
            id="main-navigation"
            aria-label={tr("Main navigation")}
            className={open ? "main-nav open" : "main-nav"}
          >
            {links.map(({ href, label, children }) => {
              const current =
                href === "/"
                  ? path === "/"
                  : path === href || path.startsWith(`${href}/`);
              if (!children)
                return (
                  <Link
                    key={href}
                    href={href}
                    aria-current={current ? "page" : undefined}
                    onClick={() => setOpen(false)}
                  >
                    {label}
                  </Link>
                );
              const groupId = `${navigationId}${href.replaceAll("/", "-")}`;
              const expanded = open && expandedGroup === href;
              return (
                <div className="nav-item" key={href}>
                  <Link
                    id={groupId}
                    href={href}
                    aria-current={current ? "page" : undefined}
                    onClick={() => setOpen(false)}
                  >
                    {label}
                  </Link>
                  <button
                    type="button"
                    className="nav-submenu-toggle"
                    aria-labelledby={groupId}
                    aria-controls={`${groupId}-submenu`}
                    aria-expanded={expanded}
                    onClick={() => setExpandedGroup(expanded ? null : href)}
                  >
                    <svg
                      aria-hidden="true"
                      width="16"
                      height="16"
                      viewBox="0 0 16 16"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.75"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="m4 6 4 4 4-4" />
                    </svg>
                  </button>
                  <div
                    id={`${groupId}-submenu`}
                    className={
                      children.length > 8
                        ? "nav-dropdown nav-dropdown-scroll"
                        : "nav-dropdown"
                    }
                  >
                    <div className="nav-dropdown-inner">
                      {children.map((child) => (
                        <Link
                          key={child.href}
                          href={child.href}
                          aria-current={
                            path === child.href ||
                            path.startsWith(`${child.href}/`)
                              ? "page"
                              : undefined
                          }
                          onClick={() => setOpen(false)}
                        >
                          {child.label}
                        </Link>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })}
          </nav>
          <div
            className="site-preferences"
            role="group"
            aria-label={tr("Settings")}
            onFocusCapture={() => {
              if (!window.matchMedia("(max-width: 760px)").matches)
                setOpen(false);
            }}
          >
            <p className="mobile-preference-heading">{tr("Settings")}</p>
            <AppearanceControl
              key={`${defaultAppearance}:${appearancePreference ?? "site"}`}
              initialAppearance={appearance}
              defaultAppearance={defaultAppearance}
              initialPreference={appearancePreference}
            />
            <ThemeControl
              initialPreference={themePreference}
              initialSystemTheme={systemTheme}
            />
            <LanguageControl />
          </div>
        </div>
        <div
          className="nav-actions"
          role="group"
          aria-label={tr("Account actions")}
        >
          {remote ? (
            <Link
              href="/remote"
              className="button secondary account-control"
              aria-label={tr("Remote connection")}
              title={tr("Remote connection")}
            >
              {user && <Avatar osuId={user.osuId} username={user.username} />}
              {!user && (
                <svg
                  className="account-connection-icon"
                  aria-hidden="true"
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                >
                  <path d="m10 13 4-4M8 16l-1 1a4 4 0 0 1-6-6l4-4a4 4 0 0 1 6 0m2 1 1-1a4 4 0 0 1 6 6l-4 4a4 4 0 0 1-6 0" />
                </svg>
              )}
              <span className="account-label" title={user?.username}>
                {user?.username ?? tr("Remote connection")}
              </span>
            </Link>
          ) : user ? (
            <AccountControl
              key={path}
              user={user}
              path={path}
              onOpen={() => setOpen(false)}
            />
          ) : (
            <Link
              href="/login"
              className="button nav-login"
              aria-label={tr("Login with osu!")}
              aria-current={path === "/login" ? "page" : undefined}
              onClick={() => setOpen(false)}
            >
              <span className="login-label">{tr("Login with osu!")}</span>
              <span className="login-short" aria-hidden="true">
                osu!
              </span>
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
