/** Call directly from a user action to preserve clipboard user activation. */
export async function copyTextToClipboard(value: string): Promise<void> {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(value);
      return;
    } catch {
      // Try selection-based copying if clipboard permission was denied.
    }
  }

  // HTTP LAN addresses do not expose the modern Clipboard API.
  // Without that API, this runs synchronously within the original click.
  const previousFocus = document.activeElement;
  const selection = window.getSelection();
  const ranges = selection
    ? Array.from({ length: selection.rangeCount }, (_, index) =>
        selection.getRangeAt(index).cloneRange(),
      )
    : [];
  const input = document.createElement("textarea");
  input.value = value;
  input.readOnly = true;
  input.style.cssText = "position:fixed;top:0;left:0;opacity:0;pointer-events:none";
  document.body.appendChild(input);
  try {
    input.focus({ preventScroll: true });
    input.select();
    input.setSelectionRange(0, value.length);
    if (!document.execCommand("copy")) {
      throw new Error("Clipboard copy failed");
    }
  } finally {
    input.remove();
    if (previousFocus instanceof HTMLElement) {
      previousFocus.focus({ preventScroll: true });
    }
    if (selection) {
      selection.removeAllRanges();
      ranges.forEach((range) => selection.addRange(range));
    }
  }
}

/** Copy the visible cells as an HTML table and as tab-separated text. */
export async function copyTableToClipboard(table: HTMLTableElement) {
  const copy = table.cloneNode(true) as HTMLTableElement;
  const rows = Array.from(copy.rows, (row) =>
    Array.from(row.cells, (cell) => {
      // Keep each cell on one line and keep formula-like titles and names literal.
      const text = (cell.textContent ?? "").replace(/[\t\r\n]+/g, " ");
      const value = /^\s*[=+@-]/u.test(text) ? `'${text}` : text;
      cell.textContent = value;
      return value;
    }).join("\t"),
  );
  const text = rows.join("\n");

  if (navigator.clipboard?.write && typeof ClipboardItem !== "undefined") {
    try {
      await navigator.clipboard.write([
        new ClipboardItem({
          "text/html": new Blob([copy.outerHTML], { type: "text/html" }),
          "text/plain": new Blob([text], { type: "text/plain" }),
        }),
      ]);
      return;
    } catch {
      // The browser may support copying text without rich clipboard access.
    }
  }
  await copyTextToClipboard(text);
}
