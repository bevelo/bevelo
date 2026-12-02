import { referenceRows } from "@/lib/props";

// Ported from apps/docs/src/lib/reference.ts and the table in
// apps/docs/src/main.tsx. The rows come from the component's runtime prop
// schema, so this table cannot drift from the code.
export function PropsTable({ component }: { component: string }) {
  const rows = referenceRows(component);
  if (rows.length === 0) {
    return <p className="docs-muted">This component takes no props.</p>;
  }
  return (
    <div className="not-prose my-6 overflow-x-auto border border-fd-border">
      <table data-docs-table="" className="w-full border-collapse text-start text-[15px] sm:text-sm">
        <thead>
          <tr>
            {["Prop", "Kind", "Default", "Required"].map((heading) => (
              <th
                key={heading}
                scope="col"
                className="border-b border-fd-border px-4 py-2.5 text-start align-bottom text-[13px] font-normal whitespace-nowrap text-fd-muted-foreground"
              >
                {heading}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.name}>
              <td className="border-b border-fd-border/60 px-4 py-2.5 align-top text-fd-foreground/80 [tr:last-child>&]:border-0">
                <code className="whitespace-nowrap font-mono text-[0.85em] text-fd-foreground">{row.name}</code>
                {row.choices === undefined ? null : (
                  <span className="ms-2 inline-flex flex-wrap gap-1 align-middle">
                    {row.choices.map((choice) => (
                      <span
                        key={choice}
                        className="rounded-md border border-fd-border bg-fd-muted/50 px-1.5 py-px font-mono text-[11px] text-fd-muted-foreground"
                      >
                        {choice}
                      </span>
                    ))}
                  </span>
                )}
              </td>
              <td className="border-b border-fd-border/60 px-4 py-2.5 align-top whitespace-nowrap text-fd-foreground/80 [tr:last-child>&]:border-0">
                {row.kind}
              </td>
              <td className="border-b border-fd-border/60 px-4 py-2.5 align-top whitespace-nowrap text-fd-foreground/80 [tr:last-child>&]:border-0">
                <code className="font-mono text-[0.85em]">{row.initial}</code>
              </td>
              <td className="border-b border-fd-border/60 px-4 py-2.5 align-top whitespace-nowrap text-fd-foreground/80 [tr:last-child>&]:border-0">
                {row.required ? "yes" : "no"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
