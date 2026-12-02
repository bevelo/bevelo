// The annotation card beside the hero: one listbox drawn as a blueprint, with
// the three behaviours that make it work called out. It is a drawing, not a
// live component, so the home page has no state to hydrate for it.
const mono = "bp-mono";

function Tag({ x, y, n, label }: { x: number; y: number; n: number; label: string }) {
  return (
    <g>
      <rect x={x} y={y - 9} width={18} height={18} className="bp-ink" />
      <text x={x + 9} y={y + 3.5} textAnchor="middle" className={mono + " bp-canvas-text"}>
        {n}
      </text>
      <text x={x + 26} y={y + 3.5} className={mono + " bp-muted"}>
        {label}
      </text>
    </g>
  );
}

function Ruler({ x1, y1, x2, y2, label }: { x1: number; y1: number; x2: number; y2: number; label?: string }) {
  const tick = (x: number, y: number) => (x1 === x2 ? `M${x - 5},${y} H${x + 5}` : `M${x},${y - 5} V${y + 5}`);
  return (
    <g>
      <path d={`M${x1},${y1} L${x2},${y2} ${tick(x1, y1)} ${tick(x2, y2)}`} className="bp-line" />
      {label !== undefined && (
        <text x={Math.min(x1, x2) + 8} y={Math.max(y1, y2) - 6} className={mono + " bp-muted"}>
          {label}
        </text>
      )}
    </g>
  );
}

export function HomeBlueprint() {
  return (
    <svg
      viewBox="0 0 520 360"
      role="img"
      aria-label="A listbox drawn as a blueprint: a Staging trigger, the popup it opens with Development, Staging and Production where Production is highlighted, and the three behaviours called out: the popup layer, roving focus and typeahead."
      className="site-blueprint-drawing"
    >
      <g className="bp-guide">
        <path d="M60 24 V300 M360 24 V300 M24 100 H60 M24 126 H60" />
      </g>

      {/* the trigger's width, measured above it */}
      <g className="bp-line">
        <path d="M60 34 H360 M60 29 V39 M360 29 V39" />
      </g>
      <rect x={164} y={26} width={92} height={14} className="bp-canvas" />
      <text x={210} y={37} textAnchor="middle" className={mono + " bp-muted"}>
        anchor width
      </text>

      <rect x={60} y={52} width={300} height={48} className="bp-box" />
      <text x={78} y={82} className="bp-label">
        Staging
      </text>
      <path d="M334 74 l6 6 l6 -6" className="bp-line" fill="none" />

      {/* the gap between the trigger and the popup */}
      <Ruler x1={376} y1={100} x2={376} y2={126} />
      <text x={386} y={118} className={mono + " bp-muted"}>
        8
      </text>

      <rect x={60} y={126} width={300} height={132} className="bp-box bp-blue-box" />
      <text x={78} y={150} className="bp-label">
        Development
      </text>
      <text x={78} y={194} className="bp-label">
        Staging
      </text>
      <path d="M322 186 l4 4 l7 -8" className="bp-line" fill="none" />
      <rect x={66} y={218} width={288} height={36} className="bp-ink" />
      <text x={78} y={242} className="bp-label bp-canvas-text">
        Production
      </text>

      {/* the option list's height, measured beside it */}
      <Ruler x1={36} y1={126} x2={36} y2={258} />
      <text x={10} y={196} className={mono + " bp-muted"}>
        132
      </text>

      {/* one tag per behaviour */}
      <path d="M360 126 H400 L430 126" className="bp-line" fill="none" />
      <circle cx={360} cy={126} r={2.5} className="bp-ink" />
      <Tag x={430} y={126} n={1} label="layer" />

      <path d="M360 194 H400 L430 194" className="bp-line" fill="none" />
      <circle cx={360} cy={194} r={2.5} className="bp-ink" />
      <Tag x={430} y={194} n={2} label="roving focus" />

      <path d="M246 300 V 266" className="bp-line" fill="none" />
      <path d="M241 272 l5 -7 l5 7" className="bp-line" fill="none" />
      <path d="M246 300 H 400 L 430 300" className="bp-guide" fill="none" />
      <Tag x={430} y={300} n={3} label="typeahead" />

      {/* the keys that jump the list */}
      {["p", "r", "o"].map((key, index) => (
        <g key={key}>
          <rect x={192 + index * 30} y={300} width={22} height={22} className="bp-box" />
          <text
            x={203 + index * 30}
            y={315}
            textAnchor="middle"
            className={mono + " bp-foreground-text"}
          >
            {key.toUpperCase()}
          </text>
        </g>
      ))}
    </svg>
  );
}
