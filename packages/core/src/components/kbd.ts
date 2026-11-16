// A keyboard key, or a chord of keys.
//
// The element is a real kbd, the only element a reader is told is a key. A chord
// renders one kbd per key with a decorative separator between them: the
// separator is aria-hidden while the keys themselves are real text, so a reader
// hears "Ctrl K" however the component is styled. The rejected alternative was
// an aria-label on the root only, which pins the words against translation and
// leaves the visible text with a "+" and no name.
//
// Keys are text, never markup: a host that wants an icon in a keycap puts it in
// children and loses the chord form.
//
// @experimental — new block; the shape may change in any minor release; it
// becomes @stable when a component ships on it.

import { defineComponent, prop } from "../component";
import type { Child, Description } from "../render";

export const kbd = defineComponent({
  name: "kbd",
  props: {
    /** A single key label, used when no keys are given. */
    label: prop.text(""),
    /** The keys of a chord, in reading order. Blank keys are dropped. */
    keys: prop.list<string>([]),
    /** What sits between two keys of a chord; decorative. */
    separator: prop.text("+"),
    size: prop.choice(["sm", "md"] as const, "md"),
  },
  setup({ props }) {
    const chord = (separator: string, keys: readonly string[]): Child[] => {
      const parts: Child[] = [];
      keys.forEach((key, index) => {
        if (index > 0) {
          parts.push({
            tag: "span",
            key: "sep-" + String(index),
            attrs: { "data-slot": "kbd-separator", "aria-hidden": "true" },
            children: [separator],
          });
        }
        parts.push({
          tag: "kbd",
          key: "key-" + String(index),
          attrs: { "data-slot": "kbd-key", "data-part": "key" },
          children: [key],
        });
      });
      return parts;
    };

    return {
      view() {
        const p = props();
        const keys = p.keys.filter((key) => key.trim() !== "");
        const description: Description = {
          tag: "kbd",
          attrs: {
            "data-slot": "kbd",
            "data-size": p.size,
            "data-keys": keys.length === 0 ? undefined : keys.length,
            // A chord needs a host-provided name; a single key's own text is
            // already its name, so an identical aria-label there would only pin
            // the words against translation.
            "aria-label": p.label === "" || keys.length === 0 ? undefined : p.label,
          },
          children: keys.length === 0 ? [p.label] : chord(p.separator, keys),
        };
        return description;
      },
    };
  },
});
