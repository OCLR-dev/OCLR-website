/** Small utility icons shared by the private practice and timetable controls. */
export function SheetIcon({
  kind,
}: {
  kind:
    | "reload"
    | "delete"
    | "undo"
    | "save"
    | "help"
    | "expand"
    | "fullscreen"
    | "fullscreen-exit"
    | "check"
    | "ban"
    | "copy"
    | "upload"
    | "download"
    | "export"
    | "shield"
    | "note"
    | "comment"
    | "lineup";
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="18"
      height="18"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {kind === "note" ? (
        <path d="M13.5 5.5 18 10m-13 5L15.6 4.4a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4ZM13 20h7" />
      ) : kind === "comment" ? (
        <path d="M4 5h16v11H9l-5 4V5Zm4 4h8m-8 3h5" />
      ) : kind === "lineup" ? (
        <>
          <circle cx="9" cy="8" r="3" />
          <path d="M3 20v-2a6 6 0 0 1 12 0v2M16 5.3a3 3 0 0 1 0 5.4M18 14a5 5 0 0 1 3 4.6V20" />
        </>
      ) : kind === "shield" ? (
        <path d="M12 3 4 6v5c0 5 3 8 8 10 5-2 8-5 8-10V6Z M12 8v4m0 3h.01" />
      ) : kind === "upload" || kind === "download" ? (
        <>
          <path d="M4 16v4h16v-4M12 4v11" />
          <path d={kind === "upload" ? "m7 9 5-5 5 5" : "m7 10 5 5 5-5"} />
        </>
      ) : kind === "export" ? (
        <>
          <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z" />
          <path d="M14 3v5h5M12 11v6m-2.5-2.5L12 17l2.5-2.5" />
        </>
      ) : kind === "reload" ? (
        <>
          <path d="M20 7v5h-5M4 17v-5h5" />
          <path d="M6.1 7a7 7 0 0 1 11.6-1L20 9M4 15l2.3 3A7 7 0 0 0 17.9 17" />
        </>
      ) : kind === "delete" ? (
        <>
          <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5m4-5v5" />
        </>
      ) : kind === "undo" ? (
        <>
          <path d="M9 5 4 10l5 5M4 10h10a6 6 0 0 1 6 6v3" />
        </>
      ) : kind === "save" ? (
        <>
          <path d="M5 3h12l4 4v14H3V3h2ZM7 3v6h10V3M7 21v-8h10v8" />
        </>
      ) : kind === "help" ? (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 11v6M12 7h.01" />
        </>
      ) : kind === "check" ? (
        <path d="m5 12 4 4L19 6" />
      ) : kind === "ban" ? (
        <>
          <circle cx="12" cy="12" r="8" />
          <path d="m6.3 6.3 11.4 11.4" />
        </>
      ) : kind === "copy" ? (
        <>
          <rect x="9" y="9" width="12" height="12" rx="2" />
          <path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1" />
        </>
      ) : kind === "fullscreen" ? (
        <path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5" />
      ) : kind === "fullscreen-exit" ? (
        <path d="M4 9h5V4m11 5h-5V4M9 20v-5H4m11 5v-5h5" />
      ) : (
        <path d="m6 9 6 6 6-6" />
      )}
    </svg>
  );
}
