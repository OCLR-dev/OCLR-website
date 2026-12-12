export function downloadBlob(
  blob: Blob,
  filename: string,
  revokeAfterMs = 30_000,
) {
  const url = URL.createObjectURL(blob);
  const download = document.createElement("a");
  download.href = url;
  download.download = filename;
  document.body.append(download);
  try {
    download.click();
  } finally {
    download.remove();
    // Let the browser read the URL before releasing it.
    window.setTimeout(() => URL.revokeObjectURL(url), revokeAfterMs);
  }
}
