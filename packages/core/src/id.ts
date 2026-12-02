// Instance ids: one counter, one format, allocated only when the host did not
// supply an id.
//
// A component that owns ids (a trigger and its panel, a field and its hint) has
// to make them unique in a document without asking the host for anything. The
// rules are the same for every component, so the implementation is here rather
// than copied per file:
//
// - **One format, `<kit>-<component>-<n>`** (`ui-kit-tabs-1`): the number is
//   only unique within its own sequence, and a stylesheet or a test can read
//   which component an id belongs to. A seeded sequence puts the seed where the
//   number goes (`ui-kit-tabs-R1`) and numbers a second id for the same
//   prefix after it (`ui-kit-tabs-R1-2`).
// - **Stable for the instance's life.** Once allocated, the value never changes
//   (a changing `aria-describedby` target would silently break the reference).
// - **Lazy.** A host that passes `id` must consume no counter value, and a
//   component that never needs an id must not allocate one.
//
// - **A description is a function of its inputs.** A generated id used to come
//   from one module-level counter, so it depended on how many ids of its own kind
//   the process had already handed out: the docs site's build sent a page whose
//   dialogs were `ui-kit-dialog-33…`, while the browser — a fresh process, its
//   counter at zero — rendered `ui-kit-dialog-40…` against that markup. That
//   breaks hydration and any CSS that pins an id. A pass is now the unit:
//   `describe()` (a description, which belongs to no document) opens a fresh
//   sequence, so the same props always produce the same ids whatever else
//   rendered first (see ./component.ts).
//
// Uniqueness inside a document is the other half, and a counter cannot supply
// it without depending on order. It comes from the **seed**: an adapter that
// knows where an instance sits in a document (React's `useId`) passes one, and
// every id the instance generates is built from it. The React adapter always
// passes one (see @bevelo/react's component.tsx), so a document rendered by a
// framework gets unique ids that are identical on both sides of a server render.
// An instance created without a seed (`create()`) takes its ids from the
// document's own sequence, so a host that mounts components by hand still gets
// distinct ids; such a host has no server render to agree with, or passes `id`
// for the ids a stylesheet or a test pins. A document composed out of unseeded
// descriptions needs the same help: two instances of one component kind would
// both be `ui-kit-dialog-1`, so the host passes `id` (or the adapter, a seed).
//
// @stable — follows semver.

/** One counter per prefix, owned by one pass (or by one document). */
export interface IdSequence {
  /** The next id in `prefix`'s own sequence, e.g. `ui-kit-tabs-1`. */
  next(prefix: string): string;
}

/**
 * How a pass makes its ids unique: a stable per-instance value (React's
 * `useId()`) that every generated id is built from.
 */
export interface IdOptions {
  /**
   * A stable, document-unique seed. `"R1"` produces `ui-kit-dialog-R1` rather
   * than `ui-kit-dialog-1`, which is what keeps two dialogs on one page apart
   * without making the number depend on render order.
   */
  readonly idSeed?: string | undefined;
}

/**
 * A fresh counter, optionally seeded.
 *
 * No seed means the counter is the only source of the number: unique within the
 * sequence and nowhere else. A seed replaces the number for the first id of each
 * prefix, which is what makes the id a function of the instance rather than of
 * the traversal.
 */
export function createIdSequence(seed?: string): IdSequence {
  const counts = new Map<string, number>();
  return {
    next(prefix: string): string {
      const next = (counts.get(prefix) ?? 0) + 1;
      counts.set(prefix, next);
      if (seed === undefined || seed === "") {
        return `ui-kit-${prefix}-${next}`;
      }
      // The seed already tells this instance apart from every other one in the
      // document, so the first id of a prefix needs no number. A component that
      // allocates twice under the same prefix still needs one.
      return next === 1 ? `ui-kit-${prefix}-${seed}` : `ui-kit-${prefix}-${seed}-${next}`;
    },
  };
}

/** The sequence `createInstanceId` allocates from when no pass is running. It
 * belongs to the document: an instance mounted outside any pass (the attaching
 * layer writing ids onto host markup) keeps getting new numbers for as long as
 * the page lives, which is what makes those ids unique. */
const documentSequence = createIdSequence();

let active: IdSequence | undefined;

/**
 * Runs `run` with `sequence` as the counter every allocation uses, and restores
 * the previous one after.
 *
 * Synchronous by design: a pass builds one description from start to finish, so
 * there is no window in which two sequences are live and nothing has to be
 * carried through React's render (which may be interrupted, resumed or thrown
 * away).
 */
export function withIdSequence<Value>(sequence: IdSequence, run: () => Value): Value {
  const previous = active;
  active = sequence;
  try {
    return run();
  } finally {
    active = previous;
  }
}

/** The next id in `prefix`'s own sequence, e.g. `ui-kit-tabs-1`. */
export function createInstanceId(prefix: string): string {
  return (active ?? documentSequence).next(prefix);
}

/**
 * A lazily allocated id for one instance.
 *
 * The returned function allocates on first call and returns the same value
 * after, so a component reads it from `view()` (where props are already known)
 * without spending a counter value it never uses.
 */
export function lazyInstanceId(prefix: string): () => string {
  let id: string | undefined;
  return () => (id ??= createInstanceId(prefix));
}

/** The id an instance should use: the host's when it gave one, else a lazily
 * allocated generated id. */
export function instanceIdFor(hostId: string | undefined, generated: () => string): string {
  return hostId !== undefined && hostId !== "" ? hostId : generated();
}
