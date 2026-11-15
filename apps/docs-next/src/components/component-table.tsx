import { registryComponent } from "@/lib/registry";

// Ported from apps/docs/src/main.tsx: the keyboard table and the notes list are
// the registry's, not prose kept in step by hand. A component that ships a key
// binding documents it here, and a note cannot exist on a page without existing
// in the entry the examples are written next to.

function docFor(component: string) {
  return registryComponent(component);
}

/** One component's keyboard interactions, as the APG table would list them. */
export function ComponentTable({ component }: { component: string }) {
  const entries = docFor(component)?.keyboard ?? [];
  if (entries.length === 0) {
    return <p className="docs-muted">This component adds no keyboard interactions of its own.</p>;
  }
  return (
    <div className="not-prose my-6 overflow-x-auto border border-fd-border">
      <table data-docs-table="" className="w-full border-collapse text-start text-[15px] sm:text-sm">
        <thead>
          <tr>
            <th
              scope="col"
              className="border-b border-fd-border px-4 py-2.5 text-start align-bottom text-[13px] font-normal whitespace-nowrap text-fd-muted-foreground"
            >
              Keys
            </th>
            <th
              scope="col"
              className="border-b border-fd-border px-4 py-2.5 text-start align-bottom text-[13px] font-normal whitespace-nowrap text-fd-muted-foreground"
            >
              Does
            </th>
          </tr>
        </thead>
        <tbody>
          {entries.map((entry) => (
            <tr key={entry.keys + ":" + entry.does}>
              <td className="border-b border-fd-border/60 px-4 py-2.5 align-top whitespace-nowrap text-fd-foreground/80 [tr:last-child>&]:border-0">
                {entry.keys.split(" ").map((key) => (
                  <kbd key={key}>{key}</kbd>
                ))}
              </td>
              <td className="border-b border-fd-border/60 px-4 py-2.5 align-top text-fd-foreground/80 [tr:last-child>&]:border-0">
                {entry.does}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** One component's behaviour and accessibility notes, in registry order. */
export function ComponentNotes({ component }: { component: string }) {
  const notes = docFor(component)?.notes ?? [];
  if (notes.length === 0) {
    return <p className="docs-muted">No notes beyond its keyboard table.</p>;
  }
  return (
    <ul className="not-prose my-4 flex list-disc flex-col gap-2 ps-5 text-[15px] leading-[1.65] text-fd-foreground/75 marker:text-fd-foreground/30">
      {notes.map((note) => (
        <li key={note} className="ps-1">
          {note}
        </li>
      ))}
    </ul>
  );
}
