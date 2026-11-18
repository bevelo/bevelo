// Saves a data URL as a file. Shared by every example that exports a PNG.

/**
 * Saves a data URL as a file: an anchor with the download attribute, clicked once.
 *
 * A data URL needs no object URL and no revoke, and nothing outlives the call. The anchor is appended
 * and removed again, so the click works in every engine and leaves nothing in the tree.
 */
export function downloadDataUrl(dataUrl: string, filename: string): void {
  const anchor = document.createElement("a");
  anchor.href = dataUrl;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
}
