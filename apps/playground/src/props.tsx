// The prop panel: the schema is the form.
//
// A component's props are declared once, in @ui-kit/core, as a runtime schema
// (kind plus default). The docs' API table already reads that schema, which is
// why it cannot drift. This panel reads the same declaration and turns it into
// an editor, so the playground cannot drift either: there is nothing here that
// names a prop by hand.
//
// Nothing is evaluated. A JSON object of the current props is shown next to the
// panel so it can be copied, but it is produced by the panel, not parsed by it.

import { Component, useEffect, useMemo, useState } from "react";
import type { ComponentType, ReactNode } from "react";
import type { PropSpec } from "@ui-kit/core";
import * as core from "@ui-kit/core";
import * as kit from "@ui-kit/react";

/** The schema's kinds, narrowed to the ones this panel can render. */
type Kind = "boolean" | "text" | "number" | "choice" | "list" | "fn" | "data";

/** One editable row, derived from one schema entry. */
interface Field {
  readonly prop: string;
  /** The kind the panel renders; for data props this is the default's type. */
  readonly kind: Kind;
  /** The kind the schema declared, so a data row can say so. */
  readonly schemaKind: Kind;
  readonly choices: readonly string[] | undefined;
  readonly fallback: unknown;
  readonly editable: boolean;
}

type Draft = Record<string, string | boolean>;

/**
 * The core export name for a component's subpath. The folder name is kebab-case
 * while core exports camelCase, and switch is exported as switchControl because
 * switch is reserved. The docs site derives its API table the same way.
 */
function exportNameFor(name: string): string {
  if (name === "switch") {
    return "switchControl";
  }
  return name.replace(/-([a-z])/g, (_match: string, letter: string) => letter.toUpperCase());
}

/**
 * The React export for a component. Four families have two wrappers: the compound
 * JSX API and a data-driven one that keeps the schema props. The panel is a props
 * editor, so it wants the data-driven wrapper; everything else follows the same
 * camelCase rule.
 */
function reactExportNameFor(name: string): string {
  switch (name) {
    case "dialog":
      return "DialogData";
    case "menu":
      return "MenuData";
    case "popover":
      return "PopoverData";
    case "tooltip":
      return "TooltipData";
    default: {
      // Core exports camelCase factories ("switchControl", "datePicker"); the
      // React barrel exports components in PascalCase ("Switch", "DatePicker").
      const camel = exportNameFor(name);
      return camel.charAt(0).toUpperCase() + camel.slice(1);
    }
  }
}

const coreModule = core as unknown as Record<string, unknown>;
const kitModule = kit as unknown as Record<string, unknown>;

/** The component's runtime prop schema, or undefined when it declares none. */
function schemaFor(name: string): Readonly<Record<string, PropSpec<unknown>>> | undefined {
  const exported = coreModule[exportNameFor(name)];
  if (typeof exported !== "function") {
    return undefined;
  }
  const props = (exported as { props?: unknown }).props;
  if (props === undefined || props === null || typeof props !== "object") {
    return undefined;
  }
  return props as Readonly<Record<string, PropSpec<unknown>>>;
}

/** The React component to preview, or undefined when there is no wrapper. */
function componentFor(name: string): ComponentType<Record<string, unknown>> | undefined {
  const exported = kitModule[reactExportNameFor(name)];
  return typeof exported === "function"
    ? (exported as ComponentType<Record<string, unknown>>)
    : undefined;
}

/** The editor kind for a data prop: its default's type, or none. */
function dataKind(fallback: unknown): Kind {
  if (typeof fallback === "boolean") {
    return "boolean";
  }
  if (typeof fallback === "number") {
    return "number";
  }
  if (typeof fallback === "string") {
    return "text";
  }
  return "data";
}

function fieldsFor(name: string): readonly Field[] {
  const schema = schemaFor(name);
  if (schema === undefined) {
    return [];
  }
  return Object.entries(schema).map(([prop, spec]) => {
    const schemaKind = spec.kind as Kind;
    const kind = schemaKind === "data" ? dataKind(spec.default) : schemaKind;
    return {
      prop,
      kind,
      schemaKind,
      choices: spec.choices,
      fallback: spec.default,
      editable: kind !== "fn" && kind !== "data",
    };
  });
}

/** The starting draft: the schema's defaults, as the inputs hold them. */
function initialDraft(fields: readonly Field[]): Draft {
  const draft: Draft = {};
  for (const field of fields) {
    if (!field.editable) {
      continue;
    }
    if (field.kind === "boolean") {
      draft[field.prop] = field.fallback === true;
      continue;
    }
    if (field.kind === "list") {
      draft[field.prop] = Array.isArray(field.fallback)
        ? field.fallback.map((item) => String(item)).join(", ")
        : "";
      continue;
    }
    draft[field.prop] = field.fallback === undefined ? "" : String(field.fallback);
  }
  return draft;
}

/** The props object the preview is rendered with, built from the draft. */
function propsFrom(fields: readonly Field[], draft: Draft): Record<string, unknown> {
  const props: Record<string, unknown> = {};
  for (const field of fields) {
    if (!field.editable) {
      continue;
    }
    const raw = draft[field.prop];
    if (raw === undefined) {
      continue;
    }
    if (field.kind === "boolean") {
      props[field.prop] = raw === true;
      continue;
    }
    const text = String(raw);
    if (field.kind === "number") {
      if (text.trim() === "") {
        continue;
      }
      const parsed = Number(text);
      if (Number.isFinite(parsed)) {
        props[field.prop] = parsed;
      }
      continue;
    }
    if (field.kind === "choice") {
      if (text !== "") {
        props[field.prop] = text;
      }
      continue;
    }
    if (field.kind === "list") {
      props[field.prop] = text
        .split(",")
        .map((item) => item.trim())
        .filter((item) => item !== "");
      continue;
    }
    props[field.prop] = text;
  }
  return props;
}

/** Shows a JSON-safe rendering of a schema default in the row's meta line. */
function showDefault(field: Field): string {
  if (field.fallback === undefined) {
    return "—";
  }
  if (typeof field.fallback === "function") {
    return "function";
  }
  try {
    return JSON.stringify(field.fallback);
  } catch {
    return String(field.fallback);
  }
}

/**
 * A preview that throws must not take the panel with it: a bad combination of
 * values is exactly what a control panel is for, and the error is shown in the
 * stage rather than as a blank page.
 */
class PreviewBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  override state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error): { error: Error } {
    return { error };
  }

  override render() {
    if (this.state.error !== null) {
      return (
        <p className="controls-empty" role="alert">
          {"This component threw with those props: " + this.state.error.message}
        </p>
      );
    }
    return this.props.children;
  }
}

function Editor({
  field,
  draft,
  onChange,
}: {
  field: Field;
  draft: Draft;
  onChange: (value: string | boolean) => void;
}) {
  const value = draft[field.prop];
  const control = field.prop;
  if (field.kind === "boolean") {
    return (
      <input
        type="checkbox"
        className="controls-input"
        checked={value === true}
        data-prop-control={control}
        onChange={(event) => onChange(event.target.checked)}
      />
    );
  }
  if (field.kind === "choice") {
    return (
      <select
        className="controls-input"
        value={String(value ?? "")}
        data-prop-control={control}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">— not passed —</option>
        {(field.choices ?? []).map((choice) => (
          <option key={choice} value={choice}>
            {choice}
          </option>
        ))}
      </select>
    );
  }
  if (field.kind === "number") {
    return (
      <input
        type="number"
        className="controls-input"
        step="any"
        value={String(value ?? "")}
        data-prop-control={control}
        onChange={(event) => onChange(event.target.value)}
      />
    );
  }
  if (field.kind === "list") {
    return (
      <input
        type="text"
        className="controls-input"
        value={String(value ?? "")}
        placeholder="one, two, three"
        data-prop-control={control}
        onChange={(event) => onChange(event.target.value)}
      />
    );
  }
  return (
    <input
      type="text"
      className="controls-input"
      value={String(value ?? "")}
      data-prop-control={control}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}


export interface PropControlsProps {
  /** The component's package subpath, e.g. "button". */
  name: string;
  /** The human title, for the panel's heading. */
  title?: string;
}

/**
 * The control panel for one component: one row per schema prop, a live preview,
 * a reset, and the current props as JSON.
 */
export function PropControls({ name, title }: PropControlsProps) {
  const fields = useMemo(() => fieldsFor(name), [name]);
  const [draft, setDraft] = useState<Draft>(() => initialDraft(fields));
  const [revision, setRevision] = useState(0);

  // A different component is a different schema; the draft must not carry over.
  useEffect(() => {
    setDraft(initialDraft(fields));
    setRevision((current) => current + 1);
  }, [fields]);

  const applied = useMemo(() => propsFrom(fields, draft), [fields, draft]);
  const json = useMemo(() => JSON.stringify(applied, null, 2), [applied]);
  const Preview = componentFor(name);
  const schema = schemaFor(name);

  const update = (prop: string, value: string | boolean) => {
    setDraft((current) => ({ ...current, [prop]: value }));
  };

  if (schema === undefined) {
    return (
      <section className="controls" aria-label="Prop controls">
        <h3>Prop controls</h3>
        <p className="controls-empty">
          {name + " declares no runtime prop schema, so there is nothing to derive controls from."}
        </p>
      </section>
    );
  }

  return (
    <section className="controls" aria-label="Prop controls">
      <header className="controls-head">
        <h3>{title === undefined ? "Prop controls" : "Prop controls — " + title}</h3>
        <p className="controls-hint">
          Derived from the component's schema in @ui-kit/core: one row per prop, seeded from its
          default. Nothing is evaluated; the JSON is what the panel produced.
        </p>
      </header>
      <div className="controls-body">
        <div className="controls-fields">
          {fields.map((field) => (
            <div className="controls-row" key={field.prop} data-kind={field.kind}>
              <code className="controls-name">{field.prop}</code>
              <span className="controls-kind" title={field.schemaKind}>
                {field.schemaKind === "data" && field.kind !== "data"
                  ? "data (" + field.kind + ")"
                  : field.schemaKind}
              </span>
              {field.editable ? (
                <Editor
                  field={field}
                  draft={draft}
                  onChange={(value) => update(field.prop, value)}
                />
              ) : (
                <span className="controls-readonly" data-prop-control={field.prop}>
                  {field.kind === "fn" ? "not editable: a host function" : "host data, not editable"}
                </span>
              )}
              <code className="controls-default">{showDefault(field)}</code>
            </div>
          ))}
        </div>
        <div className="controls-side">
          <div className="controls-stage" data-preview="">
            <PreviewBoundary>
              <div key={name + ":" + String(revision) + ":" + json}>
                {Preview === undefined ? (
                  <p className="controls-empty">{"No React wrapper for " + name + "."}</p>
                ) : (
                  <Preview {...applied} />
                )}
              </div>
            </PreviewBoundary>
          </div>
          <div className="controls-actions">
            <button
              type="button"
              className="controls-button"
              onClick={() => {
                setDraft(initialDraft(fields));
                setRevision((current) => current + 1);
              }}
            >
              Reset
            </button>
            <button
              type="button"
              className="controls-button"
              onClick={() => {
                void navigator.clipboard?.writeText(json);
              }}
            >
              Copy JSON
            </button>
          </div>
          <pre className="controls-json" data-preview-json="">
            {json}
          </pre>
        </div>
      </div>
    </section>
  );
}

