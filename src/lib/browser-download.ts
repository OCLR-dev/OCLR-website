export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const download = document.createElement("a");
  download.href = url;
  download.download = filename;
  document.body.append(download);
  download.click();
  download.remove();
  // Let the browser read the URL before releasing it.
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
