import { useState } from "react";
import { Pagination } from "@ui-kit/react";
import type { ComponentDoc } from "../types";

export const doc: ComponentDoc = {
  name: "pagination",
  title: "Pagination",
  description:
    "A labelled navigation landmark of page buttons, with Previous and Next at either end and ellipses where the range is truncated. The page is the host's state: the component renders the page it is given, clamped, and reports every activation, so nothing the host holds can disagree with what is on screen.",
  keyboard: [
    {
      keys: "ArrowRight",
      does: "Moves the tab stop to the next page button; in a right-to-left subtree the arrow pairs swap, so ArrowLeft moves forward.",
    },
    {
      keys: "ArrowLeft",
      does: "Moves the tab stop to the previous page button, clamping at the first one because the group does not loop.",
    },
    { keys: "Home", does: "Moves the tab stop to the first page button." },
    { keys: "End", does: "Moves the tab stop to the last page button." },
    {
      keys: "Enter",
      does: "Activates the focused page button, or Previous/Next when one of those has focus.",
    },
    {
      keys: "Space",
      does: "Same as Enter: activates the focused button without scrolling the page.",
    },
    { keys: "Tab", does: "Enters the nav at the current page, then reaches Previous and Next." },
  ],
  notes: [
    "The page is controlled by contract: there is no defaultValue. page is clamped to 1..pageCount before rendering and onPageChange always reports a clamped whole page, so a stale page from a shrunken result set cannot render an empty nav or be reported back.",
    "pageCount below 1 is treated as 1, because a pagination always names a page; with a single page both Previous and Next are disabled.",
    "The numbered buttons are one roving group with a single tab stop — the current page — while Previous and Next are ordinary tab stops at either end. Arrowing between numbers therefore never lands on a button that leaves the page.",
    "The ellipsis is a non-interactive, aria-hidden span in a list item marked data-ellipsis, so it is read as nothing rather than as a control.",
    "The first and last page are always shown; with 2 * siblingCount + 5 pages or fewer every page is shown and no ellipsis appears.",
    "disabled marks the nav aria-disabled and disables every control, which leaves no tab stop; it also refuses api.goTo.",
  ],
  examples: [
    {
      id: "pagination-basic",
      title: "Basic",
      description:
        "Eight pages with the page held in the host. Pressing a number, Previous or Next reports the new page, and the nav re-renders from it.",
      render() {
        const [page, setPage] = useState(3);
        return (
          <div className="stack">
            <Pagination page={page} pageCount={8} onPageChange={setPage} />
            <p data-log>page: {page}</p>
          </div>
        );
      },
    },
    {
      id: "pagination-truncated",
      title: "Truncated range",
      description:
        "Twenty-four pages with page 12 current: the first and last pages stay, one neighbour on each side of the current page is shown, and both gaps become ellipses.",
      render() {
        const [page, setPage] = useState(12);
        return (
          <div className="stack">
            <Pagination page={page} pageCount={24} onPageChange={setPage} />
            <p className="muted">
              siblingCount defaults to 1; the range is a pure function of page, pageCount and
              siblingCount.
            </p>
          </div>
        );
      },
    },
    {
      id: "pagination-siblings",
      title: "Sibling count",
      description:
        "The same page and page count with siblingCount 0 and 2. The number is how many pages sit on each side of the current one, in addition to the first and the last.",
      render() {
        const [narrow, setNarrow] = useState(15);
        const [wide, setWide] = useState(15);
        return (
          <div className="stack">
            <Pagination page={narrow} pageCount={30} siblingCount={0} onPageChange={setNarrow} />
            <Pagination page={wide} pageCount={30} siblingCount={2} onPageChange={setWide} />
          </div>
        );
      },
    },
    {
      id: "pagination-clamped",
      title: "Out-of-range page",
      description:
        "The host holds 999 for a five-page list. The nav renders page 5 and clamps, rather than rendering nothing; the first press reports the clamped page back to the host.",
      render() {
        const [page, setPage] = useState(999);
        return (
          <div className="stack">
            <Pagination page={page} pageCount={5} onPageChange={setPage} />
            <p data-log>page held by the host: {page}</p>
          </div>
        );
      },
    },
    {
      id: "pagination-disabled",
      title: "Disabled",
      description:
        "A disabled nav is one landmark with every control disabled: nothing can be pressed and no page button is in the tab order.",
      render() {
        return (
          <div className="stack">
            <Pagination page={3} pageCount={10} disabled />
            <p className="muted">The nav carries aria-disabled and data-disabled.</p>
          </div>
        );
      },
    },
  ],
};
