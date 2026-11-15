// One value, remembered across reloads, for a React host. It is a store, not a
// hook, so the instance is the only source of truth; REACT-PARITY.md shows the
// useSyncExternalStore recipe a host writes itself.
export { createPreferences, memoryStorage } from "@ui-kit/core/foundation/storage";
export type { Preferences, PreferencesOptions } from "@ui-kit/core/foundation/storage";
