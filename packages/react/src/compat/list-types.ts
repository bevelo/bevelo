// The list-data model the collection components share: an option, a group, a
// separator, and the announcements and match segments their search reports.
import type { ListDataItem } from "../compound-helpers";

export interface ListItem<T = string> {
  readonly value: T;
  readonly label: string;
  readonly keywords?: readonly string[] | undefined;
  readonly disabled?: boolean | undefined;
}

export interface ListGroup<
  T = string,
  Item extends ListItem<T> = ListItem<T>,
> {
  readonly type: "group";
  readonly label?: string | undefined;
  readonly items: readonly (Item | (T & string))[];
}

export interface ListSeparator {
  readonly type: "separator";
}

export type ListData<
  T = string,
  Item extends ListItem<T> = ListItem<T>,
> = readonly (Item | ListGroup<T, Item> | ListSeparator | (T & string))[];

export type ListFilter<T = string> =
  | "contains"
  | "startsWith"
  | ((item: ListItem<T>, query: string) => boolean);

export type SearchFilter<T = string> = ListFilter<T> | "fuzzy";

export interface ListHighlightDetails {
  readonly index: number;
}

export interface MatchSegment {
  readonly text: string;
  readonly match: boolean;
}

export type ListAnnouncement =
  | {
      readonly type: "results";
      readonly count: number;
      readonly query: string;
      readonly loading: boolean;
    }
  | {
      readonly type: "removed";
      readonly label: string;
    };

export type { ListDataItem };
