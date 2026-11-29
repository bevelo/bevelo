// The pure logic of the `file-input` component, extracted ahead of the legacy
// component layer's retirement: the primitives are the only consumers, and the
// logic is theirs — DOM-free, testable without a render. Nothing here imports
// the legacy component machinery.

// A file input: a hidden native input, a labelled picker button, a list of the
// files chosen so far and an optional drop zone.
//
// The native input is still what opens the OS picker and what carries the
// accept/multiple attributes a form needs, but it is never the thing a user
// sees. Validation happens once, in one function, so a file chosen through the
// picker and a file dropped on the zone go through exactly the same accept and
// maxSize rules and produce exactly the same rejections.
//
// Nothing here throws at the host: callbacks are called inside a try/catch, and
// a rejected file is reported through onReject with a reason code rather than an
// exception.
//
// @stable — follows semver.


export const FILE_REJECTION_REASONS = [
  "file-type",
  "file-too-large",
  "file-too-small",
  "too-many-files",
] as const;

/** Why a file was refused: it did not match accept, or its size was outside the
 * limit. The open end is a host `validate` result on the headless path. */
export type FileRejectionReason =
  | (typeof FILE_REJECTION_REASONS)[number]
  | (string & {});

/** Whether a file matches an accept string (comma separated, as in HTML). */
export function acceptsFile(file: File, accept: string): boolean {
  const tokens = accept
    .split(",")
    .map((token) => token.trim().toLowerCase())
    .filter((token) => token !== "");
  if (tokens.length === 0) {
    return true;
  }
  const type = (file.type || "").toLowerCase();
  const name = file.name.toLowerCase();
  for (const token of tokens) {
    if (token.startsWith(".")) {
      if (name.endsWith(token)) {
        return true;
      }
      continue;
    }
    if (token.endsWith("/*")) {
      // "image/" so "image/png" and "image/svg+xml" both match.
      if (type.startsWith(token.slice(0, -1))) {
        return true;
      }
      continue;
    }
    if (type === token) {
      return true;
    }
  }
  return false;
}

/** Human-readable byte count: 1536 -> "1.5 KB", 2048 -> "2 KB". */
export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return "0 B";
  }
  const units = ["B", "KB", "MB", "GB", "TB"] as const;
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  if (unit === 0) {
    return `${Math.round(value)} B`;
  }
  const rounded = Math.round(value * 10) / 10;
  const text = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
  return `${text} ${units[unit]}`;
}

/** The reason a file is refused, or undefined when it is accepted. */
export function rejectionFor(
  file: File,
  options: { accept: string; maxSize: number },
): FileRejectionReason | undefined {
  if (!acceptsFile(file, options.accept)) {
    return "file-type";
  }
  if (options.maxSize > 0 && file.size > options.maxSize) {
    return "file-too-large";
  }
  return undefined;
}

export type FileInputStates = "idle" | "dragover";

export interface FileInputEvents {
  enter: undefined;
  leave: undefined;
  drop: undefined;
}

export interface FileInputContext {
  /** Empty: the state name is the whole drag fact. */
  readonly dragging: boolean;
}

/** Reads a FileList (or any array-like) without assuming it is one. */
function filesFrom(list: FileList | null | undefined): File[] {
  if (!list) {
    return [];
  }
  const files: File[] = [];
  for (let index = 0; index < list.length; index += 1) {
    const file = list[index];
    if (file) {
      files.push(file);
    }
  }
  return files;
}

