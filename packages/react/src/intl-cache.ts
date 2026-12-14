// Cached Intl formatters shared across gauge, calendar, and date-segment components.
//
// Internal: not exported from any public subpath.

const numberFormats = /* @__PURE__ */ new Map<string, Intl.NumberFormat>();
const dateTimeFormats = /* @__PURE__ */ new Map<string, Intl.DateTimeFormat>();
const displayNamesCache = /* @__PURE__ */ new Map<string, Intl.DisplayNames>();

function cacheKey(locale: string | undefined, options: unknown): string | undefined {
  if (options === undefined) return locale ?? "";
  try {
    return `${locale ?? ""}\0${JSON.stringify(options)}`;
  } catch {
    return undefined;
  }
}

function getOrCreate<T>(cache: Map<string, T>, key: string | undefined, create: () => T): T {
  if (key === undefined) return create();
  let hit = cache.get(key);
  if (hit === undefined) {
    hit = create();
    if (cache.size >= 256) cache.clear();
    cache.set(key, hit);
  }
  return hit;
}

export function cachedNumberFormat(
  locale: string | undefined,
  options?: Intl.NumberFormatOptions,
): Intl.NumberFormat {
  return getOrCreate(
    numberFormats,
    cacheKey(locale, options),
    () => new Intl.NumberFormat(locale, options),
  );
}

export function cachedDateTimeFormat(
  locale: string | undefined,
  options?: Intl.DateTimeFormatOptions,
): Intl.DateTimeFormat {
  return getOrCreate(
    dateTimeFormats,
    cacheKey(locale, options),
    () => new Intl.DateTimeFormat(locale, options),
  );
}

export function cachedDisplayNames(
  locale: string | string[] | undefined,
  options: Intl.DisplayNamesOptions,
): Intl.DisplayNames {
  const loc = Array.isArray(locale) ? locale.join(",") : locale;
  return getOrCreate(
    displayNamesCache,
    cacheKey(loc, options),
    () => new Intl.DisplayNames(locale, options),
  );
}
