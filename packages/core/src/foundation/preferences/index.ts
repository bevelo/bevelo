// The preferences domain's public surface. One module per question — what a
// preference is, what a store over it does, which preferences persist and what
// happens to a stored value that no longer validates, and the two derivations
// every UI asks about — so a component imports only what it needs and each test
// stays about one decision.
//
// Nothing in core imports this file, so a host that wants only the derivation
// functions does not pay for the store.
//
// @stable

export { definePreference, enumCodec, jsonCodec, resolvePreference } from "./definition";
export type {
  PreferenceCodec,
  PreferenceDefinition,
  PreferenceDefinitionInput,
  PreferencePersistence,
  PreferenceResolution,
  StoredState,
} from "./definition";

export { persists, preferencePolicy, removesInvalid } from "./policy";
export type { PreferencePolicy, PreferencePolicyOptions } from "./policy";

export { createPreferenceStore } from "./store";
export type {
  PreferenceStatus,
  PreferenceStore,
  PreferenceStoreOptions,
  PreferenceWrite,
} from "./store";

export { decidePointer } from "./pointer";
export type { PointerDecision, PointerPrecision, PointerSnapshot } from "./pointer";

export {
  COLOR_SCHEME_VALUES,
  colorSchemeDefinition,
  decideColorScheme,
  systemColorScheme,
} from "./color-scheme";
export type {
  ColorSchemeDecision,
  ColorSchemeDefinitionOptions,
  ColorSchemeMedia,
  ColorSchemePreference,
  ResolvedColorScheme,
  SystemColorScheme,
} from "./color-scheme";

export {
  createAttributePreference,
  createPreference,
  preferencesScript,
} from "./attribute";
export type {
  AttributePreference,
  AttributePreferenceLike,
  AttributePreferenceOptions,
  AttributePreferenceScript,
  Preference,
  PreferenceOptions,
  PreferenceStorageAdapter,
} from "./attribute";
