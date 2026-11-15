// Instance ids: one counter, one format, allocated only when the host did not
// supply an id.
//
// A component that owns ids (a trigger and its panel, a field and its hint) has
// to make them unique in a document without asking the host for anything. The
// rules are the same for every component, so the implementation is here rather
// than copied per file:
//
// - **Unique per document.** A counter, not a clock or randomness, so a render
//   sequence stays reproducible and a failing test reproduces exactly.
// - **Stable for the instance's life.** Once allocated, the value never changes
//   (a changing `aria-describedby` target would silently break the reference).
// - **Lazy.** A host that passes `id` must consume no counter value, and a
//   component that never needs an id must not allocate one: allocation order is
//   what makes a server render and its hydration disagree.
// - **One format, `<kit>-<component>-<n>`** (`ui-kit-tabs-1`): the number is
//   only unique within its composite key, and a stylesheet or a test can read
//   which component an id belongs to.
//
// A host that server-renders should pass `id` anyway: two renders that mount
// different sets of components allocate different numbers, and no counter can
// know what the server did.

const counters = new Map<string, number>();

/** The next id in `prefix`'s own sequence, e.g. `ui-kit-tabs-1`. */
export function createInstanceId(prefix: string): string {
  const next = (counters.get(prefix) ?? 0) + 1;
  counters.set(prefix, next);
  return `ui-kit-${prefix}-${next}`;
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
