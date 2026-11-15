// A field is layout and description, not a control.
//
// It owns the ids that tie a caption, a hint and an error message to whatever
// control the host renders, and it exposes them through its api. That is why it
// renders `children` instead of a control of its own: the control needs its own
// props (value, type, items), and a field that guessed them would be a second
// input component. The host wires `aria-describedby` to `describedBy()`.

import { defineComponent, prop } from "../component";
import type { Child, Description } from "../render";
import { labelParts } from "./label";

/** Ids a field hands to its control. */
export interface FieldApi {
  /** Id the control should carry (`id`). */
  controlId(): string;
  /** Id of the rendered caption, for `aria-labelledby` if the host prefers it
   * to the label's `for`. */
  labelId(): string;
  /** Space-separated hint/error ids for the control's `aria-describedby`; empty
   * when the field has neither. */
  describedBy(): string;
}

// Field ids must be unique per instance and stable across renders, or a control
// wired to them loses its label the first time the host updates props. A
// creation counter is deterministic; nothing here reads a clock or randomness.
//
// A host that renders the same tree on the server and then hydrates it should
// pass `id` for a stable id in server-rendered output. Without it the counter is
// the only source, and a server render and the hydration that follows it need
// not agree on the value. Two fields that share an id are a host error — ids
// must be unique in a document, so deriving them from one shared prefix only
// works for one of the two.
let sequence = 0;

export const field = defineComponent({
  name: "field",
  props: {
    label: prop.text(""),
    hint: prop.text(""),
    error: prop.text(""),
    required: prop.boolean(false),
    disabled: prop.boolean(false),
    invalid: prop.boolean(false),
    /** The control's id prefix. Pass `id` for a stable id in server-rendered
     * output; it is generated from a counter when absent. Rendering two fields
     * with the same id is a host error — ids must be unique in a document. */
    id: prop.text(""),
    /** The host's control (usually one of this kit's form components). */
    children: prop.list<Child>([]),
  },
  setup({ props }) {
    // Allocated on first use, so a field that was given an id consumes no
    // counter value and the generated ids stay a function of the fields that
    // actually need them.
    let generated: string | undefined;
    const generatedId = (): string => (generated ??= `ui-field-${(sequence += 1)}`);

    const controlId = (): string => props.peek().id || generatedId();
    const labelId = (): string => `${controlId()}-label`;
    const hintId = (): string => `${controlId()}-hint`;
    const errorId = (): string => `${controlId()}-error`;

    /** Described-by only names messages that are actually rendered. */
    const describedBy = (): string => {
      const p = props.peek();
      const ids: string[] = [];
      if (p.hint) {
        ids.push(hintId());
      }
      if (p.error) {
        ids.push(errorId());
      }
      return ids.join(" ");
    };

    return {
      api: {
        controlId,
        labelId,
        describedBy,
      } satisfies FieldApi,
      view() {
        const p = props();
        const id = p.id || generatedId();
        const hintElement: Description | null = p.hint
          ? {
              tag: "div",
              attrs: { id: `${id}-hint`, "data-hint": "", "data-slot": "field-description" },
              children: [p.hint],
            }
          : null;
        const errorElement: Description | null = p.error
          ? {
              tag: "div",
              attrs: { id: `${id}-error`, "data-error": "", "data-slot": "field-error" },
              children: [p.error],
            }
          : null;
        return {
          tag: "div",
          attrs: {
            "data-slot": "field",
            "data-disabled": p.disabled ? "" : undefined,
            "data-invalid": p.invalid ? "" : undefined,
            "data-required": p.required ? "" : undefined,
          },
          children: [
            p.label
              ? labelParts({
                  text: p.label,
                  controlId: id,
                  labelId: `${id}-label`,
                  required: p.required,
                  disabled: p.disabled,
                  slot: "field-label",
                })
              : null,
            ...p.children,
            hintElement,
            errorElement,
          ],
        };
      },
    };
  },
});
