/** The one sentence the site uses to describe itself, shared by metadata and llms.txt. */
export const SITE_DESCRIPTION =
  "A component kit with its own kernel: a signal graph, a state machine runtime, a description renderer and a platform layer, with motion, drag and drop, virtualisation and dates as packages of their own.";

/** The site's name, which is also the root route's title. */
export const SITE_NAME = "ui-kit";

/**
 * A page's <title>: "Getting started · ui-kit".
 *
 * Next applied this from the root layout's `title.template`; TanStack Router
 * merges a parent's meta with a child's by key, and title is a single value, so
 * the suffix is written here and every head() calls it.
 */
export function pageTitle(title?: string): string {
  return title === undefined || title === "" ? SITE_NAME : title + " · " + SITE_NAME;
}
