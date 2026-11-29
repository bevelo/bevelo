// DOM measurement for a waterfall scroller. The primitive owns placement and
// visibility policy; this binding only reads the element the adapter rendered.
//
// @stable — follows semver.

/** Create a lazy measurement channel for one waterfall scroll container. */
export function createWaterfallChannel(viewport: () => HTMLElement | null) {
  return {
    read() {
      const element = viewport();
      if (element === null) {
        return { scrollTop: 0, viewportHeight: 0 };
      }
      return {
        scrollTop: Number.isFinite(element.scrollTop) ? element.scrollTop : 0,
        viewportHeight: Number.isFinite(element.clientHeight) ? element.clientHeight : 0,
      };
    },
  };
}
