// The file input's pure decisions, on their own.
//
// The rules a chosen file and a dropped file are judged by have to be the same
// lines of code, or the two paths drift and a file is refused by the picker and
// accepted by the drop zone. They live here so the primitive can state them
// once. (`components/file-input.ts` still carries its own copy for the
// view-based path Vue/Svelte/Web use until they migrate; the two are kept
// identical by test, and the legacy copy goes when the component does.)
//
// Nothing here touches a DOM global: a `File` is read through the properties it
// has (name, size, type) and a list is read by index, so the module stays pure.
//
// @experimental — the shape may change in any minor release; it becomes @stable when a component ships on it.

/** Every reason a built-in check can give; `validate` may add its own. */
export const FILE_REJECTION_REASONS = [
  "file-type",
  "file-too-large",
  "file-too-small",
  "too-many-files",
] as const;

/**
 * Why a file was refused: one of the built-in reasons, or the string a host's
 * `validate` returned.
 */
export type FileRejectionReason =
  | (typeof FILE_REJECTION_REASONS)[number]
  | (string & {});

/** A refused file with every reason it failed, in the order they are checked. */
export type FileRejection = {
  /** The file that failed. It never joins the list. */
  readonly file: File;
  /** Every reason, in check order: type, size, `validate`, then the count. */
  readonly reasons: readonly FileRejectionReason[];
};

/** What a host's `validate` receives about the choice the file arrived in. */
export type FileValidationContext = {
  /** The files of this same batch accepted before this one. */
  readonly accepted: readonly File[];
  /** The files the input holds before this batch. */
  readonly files: readonly File[];
};

/**
 * A check of the host's own. Return a reason, like `"duplicate"`, to refuse
 * the file, or `null`/`undefined` to accept it.
 */
export type FileValidator = (
  file: File,
  context: FileValidationContext,
) => string | null | undefined;

/** The rules one batch of files is judged by. */
export type FileValidationRules = {
  /** HTML accept syntax: extensions, exact MIME types, or type wildcards. */
  accept?: string;
  /** Whether the list keeps more than one file. */
  multiple?: boolean;
  /** Most files the list may hold; 0 means no limit. */
  maxFiles?: number;
  /** Largest accepted file in bytes; 0 means no limit. */
  maxSize?: number;
  /** Smallest accepted file in bytes; 0 means no minimum. */
  minSize?: number;
  /** Runs after the built-in checks, for files that passed them. */
  validate?: FileValidator;
  /** The files already chosen; `maxFiles` counts them. */
  files?: readonly File[];
};

/** What a batch resolves to: the files that join the list and the ones that do not. */
export type FileValidationResult = {
  readonly accepted: File[];
  readonly rejected: FileRejection[];
};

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

/** Every built-in reason a file fails; an empty list means it passed. */
export function rejectionReasonsFor(
  file: File,
  options: { accept: string; maxSize: number; minSize?: number },
): FileRejectionReason[] {
  const reasons: FileRejectionReason[] = [];
  const minSize = options.minSize ?? 0;
  if (!acceptsFile(file, options.accept)) {
    reasons.push("file-type");
  }
  if (options.maxSize > 0 && file.size > options.maxSize) {
    reasons.push("file-too-large");
  }
  if (minSize > 0 && file.size < minSize) {
    reasons.push("file-too-small");
  }
  return reasons;
}

/** The first reason a file is refused for, or undefined when it is accepted. */
export function rejectionFor(
  file: File,
  options: { accept: string; maxSize: number; minSize?: number },
): FileRejectionReason | undefined {
  return rejectionReasonsFor(file, options)[0];
}

/**
 * Splits a batch into the files it accepts and the ones it refuses, each with
 * every reason it failed.
 *
 * Files keep their order. The type and size checks run first, then the host's
 * `validate` on files that passed them, then the count: the first files that
 * pass the other checks join the list until it is full, and the rest are
 * refused with `too-many-files`.
 */
export function validateFiles(
  input: readonly File[],
  rules: FileValidationRules,
): FileValidationResult {
  const accepted: File[] = [];
  const rejected: FileRejection[] = [];
  const files = rules.files ?? [];
  const maxFiles = rules.maxFiles ?? 0;
  const room =
    rules.multiple === true
      ? maxFiles > 0
        ? Math.max(0, maxFiles - files.length)
        : Number.POSITIVE_INFINITY
      : 1;
  for (const file of input) {
    const reasons = rejectionReasonsFor(file, {
      accept: rules.accept ?? "",
      maxSize: rules.maxSize ?? 0,
      minSize: rules.minSize ?? 0,
    });
    // A host check runs only on files that passed ours, so it can be costly.
    if (reasons.length === 0 && rules.validate !== undefined) {
      const custom = rules.validate(file, { accepted, files });
      if (custom) {
        reasons.push(custom);
      }
    }
    if (reasons.length === 0 && accepted.length >= room) {
      reasons.push("too-many-files");
    }
    if (reasons.length === 0) {
      accepted.push(file);
    } else {
      rejected.push({ file, reasons });
    }
  }
  return { accepted, rejected };
}

/** Reads a FileList (or any array-like) without assuming it is one. */
export function filesFrom(list: FileList | null | undefined): File[] {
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
