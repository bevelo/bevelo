import { formatISODate, parseDate } from "@bevelo/react/date";

/** Returns today's ISO YYYY-MM-DD date string. */
export function todayDate(): string {
  const now = new Date();
  return formatISODate({
    year: now.getFullYear(),
    month: now.getMonth() + 1,
    day: now.getDate(),
  });
}

function toISOStringOrSelf(d: string): string {
  return d;
}

export function addDays(iso: string, delta: number): string {
  const parsed = parseDate(iso);
  if (!parsed) return toISOStringOrSelf(iso);
  const d = new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day + delta));
  return formatISODate({
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
  });
}

export function startOfMonth(iso: string): string {
  const parsed = parseDate(iso);
  if (!parsed) return toISOStringOrSelf(iso);
  return formatISODate({ year: parsed.year, month: parsed.month, day: 1 });
}

export function endOfMonth(iso: string): string {
  const parsed = parseDate(iso);
  if (!parsed) return toISOStringOrSelf(iso);
  const d = new Date(Date.UTC(parsed.year, parsed.month, 0));
  return formatISODate({
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
  });
}

export function createLocalStorage(key: string) {
  return {
    get(): string | null {
      try {
        return typeof window !== "undefined" ? window.localStorage.getItem(key) : null;
      } catch {
        return null;
      }
    },
    set(value: string): void {
      try {
        if (typeof window !== "undefined") window.localStorage.setItem(key, value);
      } catch {
        /* ignore */
      }
    },
  };
}

export type CheckedState = boolean | "indeterminate";

export interface SimpleController {
  open: (...args: unknown[]) => void;
  close: (...args: unknown[]) => void;
  toggle: (...args: unknown[]) => void;
  select: (...args: unknown[]) => void;
  setValue: (...args: unknown[]) => void;
  expandAll: (...args: unknown[]) => void;
  collapseAll: (...args: unknown[]) => void;
  setChecked: (...args: unknown[]) => void;
}

export function createSimpleController<T extends Record<string, (...args: never[]) => unknown>>(
  methods?: T,
): SimpleController & T {
  const target: SimpleController = {
    open: () => {},
    close: () => {},
    toggle: () => {},
    select: () => {},
    setValue: () => {},
    expandAll: () => {},
    collapseAll: () => {},
    setChecked: () => {},
  };
  return Object.assign(target, methods);
}

export const createAccordionController = () => createSimpleController();
export const createCheckboxController = () => createSimpleController();
export const createCheckboxGroupController = <_T = string>() => createSimpleController();
export { createSwitchController } from "@bevelo/react/switch";
export const createTabsController = () => createSimpleController();
