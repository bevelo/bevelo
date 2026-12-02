import type { AttributePreference } from "@bevelo/core";
/**
 * A preference's current value as `.current` — the server's until mounted, the
 * saved one right after.
 * @experimental
 */
declare function usePreference<T extends string>(preference: AttributePreference<T>): {
    /** The current value. */
    readonly current: T;
};
export { usePreference };
