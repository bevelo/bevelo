"use client";

import { useState } from "react";

const COLS = ["Name", "Role", "Team", "Focus"];
const ROWS = [
  ["Mara", "Engineer", "Platform", "Sortable"],
  ["Ilya", "Designer", "Core", "Tokens"],
  ["June", "Engineer", "Docs", "Examples"],
  ["Oren", "PM", "Core", "Roadmap"],
  ["Suki", "Engineer", "Agents", "Bridge"],
];

function SheetDemo() {
  const [cells, setCells] = useState<string[][]>(() =>
    ROWS.map((row) => [...row]),
  );
  const [active, setActive] = useState<{ row: number; col: number } | null>(null);

  return (
    <div className="flex w-full flex-col">
      <div className="overflow-x-auto border border-foreground/15">
        <table className="w-full border-collapse text-[12px]">
          <thead>
            <tr>
              <th className="w-8 border-b border-foreground/15 bg-foreground/[0.03]" />
              {COLS.map((col, index) => (
                <th
                  key={col}
                  className="border-b border-l border-foreground/15 bg-foreground/[0.03] px-2 py-1.5 text-left font-mono text-[10px] font-normal tracking-[0.06em] text-muted-foreground uppercase"
                >
                  {String.fromCharCode(65 + index)} · {col}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {cells.map((row, rowIndex) => (
              <tr key={rowIndex}>
                <td className="border-foreground/15 bg-foreground/[0.03] px-1 text-center font-mono text-[10px] text-muted-foreground">
                  {rowIndex + 1}
                </td>
                {row.map((cell, colIndex) => (
                  <td
                    key={colIndex}
                    className={`border-b border-l border-foreground/10 p-0 ${
                      active?.row === rowIndex && active?.col === colIndex
                        ? "outline-2 -outline-offset-2 outline-blue"
                        : ""
                    }`}
                    onClick={() => setActive({ row: rowIndex, col: colIndex })}
                  >
                    <input
                      value={cell}
                      onChange={(event) =>
                        setCells((grid) =>
                          grid.map((r, ri) =>
                            ri === rowIndex
                              ? r.map((c, ci) => (ci === colIndex ? event.target.value : c))
                              : r,
                          ),
                        )
                      }
                      className="h-8 w-full bg-transparent px-2 font-mono text-[12px] text-foreground outline-none"
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 font-mono text-[11px] text-muted-foreground">
        {active ? `${String.fromCharCode(65 + active.col)}${active.row + 1} selected` : "click a cell to edit"}
      </p>
    </div>
  );
}

export { SheetDemo };
