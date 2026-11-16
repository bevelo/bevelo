// What a preference *is*, before it is attached to any storage: a key, a default,
// a way to write and read the stored string, a way to compare two values, and
// whether the value is meant to outlive the tab.
//
// The store that follows (./store.ts) is thin because this module makes the
// interesting decisions. Three of them:
//
// 1. Decoding answers undefined for "not a value of this shape", so validation is
//    not a separate step that a caller can forget. The alternative — a parse that
//    returns unknown and a schema the store runs afterwards — is two contracts
//    where one will do, and the pair drifts.
// 2. Encoding may throw, and the store reports that as a refused write. A codec is
//    the only place that knows what a value means in storage, so it is also the
//    only place that can know a value has no stored form.
// 3. A resolution says where the value came from and whether the stored text
//    should be removed. "Invalid" is not the same as "absent": the first is a
//    payload this build can no longer read, and a store that treats the two alike
//    keeps re-reading a value it will never accept.

// @experimental — new foundation block: the shape may change in any minor release.

/**
 * How long a preference is meant to live: "persist" outlives the tab, "session"
 * does not. Spelled on the definition because it is a property of the preference,
 * not of the panel that happens to render it; a store may still override it.
 * @experimental
 */
export type PreferencePersistence = "persist" | "session";

/**
 * A preference's stored form: text to a value and back.
 *
 * decode answers undefined for anything it does not recognise, and may throw — the
 * store reads a throw as the same answer. encode may throw for a value with no
 * stored form; the store turns that into a refused write rather than a crash.
 * @experimental
 */
export interface PreferenceCodec<T> {
  readonly encode: (value: T) => string;
  readonly decode: (stored: string) => T | undefined;
}

/**
 * JSON, with an optional schema.
 *
 * Without a schema the stored JSON is trusted, which is the same trust
 * createPreferences extends and is fine for a value the app wrote itself. With a
 * schema, a payload from an older build that no longer has the right shape reads as
 * undefined and the default wins; the cast in the no-schema branch is the whole of
 * that trust, written down where it happens.
 *
 * JSON is the default because the value must survive a round trip through a string
 * area, and a preference that is data is the only kind this domain can keep.
 * @experimental
 */
export function jsonCodec<T>(schema?: (value: unknown) => T | undefined): PreferenceCodec<T> {
  return {
    encode(value: T): string {
      const text = JSON.stringify(value);
      if (text === undefined) {
        // Only undefined reaches this: it has no JSON spelling, and writing "null"
        // would read back as a different value.
        throw new Error("A JSON preference cannot encode undefined.");
      }
      return text;
    },
    decode(stored: string): T | undefined {
      let parsed: unknown;
      try {
        parsed = JSON.parse(stored);
      } catch {
        return undefined;
      }
      if (schema === undefined) {
        return parsed as T;
      }
      try {
        return schema(parsed);
      } catch {
        // A schema that throws on the shape it was shown is a schema that rejects
        // it; the alternative is one bad payload breaking every read.
        return undefined;
      }
    },
  };
}

/**
 * One of a fixed list of strings, stored as itself.
 *
 * The raw string rather than a JSON quoted one, because the values are also what a
 * data-* attribute shows: a stored "dark" is the same text a stylesheet sees, and a
 * server that reads the area in an inline script does not have to parse JSON. The
 * cost is that this codec accepts unquoted text and rejects a JSON-quoted
 * ""dark"", which is why it is a codec and not the default.
 * @experimental
 */
export function enumCodec<const V extends string>(values: readonly V[]): PreferenceCodec<V> {
  return {
    encode(value: V): string {
      return value;
    },
    decode(stored: string): V | undefined {
      // Exact match, no trimming and no case folding: a stored " Dark" is not the
      // value "dark", and a tolerance here would make an invalid payload look
      // valid in the one place that decides.
      return values.find((value) => value === stored);
    },
  };
}

/**
 * What definePreference is given.
 * @experimental
 */
export interface PreferenceDefinitionInput<T> {
  /** The key inside the store's namespace; must not be empty. */
  readonly key: string;
  /** The value before anything is stored, and after a reset. */
  readonly defaultValue: T;
  /** The stored form; defaults to JSON with no schema. */
  readonly codec?: PreferenceCodec<T>;
  /** What "the same value" means for set; defaults to identity. */
  readonly equals?: (a: T, b: T) => boolean;
  /** How long the value is meant to live; defaults to "persist". */
  readonly persist?: PreferencePersistence;
}

/**
 * A preference's immutable definition.
 * @experimental
 */
export interface PreferenceDefinition<T> {
  readonly key: string;
  readonly defaultValue: T;
  readonly codec: PreferenceCodec<T>;
  readonly equals: (a: T, b: T) => boolean;
  readonly persist: PreferencePersistence;
}

/**
 * A preference, defined once and attached to as many stores as a page needs.
 *
 * An empty key is refused at definition time: every namespaced store shares that
 * one slot, so two preferences that each forgot a key would silently overwrite each
 * other. The default value is not validated here — a codec is allowed to be
 * stricter than its value's type, and the store reports the mismatch when a value
 * is written, which is the only moment the codec's text exists.
 *
 * The type argument is the preference's type. A literal default widens to string,
 * so a definition over a union passes the union explicitly —
 * definePreference<"system" | "light" | "dark">({..., codec: enumCodec([...])}) —
 * which is exactly what colorSchemeDefinition does; without the argument the
 * definition is wide, and a codec over the narrow union is a type error rather than
 * a silently widened preference.
 * @experimental
 */
export function definePreference<T>(input: PreferenceDefinitionInput<T>): PreferenceDefinition<T> {
  if (input.key === "") {
    throw new Error("A preference needs a key; an empty key is every preference's slot.");
  }
  return {
    key: input.key,
    defaultValue: input.defaultValue,
    codec: input.codec ?? jsonCodec<T>(),
    equals: input.equals ?? Object.is,
    persist: input.persist ?? "persist",
  };
}

/**
 * What the stored text turned out to be: nothing, a value, or a payload this build
 * cannot read.
 * @experimental
 */
export type StoredState = "absent" | "valid" | "invalid";

/**
 * What a preference resolves to, and why.
 *
 * repair is the answer to "what happens to a stored value that no longer
 * validates": true means the text was there and was rejected, so the store may
 * remove it. It is separate from stored === "invalid" so a policy can keep the
 * distinction — a caller reading an old payload once may want to keep it for a
 * migration tool, while a UI wants it gone.
 * @experimental
 */
export interface PreferenceResolution<T> {
  readonly value: T;
  readonly stored: StoredState;
  readonly source: "stored" | "default";
  readonly repair: boolean;
}

/**
 * The value for one stored string, without a store, a backend or a clock.
 *
 * This is the decision a test can pin: absent text is the default, text the codec
 * rejects is the default with repair set, and text the codec accepts is the value.
 * A codec that throws is treated exactly like one that answered undefined, because
 * a payload that breaks the decoder is a payload that does not validate.
 * @experimental
 */
export function resolvePreference<T>(
  definition: PreferenceDefinition<T>,
  stored: string | null,
): PreferenceResolution<T> {
  if (stored === null) {
    return { value: definition.defaultValue, stored: "absent", source: "default", repair: false };
  }
  let value: T | undefined;
  try {
    value = definition.codec.decode(stored);
  } catch {
    value = undefined;
  }
  if (value === undefined) {
    return { value: definition.defaultValue, stored: "invalid", source: "default", repair: true };
  }
  return { value, stored: "valid", source: "stored", repair: false };
}
