// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
import {
  createPaginationController,
  Pagination,
  PaginationEllipsis,
  PaginationFirst,
  PaginationItem,
  PaginationLast,
  PaginationLink,
  PaginationList,
  PaginationNext,
  PaginationPrevious,
} from "@bevelo/react/pagination";
import * as React from "react";
import { createRoot } from "react-dom/client";
import {
  paginationAction,
  paginationFixture,
  paginationOptions,
} from "../../../../../e2e/conformance/fixtures/pagination";
import "./styles.css";

const pages = createPaginationController();

function Fixture() {
  const { controlled, cancel, rekey, defaultPage, siblings, boundaries, getHref, ...options } = paginationOptions();
  const [action, setAction] = React.useState("");
  const [page, setPage] = React.useState(defaultPage ?? 1);
  const f = paginationFixture;
  return (
    <div className="fixture">
      <button>Before</button>
      <Pagination
        aria-label={f.label}
        className="pagination"
        controller={pages}
        {...options}
        {...(getHref === undefined ? {} : { getHref })}
        {...(siblings === undefined ? {} : { siblingCount: siblings })}
        {...(boundaries === undefined ? {} : { boundaryCount: boundaries })}
        {...(controlled ? { page } : defaultPage === undefined ? {} : { defaultPage })}
        onChange={(next, details) => {
          if (next === cancel) {
            return details.cancel();
          }
          setPage(next);
          setAction(paginationAction(next, details.reason));
        }}
      >
        <PaginationList className="pagination-list" key={rekey ? page : undefined}>
          {({ items }) => (
            <>
              <PaginationItem>
                <PaginationFirst className="pagination-step" aria-label={f.first}>
                  «
                </PaginationFirst>
              </PaginationItem>
              <PaginationItem>
                <PaginationPrevious className="pagination-step" aria-label={f.previous}>
                  ‹
                </PaginationPrevious>
              </PaginationItem>
              {items.map((item) => (
                <PaginationItem key={item}>
                  {typeof item === "number" ? (
                    <PaginationLink className="pagination-link" page={item} />
                  ) : (
                    <PaginationEllipsis className="pagination-ellipsis" />
                  )}
                </PaginationItem>
              ))}
              <PaginationItem>
                <PaginationNext className="pagination-step" aria-label={f.next}>
                  ›
                </PaginationNext>
              </PaginationItem>
              <PaginationItem>
                <PaginationLast className="pagination-step" aria-label={f.last}>
                  »
                </PaginationLast>
              </PaginationItem>
            </>
          )}
        </PaginationList>
      </Pagination>
      <button onClick={() => pages.goTo(f.controller.page)}>{f.controller.label}</button>
      <button>After</button>
      <output role="status" aria-label="Last action">
        {action}
      </output>
    </div>
  );
}

export function mount(root: HTMLElement) {
  createRoot(root).render(
    <React.StrictMode>
      <Fixture />
    </React.StrictMode>,
  );
}
