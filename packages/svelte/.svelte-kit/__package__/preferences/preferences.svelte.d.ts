import { type AttributePreference } from "@bevelo/core";
import type { Snippet } from "svelte";
import type { HTMLAttributes } from "svelte/elements";
type $$ComponentProps = Omit<HTMLAttributes<HTMLDivElement>, "children"> & {
    /** The preferences to show, from `createAttributePreference`. */
    preferences: readonly AttributePreference<string>[];
    /** The nonce your Content Security Policy gives inline scripts. */
    nonce?: string;
    children?: Snippet;
};
/**
 * Shows `createAttributePreference` values on `data-*` attributes, so CSS styles by them from the first paint: global ones on `<html>`,
 * the rest on its own `display: contents` element. On the server it renders one inline script (`preferencesScript`) as its first child,
 * which puts every saved value on its attribute as the page loads, before hydration. Content that reads a preference, through
 * `usePreference`, catches up after hydration.
 * @experimental
 */
declare const Preferences: import("svelte").Component<$$ComponentProps, {}, "">;
type Preferences = ReturnType<typeof Preferences>;
export default Preferences;
