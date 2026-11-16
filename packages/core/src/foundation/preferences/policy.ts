// Which preferences persist, which are session-only, and what happens to a stored
// value that no longer validates.
//
// The persistence question is answered per preference, on the definition, and this
// module turns that answer plus a store's overrides into the policy the store
// applies. Rejected alternative: a boolean passed to every set call, which puts the
// same decision at a hundred call sites and lets one of them forget.
//
// The invalid-value question is the one a codebase gets wrong by accident. A value
// written by an older schema cannot become valid again by waiting, so the default is
// to remove it: leaving it means every read decodes a payload it will reject
// forever, and the next bug report starts with "my setting keeps resetting". Keeping
// it is offered as an override because a migration tool, and only a migration tool,
// has a reason to read the payload that was rejected.

import type { PreferencePersistence } from "./definition";

/**
 * What a store may be told, overriding what the definition says.
 * @experimental
 */
export interface PreferencePolicyOptions {
  /** Overrides the definition's own persistence. */
  readonly persistence?: PreferencePersistence;
  /**
   * Whether a stored value that does not validate is removed; defaults to
   * "remove".
   */
  readonly invalidStored?: "remove" | "keep";
}

/**
 * The policy a store applies to its definition.
 * @experimental
 */
export interface PreferencePolicy {
  readonly persistence: PreferencePersistence;
  readonly invalidStored: "remove" | "keep";
}

/**
 * The policy for a preference: its own persistence, with a store's override and
 * the repair default filled in.
 *
 * The definition keeps the persistence decision because "a filter is session-only"
 * is a fact about the filter, not about the panel that renders it; the override
 * exists because a host may, for one surface, want the same preference remembered
 * for the tab only.
 * @experimental
 */
export function preferencePolicy(
  definition: { readonly persist: PreferencePersistence },
  options: PreferencePolicyOptions = {},
): PreferencePolicy {
  return {
    persistence: options.persistence ?? definition.persist,
    invalidStored: options.invalidStored ?? "remove",
  };
}

/**
 * Whether the store writes anything at all. A session-only preference still holds
 * its value in memory and still notifies; it just never reaches the area.
 * @experimental
 */
export function persists(policy: PreferencePolicy): boolean {
  return policy.persistence === "persist";
}

/**
 * Whether a resolved payload should be removed from storage.
 *
 * Both halves are needed: the resolution says the payload was there and was
 * rejected, and the policy says this store removes such payloads. A payload that
 * was simply absent is not repaired, because there is nothing to remove and a write
 * on every first read of every preference is a write.
 * @experimental
 */
export function removesInvalid(
  policy: PreferencePolicy,
  resolution: { readonly repair: boolean },
): boolean {
  return resolution.repair && policy.invalidStored === "remove";
}
