// Forms is a foundation domain: which files a file input accepts, and why it
// refuses the others. Pure and total — it reads a file's name, type and size and
// nothing else — so the same rules run for a file chosen through the OS picker, a
// file dropped on a zone, and a file a test invents, with no `File` and no DOM.
//
// The alternative was to ask the browser: `input.accept` is not readable as a
// matcher, and a browser's own judgement of "is this file the right type" is
// exactly the judgement a drop zone has to make before the drop.
//
// A rejection carries a reason code, never a sentence: the copy for "that file is
// 40 MB" belongs to the host's language, and a component that hard-coded it would
// be wrong in every other one.
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

/** What the rules read: a browser `File`, or any object with its name, type and
 * size — which is what a test or a server passes. */
export interface FileLike {
  /** The file name, with its extension. */
  readonly name: string;
  /** The MIME type, like `"image/png"`; empty when the platform does not know it. */
  readonly type: string;
  /** The size in bytes. */
  readonly size: number;
}

/** One token of an `accept` list, read once so matching is not a string search
 * per file. */
export type AcceptPattern =
  /** The single wildcard, which accepts anything. */
  | { readonly kind: "any" }
  /** A MIME type, with `/*` allowed on the subtype: `"image/*"` is the
   * "any image" case. `type` is lowercase and complete. */
  | { readonly kind: "mime"; readonly type: string }
  /** An extension, lowercase and with its dot: `".pdf"`. */
  | { readonly kind: "extension"; readonly suffix: string };

/** Why a file was refused. The built-in codes are stable; the open end is the
 * host's own `validate` result. */
export type FileRejectCode = "type" | "size" | "count" | (string & {});

/** A file that did not pass, with every reason it failed. */
export interface FileRejection<F extends FileLike = FileLike> {
  readonly file: F;
  /** Every reason, in the order they are checked. A file can be both the wrong
   * type and too large, and the host should be able to say both. */
  readonly codes: readonly FileRejectCode[];
}

/** The checks a file input runs on every file it is given. */
export interface FileRules<F extends FileLike = FileLike> {
  /** The files to accept, as the `accept` attribute spells it: MIME types,
   * wildcards (`"image/*"`) and extensions (`".pdf"`), comma separated or as a
   * list. Absent accepts anything. */
  readonly accept?: string | readonly string[];
  /** Whether more than one file may arrive. Absent means one, like the native
   * attribute: a control that accepted five files because `multiple` was merely
   * omitted would be a file input that never told anyone. */
  readonly multiple?: boolean;
  /** The most files accepted at a time, when `multiple` is on. */
  readonly maxFiles?: number;
  /** The smallest size accepted, in bytes. */
  readonly minSize?: number;
  /** The largest size accepted, in bytes. */
  readonly maxSize?: number;
  /** A check of the host's own: return a reason code to reject the file. It runs
   * only on files that passed the checks above, so it may read the content. */
  readonly validate?: (file: F) => FileRejectCode | null | undefined | void;
}

/** The MIME type without parameters: `"text/csv; charset=utf-8"` is `text/csv`. */
function essence(type: string): string {
  return (type.split(";")[0] ?? "").trim().toLowerCase();
}

/**
 * Reads an `accept` list into patterns.
 *
 * Tokens that are neither a MIME type nor an extension are dropped, which is what
 * browsers do with them: `"image"` is a word, not a pattern, and matching it as
 * one would accept a file whose type happens to start with those letters.
 */
export function parseAccept(
  accept: string | readonly string[] | undefined,
): readonly AcceptPattern[] {
  if (accept === undefined) {
    return [];
  }
  const tokens = typeof accept === "string" ? accept.split(",") : accept;
  const patterns: AcceptPattern[] = [];
  for (const raw of tokens) {
    const token = raw.trim().toLowerCase();
    if (token === "*" || token === "*/*") {
      patterns.push({ kind: "any" });
      continue;
    }
    if (token.startsWith(".") && token.length > 1) {
      patterns.push({ kind: "extension", suffix: token });
      continue;
    }
    // The subtype may be a star: `image/*` is the "any image" case, and a token
    // that fails here is not a pattern at all.
    if (/^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+*-]+$/.test(token)) {
      patterns.push({ kind: "mime", type: token });
    }
  }
  return patterns;
}

/** Whether one pattern accepts the file. */
function patternAccepts(file: FileLike, pattern: AcceptPattern): boolean {
  switch (pattern.kind) {
    case "any":
      return true;
    case "extension":
      return file.name.toLowerCase().endsWith(pattern.suffix);
    case "mime": {
      const type = essence(file.type);
      if (type === "") {
        // The platform does not know the type. An extension can still match, and
        // a host that lists only MIME types has to say "I cannot tell" — which
        // here is "no", so a .csv reported as an empty type is refused rather
        // than accepted by a rule that never ran.
        return false;
      }
      if (pattern.type.endsWith("/*")) {
        return type.startsWith(pattern.type.slice(0, -1));
      }
      return type === pattern.type;
    }
  }
}

/**
 * Whether a file matches an `accept` list. Extensions match the name, so a
 * `.csv` that Windows reports as `application/vnd.ms-excel` still matches
 * `".csv"`; MIME patterns match the type without its parameters, so
 * `"text/csv"` matches `text/csv; charset=utf-8`.
 */
export function matchesAccept(
  file: FileLike,
  accept: string | readonly string[] | undefined,
): boolean {
  const patterns = parseAccept(accept);
  return patterns.length === 0 || patterns.some((pattern) => patternAccepts(file, pattern));
}

/** How many files one arrival may add. */
function fileLimit(rules: Pick<FileRules<FileLike>, "multiple" | "maxFiles">): number {
  if (rules.multiple !== true) {
    return Math.min(1, rules.maxFiles ?? 1);
  }
  return rules.maxFiles ?? Number.POSITIVE_INFINITY;
}

/**
 * Splits files into the ones the rules accept and the ones they refuse, keeping
 * the order they arrived in: when too many come at once, the first ones that pass
 * are the ones kept, because that is the order a person picked them.
 *
 * A host's `validate` that throws is not caught here. A rule that throws is a
 * bug in the rule, and swallowing it would turn "my duplicate check crashed" into
 * a file that silently joins the list.
 */
export function readFiles<F extends FileLike>(
  files: readonly F[],
  rules: FileRules<F> = {},
): { readonly accepted: readonly F[]; readonly rejected: readonly FileRejection<F>[] } {
  const limit = fileLimit(rules);
  const accepted: F[] = [];
  const rejected: FileRejection<F>[] = [];
  for (const file of files) {
    const codes: FileRejectCode[] = [];
    if (!matchesAccept(file, rules.accept)) {
      codes.push("type");
    }
    if (rules.maxSize !== undefined && file.size > rules.maxSize) {
      codes.push("size");
    }
    if (rules.minSize !== undefined && file.size < rules.minSize) {
      codes.push("size");
    }
    // The host's check runs only on files that passed the cheap ones, so a
    // duplicate scan does not run on a file that is already the wrong type.
    const custom = codes.length === 0 ? rules.validate?.(file) : undefined;
    if (typeof custom === "string" && custom !== "") {
      codes.push(custom);
    }
    if (codes.length === 0 && accepted.length >= limit) {
      codes.push("count");
    }
    if (codes.length > 0) {
      rejected.push({ file, codes });
    } else {
      accepted.push(file);
    }
  }
  return { accepted, rejected };
}
