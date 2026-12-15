"use client";

import { createContext, useSyncExternalStore, type ReactNode } from "react";
import { useAppTranslations } from "@/i18n/shared";
import { WorkspaceTabs } from "./workspace-tabs";
import styles from "./team-workspace.module.css";

type View = "roster" | "groups" | "schedule";
export const TeamManagementView = createContext<View>("groups");

function currentView(): View {
  if (location.hash === "#groups") return "groups";
  if (location.hash === "#schedule") return "schedule";
  return "roster";
}
function subscribe(listener: () => void) {
  window.addEventListener("hashchange", listener);
  return () => window.removeEventListener("hashchange", listener);
}
function selectView(view: View) {
  if (currentView() === view) return;
  history.pushState(
    null,
    "",
    view === "roster" ? location.pathname + location.search : "#" + view,
  );
  window.dispatchEvent(new Event("hashchange"));
}

export function TeamManagementWorkspace({
  summary,
  directory,
  children,
}: {
  summary?: {
    total: number;
    published: number;
    unassigned: number;
    hasGroups: boolean;
  };
  directory: ReactNode;
  children: ReactNode;
}) {
  const tr = useAppTranslations();
  const view = useSyncExternalStore(
    subscribe,
    currentView,
    () => "roster" as const,
  );
  return (
    <TeamManagementView value={view}>
      <div className={`team-management-workspace ${styles.workspace}`}>
        <div className={styles.tabBar}>
          <WorkspaceTabs
            id="team-management"
            label="Team management"
            appearance="line"
            value={view}
            onChange={selectView}
            items={[
              { value: "roster", label: tr("Team list"), literal: true },
              { value: "groups", label: tr("Group assignments"), literal: true },
              {
                value: "schedule",
                label: tr("Automatic group schedule"),
                literal: true,
              },
            ]}
          />
          {summary && summary.total > 0 && (
            <div className={styles.kpiPills}>
              <span className={styles.kpiPill}>
                <span
                  className={styles.kpiDot}
                  data-ok={summary.published === summary.total || undefined}
                  aria-hidden="true"
                />
                {tr("Published")}{" "}
                <b>
                  {summary.published} / {summary.total}
                </b>
              </span>
              {summary.hasGroups && (
                <span className={styles.kpiPill}>
                  <span
                    className={styles.kpiDot}
                    data-ok={summary.unassigned === 0 || undefined}
                    data-warn={summary.unassigned > 0 || undefined}
                    aria-hidden="true"
                  />
                  {tr("Unassigned teams")} <b>{summary.unassigned}</b>
                </span>
              )}
            </div>
          )}
        </div>
        <div
          role="tabpanel"
          id="team-management-panel"
          aria-labelledby={`team-management-${view}`}
        >
          <div hidden={view !== "roster"}>{directory}</div>
          <div hidden={view === "roster"} className={styles.stages}>
            {children}
          </div>
        </div>
      </div>
    </TeamManagementView>
  );
}
