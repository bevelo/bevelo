// Generated ids: one helper, one format, for every primitive and binding.
//
// A component that owns ids (a trigger and its panel, a field and its hint) has
// to make them unique in a document without asking the host for anything. The
// format is `bevelo-<component>-<suffix>`, so a stylesheet or a test can read
// which component an id belongs to.
//
// The suffix comes from one of two places:
//
// - **The adapter's seed.** An adapter that knows where an instance sits in a
//   document (React's `useId`) passes `idSeed`, and the id is
//   `bevelo-dialog-<seed>`. It is a function of the instance alone, so a server
//   render and the hydration pass produce the same markup whatever else
//   rendered first.
// - **The document's counter**, when there is no seed. An instance created by
//   hand (a primitive factory called directly, or a DOM binding over host markup) takes the next number in
//   its component's own sequence: `bevelo-dialog-1`, `bevelo-dialog-2`. The
//   number depends on how many ids of that kind the process has handed out, so
//   a server render without seeds will not match its hydration; such a host
//   passes `id`, or its adapter passes a seed.
//
// A host-supplied `id` always wins; a component calls this only for the ids the
// host did not give, and once per instance, so the value never changes for the
// instance's life (a changing `aria-describedby` target would silently break the
// relationship).
//
// @stable

/** The prefix every generated id starts with. */
export const ID_PREFIX = "bevelo";

/** The document's counters, one per component name. */
const counters = /* @__PURE__ */ new Map<string, number>();

/**
 * The id one instance generates for `component`: built from `seed` when the
 * adapter gave one, else the next number in that component's document counter.
 */
export function generateId(component: string, seed?: string): string {
  if (seed !== undefined && seed !== "") {
    return `${ID_PREFIX}-${component}-${seed}`;
  }
  const next = (counters.get(component) ?? 0) + 1;
  counters.set(component, next);
  return `${ID_PREFIX}-${component}-${next}`;
}
