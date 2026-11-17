/**
 * @stable
 */
import { pagination } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const Pagination = createReactComponent(pagination);

/** Props for `Pagination`. */
export type PaginationProps = PropsOfComponent<typeof Pagination>;

export {
  PaginationFirst,
  PaginationLast,
  PaginationNext,
  PaginationPrevious,
} from "./pagination-parts";
export type { PaginationRootProps } from "./pagination-parts";
