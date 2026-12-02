// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
import { Link } from "fumadocs-core/framework";
import data from "@/generated/reference/core-exports.json";
import { Frame } from "./frame";
import { cn } from "cn";

// The core's public surface, read at build time from packages/core's index.ts
// and package.json (scripts/core-exports.mjs), so names, signatures and JSDoc
// come from the source and never drift.

type Row = {
  name: string;
  type?: string | undefined;
  detail?: string | undefined;
  text: string;
  status?: "experimental" | undefined;
  members?: { name: string; type: string; text: string }[] | undefined;
};

type CoreExport = {
  name: string;
  layer: string;
  signature: string;
  text: string;
  type: boolean;
  experimental: boolean;
  members: { name: string; type: string; text: string }[];
};

const exports = data.exports as CoreExport[];
const entries = data.entries as {
  entry: string;
  page?: string;
  href?: string;
  names: string[];
}[];
const layerTitles: Record<string, string> = {
  components: "Components",
  kernel: "Kernel",
  foundation: "Foundation",
  engines: "Engines",
  lists: "Lists",
  platform: "Platform",
  "direct-manipulation": "Direct manipulation",
  popups: "Popups",
  date: "Date",
  canvas: "Canvas",
  forms: "Forms",
  focus: "Focus",
  preferences: "Preferences",
  storage: "Storage",
  selection: "Selection",
  disclosure: "Disclosure",
};

const layerTitle = (layer: string) =>
  layerTitles[layer] ?? layer[0]!.toUpperCase() + layer.slice(1).replaceAll("-", " ");

// Turns `backticks` into code, the way the rest of the docs read.
function Text({ children }: { children: string }) {
  return children.split(/(`[^`]+`)/).map((part, index) =>
    part.startsWith("`") ? (
      <code
        key={index}
        className="rounded-md bg-foreground/[0.055] px-[0.3em] py-[0.1em] font-mono text-[0.875em] text-foreground"
      >
        {part.slice(1, -1)}
      </code>
    ) : (
      part
    ),
  );
}

// One row per field: the name and its type on a line, what it does under them.
function Rows({ rows, label }: { rows: Row[]; label: string }) {
  return (
    <Frame variant="flat" className="my-6 overflow-hidden">
      <dl aria-label={label} className="divide-y divide-border/60 text-sm">
        {rows.map((row) => (
          <div key={row.name} className="flex flex-col gap-1.5 px-4 py-3">
            <dt className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <code className="font-mono text-[14px] font-medium text-foreground sm:text-[13px]">
                {row.name}
              </code>
              {row.status === "experimental" && (
                <span className="rounded-md bg-foreground/[0.055] px-1.5 py-0.5 text-xs text-subtle">
                  Experimental
                </span>
              )}
              {row.type !== undefined && (
                <code className="min-w-0 font-mono text-xs break-words text-subtle">
                  {row.type}
                </code>
              )}
              {row.detail && <span className="ms-auto text-xs text-subtle">{row.detail}</span>}
            </dt>
            {row.text && (
              <dd className="text-[17px] leading-relaxed text-foreground/75 sm:text-[14px]">
                <Text>{row.text}</Text>
              </dd>
            )}
            {row.members?.length ? (
              <dd>
                <ul className="mt-1 flex flex-col gap-1.5 border-s border-border/70 ps-3 text-[14px] leading-relaxed sm:text-[13px]">
                  {row.members.map((member) => (
                    <li key={member.name}>
                      <code className="font-mono font-medium text-foreground">{member.name}</code>{" "}
                      <code className="font-mono text-xs break-words text-subtle">{member.type}</code>
                      {member.text && (
                        <span className="block text-foreground/70">
                          <Text>{member.text}</Text>
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </dd>
            ) : null}
          </div>
        ))}
      </dl>
    </Frame>
  );
}

function ExportRows({ label, entries: rows }: { label: string; entries: CoreExport[] }) {
  if (!rows.length) {
    return null;
  }
  return (
    <Rows
      label={label}
      rows={rows.map((entry) => ({
        name: entry.signature,
        detail: entry.type ? "type" : undefined,
        status: entry.experimental ? "experimental" : undefined,
        text: entry.text,
        members: entry.members,
      }))}
    />
  );
}

/** Every export of `@bevelo/core` from one layer, or with `"other"`, of each
 * layer the page has no section for, under its own heading. */
function CoreExports({ layer }: { layer: string }) {
  const named = ["components", "kernel", "foundation", "engines", "lists", "platform", "direct-manipulation", "popups", "preferences", "storage", "selection", "focus", "forms", "date", "canvas", "disclosure"];
  const groups =
    layer === "other"
      ? [...new Set(exports.map((entry) => entry.layer))]
          .filter((name) => !named.includes(name))
          .map((name) => ({ layer: name, entries: exports.filter((entry) => entry.layer === name) }))
      : [{ layer, entries: exports.filter((entry) => entry.layer === layer) }];
  if (layer !== "other") {
    return <ExportRows label={layerTitle(layer)} entries={groups[0]!.entries} />;
  }
  return groups.map((group) => (
    <section key={group.layer}>
      <h3 className="mt-10 mb-3 text-[15px] leading-snug font-medium text-foreground">
        {layerTitle(group.layer)}
      </h3>
      <ExportRows label={layerTitle(group.layer)} entries={group.entries} />
    </section>
  ));
}

/** Every `@bevelo/core` subpath but the internal ones, linked to the page that documents it. */
function CoreEntries() {
  return (
    <Frame variant="flat" className="my-6 overflow-x-auto">
      <table className="w-full border-collapse text-start text-[15px] sm:text-sm [&_tr:last-child>td]:border-0">
        <thead>
          <tr>
            <th className={cn(th)}>Entry</th>
            <th className={cn(th)}>Documented on</th>
          </tr>
        </thead>
        <tbody>
          {entries.map(({ entry, page, href, names }) => (
            <tr key={entry}>
              <td className={td}>
                <code className="font-mono text-[13px] text-foreground">{entry}</code>
              </td>
              <td className={td}>
                {href ? (
                  <Link
                    href={href}
                    className="text-foreground underline decoration-foreground/25 underline-offset-[3px] transition-colors hover:decoration-foreground"
                  >
                    {page}
                  </Link>
                ) : (
                  <span className="text-subtle">
                    Its JSDoc:{" "}
                    {names.map((name, index) => (
                      <span key={name}>
                        {index > 0 && ", "}
                        <code className="font-mono text-[13px]">{name}</code>
                      </span>
                    ))}
                  </span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Frame>
  );
}

const th =
  "border-b border-border/70 px-4 py-2.5 text-start align-bottom text-[13px] font-normal whitespace-nowrap text-subtle";
const td = "border-b border-border/60 px-4 py-2.5 align-top text-foreground/80";

export { CoreEntries, CoreExports, Rows, Text };
