import * as core from "@ui-kit/core";

/**
 * API reference rows, and the package index the Core reference page renders.
 *
 * Two ports in one module:
 *
 * - lib/reference-rows.ts of the reference docs
 *   (/Users/milo/work/ui-sdk-repo/apps/docs/lib) generates a component's prop
 *   table from the TypeScript types with the compiler's checker. This app has
 *   no compiler at runtime, but it does not need one: a component declares its
 *   props as a runtime schema (defineComponent's factory.props), which is the
 *   same declaration the TypeScript type is derived from. So the rows come from
 *   the schema, and a prop cannot be in the schema and missing from the table.
 * - lib/core-exports.ts reads a package's entry and its package.json and lists
 *   every export, so the reference lists what ships instead of a hand-kept list.
 *   The manifests and the entry files are read at build time through Vite's
 *   ?raw glob, which is this stack's equivalent of that module's readFileSync.
 *
 * The prop table was previously built inline in main.tsx; this is that code,
 * moved here so the component page and the Core reference page share one source.
 */

/** One row of a component's API table. */
export interface ReferenceRow {
  /** The prop name as the schema declares it. */
  readonly name: string;
  /** The runtime kind: boolean, text, number, choice, fn, list or data. */
  readonly kind: string;
  /** The default as one cell of text, or an em dash when the schema gives none. */
  readonly initial: string;
  /**
   * True when the schema declares no default, so the component receives
   * undefined unless the host passes the prop. Every prop is optional in the
   * TypeScript type, so this is the only sense of "required" the contract has.
   */
  readonly required: boolean;
  /** The closed set of values, for a choice prop. */
  readonly choices: readonly string[] | undefined;
}

/** A prop schema entry, as the factory carries it at runtime. */
interface PropEntry {
  readonly kind?: string;
  readonly default?: unknown;
  readonly choices?: readonly string[];
}

/**
 * The factory exported under a component's name. A component's folder name is
 * kebab-case (the package subpath) while core exports camelCase, and switch is
 * exported as switchControl because switch is reserved.
 */
export function exportNameFor(component: string): string {
  if (component === "switch") {
    return "switchControl";
  }
  return component.replace(/-([a-z])/g, (_match, letter: string) => letter.toUpperCase());
}

/** A component's factory, or undefined when core exports no such factory. */
export function factoryFor(component: string): { readonly props?: Record<string, PropEntry> } | undefined {
  const exported = (core as unknown as Record<string, unknown>)[exportNameFor(component)];
  return typeof exported === "function"
    ? (exported as { readonly props?: Record<string, PropEntry> })
    : undefined;
}

/** The default of a prop as one cell of text. */
function initialOf(value: unknown): string {
  if (value === undefined) {
    return "—";
  }
  if (typeof value === "function") {
    return "function";
  }
  if (typeof value === "string") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return value.length === 0 ? "[]" : JSON.stringify(value);
  }
  if (typeof value === "object" && value !== null) {
    return "{…}";
  }
  return String(value);
}

/** A component's props, in the order its schema declares them. */
export function referenceRows(component: string): ReferenceRow[] {
  const spec = factoryFor(component)?.props;
  if (spec === undefined) {
    return [];
  }
  return Object.entries(spec).map(([name, entry]) => ({
    name,
    kind: entry.kind ?? "unknown",
    initial: initialOf(entry.default),
    required: entry.default === undefined,
    choices: entry.choices,
  }));
}

/**
 * A package's modules, from its exports map and its entry file.
 *
 * The two globs below are a build-time read of the workspace: every package
 * manifest and every package entry, as text. Vite inlines them into the bundle,
 * so this is the same information a Node script would read off disk, with no
 * server and no generated intermediate file.
 */
// @ts-expect-error -- Vite's import.meta.glob; vite/client types are not installed in this app.
const sources = import.meta.glob(
  ["../../../../packages/*/package.json", "../../../../packages/*/src/index.ts"],
  { query: "?raw", import: "default", eager: true },
) as Record<string, string>;

/** One module a package exports: a subpath, its file, and the names it re-exports. */
export interface ModuleRow {
  /** The import specifier, e.g. "@ui-kit/core/button" or "@ui-kit/core". */
  readonly specifier: string;
  /** The subpath key in the manifest, "." for the package itself. */
  readonly subpath: string;
  /** The file the subpath points at, relative to the package. */
  readonly file: string;
  /** The values the barrel re-exports from that file, in declaration order. */
  readonly values: readonly string[];
  /** The types the barrel re-exports from that file, in declaration order. */
  readonly types: readonly string[];
  /** Whether the barrel re-exports anything from this file at all. */
  readonly inBarrel: boolean;
}

/** One package: its identity, its description, and the modules it publishes. */
export interface PackageRow {
  readonly name: string;
  readonly description: string;
  /** The package's own entry, which is its module table's first row. */
  readonly entry: ModuleRow;
  /** Every subpath after the entry, in manifest order. */
  readonly modules: readonly ModuleRow[];
}

/** An export list from an entry file: which names, and from which module. */
interface Reexport {
  readonly from: string;
  readonly values: readonly string[];
  readonly types: readonly string[];
}

/** Every explicit re-export in an entry file, in source order. */
function reexports(entry: string): Reexport[] {
  const found: Reexport[] = [];
  const pattern = /export\s+(type\s+)?\{([\s\S]*?)\}\s*from\s*"([^"]+)"/gu;
  for (const match of entry.matchAll(pattern)) {
    const isType = match[1] !== undefined;
    const names = (match[2] ?? "")
      .split(",")
      .map((name) => name.trim())
      .filter((name) => name !== "")
      .map((name) => {
        const aliased = /^(\S+)\s+as\s+(\S+)$/u.exec(name);
        return aliased ? (aliased[2] ?? name) : name;
      });
    const source = (match[3] ?? "").replace(/^\.\//u, "");
    const existing = found.find((row) => row.from === source);
    if (existing !== undefined) {
      found[found.indexOf(existing)] = {
        from: source,
        values: isType ? existing.values : [...existing.values, ...names],
        types: isType ? [...existing.types, ...names] : existing.types,
      };
      continue;
    }
    found.push({ from: source, values: isType ? [] : names, types: isType ? names : [] });
  }
  return found;
}

/** A manifest's exports map, flattened to subpath and file. */
function exportMap(manifest: string): { subpath: string; file: string }[] {
  const parsed = JSON.parse(manifest) as { exports?: Record<string, unknown> };
  const exports = parsed.exports ?? {};
  return Object.entries(exports).flatMap(([subpath, target]) => {
    const file =
      typeof target === "string"
        ? target
        : typeof target === "object" && target !== null
          ? Object.values(target as Record<string, unknown>).find(
              (value): value is string => typeof value === "string",
            )
          : undefined;
    return file === undefined ? [] : [{ subpath, file }];
  });
}

/** The workspace's packages, read from their manifests and entry files. */
export function packages(): PackageRow[] {
  const rows: PackageRow[] = [];
  for (const [path, manifest] of Object.entries(sources)) {
    if (!path.endsWith("/package.json")) {
      continue;
    }
    const directory = path.slice(0, -"/package.json".length);
    const name = (JSON.parse(manifest) as { name?: string }).name ?? directory;
    const entryPath = directory + "/src/index.ts";
    const entry = sources[entryPath];
    const exported = exportMap(manifest);
    const fromEntry = entry === undefined ? [] : reexports(entry);
    const namesOf = (file: string) => {
      const source = file.replace(/^\.\/src\//u, "").replace(/\.ts$/u, "");
      return fromEntry.find((row) => row.from === source);
    };
    const describe = (subpath: string, file: string): ModuleRow => {
      const names = subpath === "." ? undefined : namesOf(file);
      return {
        specifier: subpath === "." ? name : name + "/" + subpath.replace(/^\.\//u, ""),
        subpath,
        file,
        values: names?.values ?? [],
        types: names?.types ?? [],
        inBarrel: subpath === "." || names !== undefined,
      };
    };
    const entryFile = exported.find((each) => each.subpath === ".")?.file ?? "./src/index.ts";
    rows.push({
      name,
      description: (JSON.parse(manifest) as { description?: string }).description ?? "",
      entry: {
        ...describe(".", entryFile),
        values: fromEntry.flatMap((row) => row.values),
        types: fromEntry.flatMap((row) => row.types),
        inBarrel: true,
      },
      modules: exported
        .filter((each) => each.subpath !== ".")
        .map((each) => describe(each.subpath, each.file)),
    });
  }
  return rows.sort((a, b) => (a.name === "@ui-kit/core" ? -1 : b.name === "@ui-kit/core" ? 1 : a.name.localeCompare(b.name)));
}

/** One package by name, for a page that shows a single one in detail. */
export function packageNamed(name: string): PackageRow | undefined {
  return packages().find((row) => row.name === name);
}
