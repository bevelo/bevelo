// What a form-associated element submits, read from its primitive: the
// controlled option when the host sets one, the primitive's own state
// otherwise, converted to the entries a form carries.
//
// @experimental — the web distribution's shape may change in any minor release.

import type { PrimitiveInstance } from "@bevelo/core";
import type { FormAssociation, FormValue } from "./element";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyInstance = PrimitiveInstance<any, any, any>;

const pad = (value: number, width: number): string => String(value).padStart(width, "0");

/**
 * One value as form entries: text stays text, a number is its decimal form, a
 * calendar date is `YYYY-MM-DD`, a time is `HH:MM`, a list is one entry per
 * item, and an empty value submits nothing.
 */
export function toFormValue(value: unknown): FormValue {
  if (value === undefined || value === null) return null;
  if (typeof value === "string") return value;
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : null;
  if (typeof File !== "undefined" && value instanceof File) return value;
  if (Array.isArray(value)) {
    const entries: (string | File)[] = [];
    for (const item of value) {
      const entry = toFormValue(item);
      if (entry === null) continue;
      if (Array.isArray(entry)) entries.push(...(entry as readonly (string | File)[]));
      else entries.push(entry as string | File);
    }
    return entries;
  }
  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    if (typeof record.year === "number" && typeof record.month === "number" && typeof record.day === "number") {
      return `${pad(record.year, 4)}-${pad(record.month, 2)}-${pad(record.day, 2)}`;
    }
    if (typeof record.hour === "number" && typeof record.minute === "number") {
      return `${pad(record.hour, 2)}:${pad(record.minute, 2)}`;
    }
    if ("value" in record) return toFormValue(record.value);
    if ("label" in record) return toFormValue(record.label);
  }
  return null;
}

/** Submits the `option` the host controls, or the primitive's `stateField` when it does not. */
export function formField(option: string, stateField: string = option, read: (raw: unknown) => unknown = (raw) => raw): FormAssociation {
  return {
    value: (instance: AnyInstance) => {
      const controlled = (instance.options() as Record<string, unknown>)[option];
      const raw = controlled !== undefined ? controlled : (instance.get() as Record<string, unknown>)[stateField];
      return toFormValue(read(raw));
    },
  };
}

/** Submits the `value` option (default `"on"`) while checked, like a native checkbox. */
export const checkedField: FormAssociation = {
  value: (instance: AnyInstance) => {
    const options = instance.options() as { checked?: boolean; value?: string };
    const checked = options.checked ?? (instance.get() as { checked?: boolean }).checked;
    if (checked !== true) return null;
    return typeof options.value === "string" && options.value !== "" ? options.value : "on";
  },
};
