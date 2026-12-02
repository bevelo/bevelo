// Dates for a React host: Intl formatting, ISO as the fallback, relative time,
// and the locale's field order a date input reads and writes. @bevelo/date owns
// the rules; this is a re-export rather than an adapter.
export {
  dateOrder,
  formatDate,
  formatDateInput,
  formatISODate,
  formatISODateTime,
  formatRange,
  formatRelative,
  parseDate,
  parseDateInput,
} from "@bevelo/date";
export type {
  DateField,
  DateFormatStyle,
  DateOrder,
  FormatDateOptions,
  FormatLocaleOptions,
  ParseDateOptions,
} from "@bevelo/date";
