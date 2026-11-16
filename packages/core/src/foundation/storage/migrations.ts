// Moving a stored value from the schema that wrote it to the schema this build
// reads. A migration is one function per version step, and the chain is the list
// of them, applied oldest first: a v1 payload with steps for v1 to v2 and v2 to v3
// ends at v3, and a step sees what the step before it returned.
//
// Steps are version-explicit rather than one "upgrade" function that inspects the
// payload and decides, because that function has to guess which schema it was
// handed and the guess is wrong exactly on the payloads people care about. A gap
// in the chain is a failure with a value, not a best-effort read: a store missing
// the v2 step cannot invent the v2 schema, and returning undefined would read as
// "no value" rather than "this build cannot read that value".
//
// Migrators are pure functions of the value. A step that needs the clock, the
// document or a network call is a step that cannot be replayed in a test, and the
// one payload it would fail on is the one nobody wrote a test for.

/**
 * One version step: the value as stored, and the value as the next version holds
 * it. A step may throw; the chain reports that as a failure rather than letting
 * the throw reach a render.
 * @experimental
 */
export type Migration = (value: unknown) => unknown;

/**
 * What a chain did. A failure names the step, so a bug report says which version
 * boundary could not be crossed.
 * @experimental
 */
export type MigrationRead =
  | { readonly kind: "migrated"; readonly value: unknown; readonly from: number; readonly to: number }
  | { readonly kind: "missing"; readonly from: number; readonly to: number }
  | { readonly kind: "threw"; readonly from: number; readonly to: number };

/**
 * A value migrated from one whole version to another.
 *
 * The steps are consulted by index, so the list must hold a step for every version
 * below the current one and nothing else: migrations[0] is v1 to v2. A request
 * that steps backwards, or from a version below 1, is unsatisfiable and answers
 * "missing" — the alternative, running the chain in reverse, is a downgrade this
 * domain explicitly refuses to guess at.
 * @experimental
 */
export function migrate(
  value: unknown,
  from: number,
  to: number,
  migrations: readonly Migration[],
): MigrationRead {
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 1 || to < from) {
    return { kind: "missing", from, to };
  }
  let current = value;
  for (let version = from; version < to; version += 1) {
    const step = migrations[version - 1];
    if (step === undefined) {
      return { kind: "missing", from: version, to: version + 1 };
    }
    try {
      current = step(current);
    } catch {
      return { kind: "threw", from: version, to: version + 1 };
    }
  }
  return { kind: "migrated", value: current, from, to };
}
