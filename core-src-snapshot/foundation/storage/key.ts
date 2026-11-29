// A storage key has to say which store wrote it and which key inside that store,
// or two features share one slot: a table's column width and a sidebar's width
// are both "width" the moment both stores pick the obvious name. A namespace
// makes them different keys, and the join has to be unambiguous — a plain
// namespace + ":" + key collides exactly when a namespace or a key contains a
// colon ("a" + "b:c" and "a:b" + "c" are both "a:b:c"), which is the kind of
// collision a support ticket describes as "the theme reset itself".
//
// So both parts are escaped before they are joined: a percent and the separator
// become %25 and %3A, and the first *unescaped* colon is the boundary. Escaping is
// reversible without a schema, so a key written by a newer build is still readable
// by an older one, and a key written by something other than this module (a
// hand-written "theme:dark") still parses — parsing is best-effort for tooling;
// the store never has to parse a key it wrote.
//
// Rejected alternative: a length prefix ("4:a1:b"), which is unambiguous too but
// makes every key start with a number, and a key copied into a bug report no
// longer reads as the preference it names.

/** The separator between a namespace and a key. */
const SEPARATOR = ":";

/** One part of a key, with the two characters the join depends on escaped. */
function escapePart(part: string): string {
  return part.replace(/[%:]/g, (character) => (character === "%" ? "%25" : "%3A"));
}

/** One part of a key, unescaped; undefined when a percent is not an escape. */
function unescapePart(part: string): string | undefined {
  let rest = part;
  let out = "";
  while (rest !== "") {
    const at = rest.indexOf("%");
    if (at < 0) {
      return out + rest;
    }
    out += rest.slice(0, at);
    const code = rest.slice(at + 1, at + 3).toUpperCase();
    if (code === "25") {
      out += "%";
    } else if (code === "3A") {
      out += ":";
    } else {
      // A percent that is not one of this module's escapes: the key was not
      // written here, and guessing at it is how a namespace becomes wrong.
      return undefined;
    }
    rest = rest.slice(at + 3);
  }
  return out;
}

/**
 * The key a (namespace, key) pair is stored under.
 *
 * An empty namespace or an empty key is still a key: a namespace of "" is the
 * store that chose to sit at the root, and the result has to be distinct from
 * every named namespace, which escaping gives for free.
 * @experimental
 */
export function namespacedKey(namespace: string, key: string): string {
  return escapePart(namespace) + SEPARATOR + escapePart(key);
}

/**
 * The prefix every key of a namespace starts with, for an enumeration or a sweep.
 *
 * A prefix test is safe precisely because the namespace is escaped: the prefix for
 * "a" cannot match a key of namespace "a:b", whose namespace is stored as "a%3Ab".
 * @experimental
 */
export function keyPrefix(namespace: string): string {
  return escapePart(namespace) + SEPARATOR;
}

/**
 * The namespace a stored key names, or undefined when it is not a namespaced key.
 *
 * Best-effort on purpose: a key containing a raw colon (written by something
 * else) parses as the part before it, which is what a migration wants to know.
 * @experimental
 */
export function namespaceOf(key: string): string | undefined {
  const at = key.indexOf(SEPARATOR);
  if (at < 0) {
    return undefined;
  }
  return unescapePart(key.slice(0, at));
}

/**
 * The key inside a namespace, or undefined when the key belongs to another one.
 *
 * The local key may be empty, which is why the answer is undefined rather than
 * null for "not this namespace": an empty key is a real key, and a caller testing
 * for falsiness would drop it.
 * @experimental
 */
export function keyWithin(key: string, namespace: string): string | undefined {
  const prefix = keyPrefix(namespace);
  if (!key.startsWith(prefix)) {
    return undefined;
  }
  return unescapePart(key.slice(prefix.length));
}
