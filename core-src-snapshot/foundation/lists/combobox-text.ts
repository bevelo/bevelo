// Text decisions every combobox needs, independent of DOM or rendering. A
// selected label is display text rather than a query, and a create row is
// offered only for trimmed text that does not already name an option.
//
// @experimental — the shape may change in any minor release; it becomes @stable when a component ships on it.

/** The smallest option shape the text decisions need. */
export interface ComboboxTextOption {
  readonly value: string;
  readonly label: string;
}

/** The label for a selected value, or empty text when the value names nothing. */
export function comboboxSelectedLabel(
  value: string | undefined,
  options: readonly ComboboxTextOption[],
): string {
  if (value === undefined || value === "") return "";
  return options.find((option) => option.value === value)?.label ?? "";
}

/**
 * The text filtering should use. When the field exactly shows the selected
 * label it is idle display text, so the popup starts unfiltered instead of
 * filtering every other option away.
 */
export function comboboxEffectiveQuery(
  text: string,
  value: string | undefined,
  options: readonly ComboboxTextOption[],
): string {
  return text === comboboxSelectedLabel(value, options) ? "" : text;
}

/**
 * The text a create row would add, or empty when no row should exist.
 * Repeating an option value exactly or its label case-insensitively is not a
 * creation; it is the same choice spelled again.
 */
export function comboboxCreateText(
  text: string,
  options: readonly ComboboxTextOption[],
): string {
  const query = text.trim();
  if (query === "") return "";
  const exists = options.some((option) =>
    option.value === query || option.label.toLowerCase() === query.toLowerCase()
  );
  return exists ? "" : query;
}
