// The bytes under one key: a version, a value, and when it stops being worth
// reading.
//
// The version is stored *with* the value rather than inferred from the payload,
// because inference is guessing: a v1 settings object and a v2 one are both "an
// object with a theme field", and a store that guesses gets the one payload that
// matters wrong. A payload written by a newer build is refused rather than
// guessed at for the same reason — a downgrade is a real deployment, and the data
// a newer version wrote is not something an older schema can safely read.
//
// The expiry is an absolute instant rather than a remaining ttl. A page left open
// for a day and a tab restored from the browser's session cache should expire at
// the same moment; storing "ttl: 3600" expires an hour after it is finally read,
// which is never what the writer meant.
//
// Reading is a decision with reasons, not a value or undefined: a caller that
// shows "your saved layout was from a newer version" needs to tell that apart from
// "nothing was saved", and collapsing them is how a corrupt payload becomes an
// invisible default forever.

/**
 * What one key holds, as it is written.
 * @experimental
 */
export interface StoredEnvelope {
  /** The schema version of the value; whole numbers from 1. */
  readonly version: number;
  /** The value, as JSON data. */
  readonly value: unknown;
  /** The instant it stops being read, in milliseconds; omitted means never. */
  readonly expiresAt?: number;
}

/**
 * Why a payload was not read: the absence, the corruption, the version, or the
 * clock.
 * @experimental
 */
export type EnvelopeRefusal =
  | "absent"
  | "unreadable"
  | "version-missing"
  | "version-invalid"
  | "newer"
  | "expired";

/**
 * What a payload turned out to be. A refusal carries the version when it knew one,
 * because "a payload from v3" is a different message to a user than "something
 * unreadable".
 * @experimental
 */
export type EnvelopeRead =
  | {
      readonly kind: "value";
      readonly version: number;
      readonly value: unknown;
      readonly expiresAt?: number;
    }
  | { readonly kind: "refused"; readonly reason: EnvelopeRefusal; readonly version?: number };

/**
 * What a read is judged against.
 * @experimental
 */
export interface EnvelopeReadOptions {
  /** The version this build writes; a payload above it is refused. */
  readonly version: number;
  /** The instant the expiry is judged by, in milliseconds; the caller owns the clock. */
  readonly now: number;
}

/**
 * What a payload is read as: a version, a value and an optional expiry.
 *
 * A non-object JSON payload (a number, an array) is unreadable rather than
 * version-missing: nothing can be said about a payload that was never an envelope.
 * An expiry that is present but is not a finite number is unreadable too, not
 * ignored, because ignoring it turns one corrupt write into a permanently saved
 * value.
 * @experimental
 */
export function readEnvelope(text: string | null, options: EnvelopeReadOptions): EnvelopeRead {
  if (text === null) {
    return { kind: "refused", reason: "absent" };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { kind: "refused", reason: "unreadable" };
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return { kind: "refused", reason: "unreadable" };
  }
  const fields = parsed as { readonly version?: unknown; readonly value?: unknown; readonly expiresAt?: unknown };
  const version = fields.version;
  if (version === undefined) {
    return { kind: "refused", reason: "version-missing" };
  }
  if (typeof version !== "number" || !Number.isInteger(version) || version < 1) {
    return { kind: "refused", reason: "version-invalid" };
  }
  if (version > options.version) {
    return { kind: "refused", reason: "newer", version };
  }
  const expiresAt = fields.expiresAt;
  if (expiresAt !== undefined) {
    if (typeof expiresAt !== "number" || !Number.isFinite(expiresAt)) {
      return { kind: "refused", reason: "unreadable" };
    }
    if (expiresAt <= options.now) {
      return { kind: "refused", reason: "expired", version };
    }
  }
  return expiresAt === undefined
    ? { kind: "value", version, value: fields.value }
    : { kind: "value", version, value: fields.value, expiresAt };
}

/**
 * What a write is told: the version it is writing and, when it should expire, the
 * instant.
 * @experimental
 */
export interface EnvelopeWriteOptions {
  /** The version this build writes. */
  readonly version: number;
  /** The instant it stops being read, in milliseconds; omitted means never. */
  readonly expiresAt?: number;
}

/**
 * One payload as text, or undefined for a value JSON cannot carry.
 *
 * The undefined answer is the honest one for a cycle or a BigInt: a store that
 * wrote "{}" for a value it could not serialise would read back a different value
 * and report success, which is the failure mode that takes longest to find.
 * @experimental
 */
export function encodeEnvelope(value: unknown, options: EnvelopeWriteOptions): string | undefined {
  if (value === undefined) {
    // JSON has no spelling for undefined: stringify would drop the field, and the
    // payload would read back as an envelope whose value is undefined — a value
    // this domain cannot carry, arriving as if it had been written.
    return undefined;
  }
  const envelope: StoredEnvelope =
    options.expiresAt === undefined
      ? { version: options.version, value }
      : { version: options.version, value, expiresAt: options.expiresAt };
  try {
    return JSON.stringify(envelope);
  } catch {
    return undefined;
  }
}
