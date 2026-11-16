// Event prop names: the DOM idiom is canonical, the kit's older names are aliases.
//
// A host reading two component libraries compares prop tables. Writing an
// `onClick` in one and an `onPress` in the other, for the same gesture, is a
// translation the host should not have to make — and a host writing a shared
// props object cannot make it at all. So the schema names the events the way the
// DOM does, and the names this kit used before stay accepted as aliases.
//
// The rule, one entry per pair:
//
//   onClick   the gesture that activates an element      was onPress, onAction
//   onChange  a value the user changed                   was onValueChange,
//                                                        onCheckedChange, ...
//   onInput   text a field received as the user typed    was onQueryChange, ...
//
// `onOpenChange` is already the DOM-idiomatic name, so it is not an alias of
// anything and is not listed here. Names that describe the kit's model rather
// than a DOM event (`onComplete`, `onReject`, `onSortChange`, ...) are left
// alone: renaming them would be a rename, not a translation.
//
// What derives from this table:
//
// - a component declares the canonical prop and lists the old name it had
//   (`onClick: prop.fn().aliasedAs("onPress")`); `defineComponent` adds the alias
//   prop and checks the pair against this table, so a component can only claim a
//   name this file declares — and the pair is written down only here;
// - the props type of a component therefore accepts both names
//   (`PropsOf`, `ResolvedProps`);
// - props resolution folds an alias onto its canonical prop before setup sees
//   them, with the canonical name winning when a host passes both — one call per
//   gesture, never two (see `resolveProps` in ./component);
// - adapters derive their host-name -> schema-name map with `eventMapFor`, so
//   adding an alias here adds it to every adapter.
//
// @stable — follows semver.

/** Canonical event prop name -> the names it also answers to. */
export const eventNameAliases = {
  onClick: ["onPress", "onAction"],
  onChange: [
    "onValueChange",
    "onCheckedChange",
    "onPressedChange",
    "onTokensChange",
    "onFilesChange",
    "onCropChange",
    "onPageChange",
    "onIndexChange",
    "onSelectionChange",
    "onExpandedChange",
  ],
  onInput: ["onInputChange", "onQueryChange", "onInputValueChange"],
} as const;

export type EventNameAliases = typeof eventNameAliases;

/** The DOM-idiomatic names a component declares. */
export type CanonicalEventName = keyof EventNameAliases;

/** The old names one canonical name also answers to. */
export type AliasesOf<Canonical extends CanonicalEventName> = EventNameAliases[Canonical][number];

/** Every alias, as one union. */
export type AliasEventName = {
  [Canonical in CanonicalEventName]: AliasesOf<Canonical>;
}[CanonicalEventName];

/** Whether a prop name is a canonical event name. */
export function isCanonicalEventName(name: string): name is CanonicalEventName {
  return Object.prototype.hasOwnProperty.call(eventNameAliases, name);
}

/** The names a canonical name also answers to; empty for anything else. */
export function aliasesOf(canonical: string): readonly string[] {
  return isCanonicalEventName(canonical) ? eventNameAliases[canonical] : [];
}

/** The canonical name an alias stands for, or `undefined` when it is not an alias. */
export function canonicalEventName(alias: string): CanonicalEventName | undefined {
  for (const canonical of Object.keys(eventNameAliases) as CanonicalEventName[]) {
    const aliases: readonly string[] = eventNameAliases[canonical];
    if (aliases.includes(alias)) {
      return canonical;
    }
  }
  return undefined;
}

/**
 * Every pair in the table, alias first, in declaration order.
 *
 * Adapters that keep their own map (`events: { onClick: "onPress" }`) are
 * replaced by this: there is one list, here.
 */
export function eventAliasPairs(): readonly (readonly [
  alias: string,
  canonical: CanonicalEventName,
])[] {
  const pairs: [string, CanonicalEventName][] = [];
  for (const canonical of Object.keys(eventNameAliases) as CanonicalEventName[]) {
    for (const alias of eventNameAliases[canonical]) {
      pairs.push([alias, canonical]);
    }
  }
  return pairs;
}

/**
 * The event map a schema needs: every alias prop it declares, mapped to the
 * canonical prop the adapter should feed.
 *
 * `defineComponent` marks the alias props it adds with `aliasOf`, so this is a
 * read of that mark rather than a second copy of the table. An adapter calls it
 * with `factory.props` and passes the result as its event map.
 */
export function eventMapFor(
  schema: Record<string, { readonly aliasOf?: string } | undefined>,
): Record<string, string> {
  const map: Record<string, string> = {};
  for (const [name, spec] of Object.entries(schema)) {
    if (spec?.aliasOf !== undefined) {
      map[name] = spec.aliasOf;
    }
  }
  return map;
}
