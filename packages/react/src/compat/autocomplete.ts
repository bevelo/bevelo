// Compatibility type names for this entry.

import type { AutocompleteReason } from "@bevelo/core";
import { autocompletePrimitive } from "@bevelo/core";
import type { PrimitiveAutocompleteState, PrimitiveAutocompleteApi, PrimitiveAutocompleteOptions, ChangeDetails } from "@bevelo/core";
import type { ComponentProps } from "react";
import type { Controller } from "../controller";
import type { AutocompleteClear, AutocompleteContent, AutocompleteItemIcon, AutocompleteItem } from "../autocomplete";

export type { ListAnnouncement, ListData, ListFilter, ListGroup, ListHighlightDetails, ListItem, ListSeparator, MatchSegment, SearchFilter } from "./list-types";

export type AutocompleteArrowState = PrimitiveAutocompleteState;
export type AutocompleteChangeOptions = { readonly reason?: string | undefined; readonly event?: Event | undefined };
export type AutocompleteClearProps = ComponentProps<typeof AutocompleteClear>;
export type AutocompleteClearState = PrimitiveAutocompleteState;
export type AutocompleteContentProps = ComponentProps<typeof AutocompleteContent>;
export type AutocompleteContentState = PrimitiveAutocompleteState;
export type AutocompleteController = Controller<PrimitiveAutocompleteApi>;
export type AutocompleteDismissReason = AutocompleteReason;
export type AutocompleteEmptyState = PrimitiveAutocompleteState;
export type AutocompleteInputState = PrimitiveAutocompleteState;
export type AutocompleteItemIconProps = ComponentProps<typeof AutocompleteItemIcon>;
export type AutocompleteItemIconState = PrimitiveAutocompleteState;
export type AutocompleteItemProps = ComponentProps<typeof AutocompleteItem>;
export type AutocompleteItemState = PrimitiveAutocompleteState;
export type AutocompleteItemTextState = PrimitiveAutocompleteState;
export type AutocompleteOpenChangeReason = AutocompleteReason;
export type AutocompleteOptions = PrimitiveAutocompleteOptions;
export type AutocompletePrimitive = typeof autocompletePrimitive;
export type AutocompleteStatusState = PrimitiveAutocompleteState;
export type AutocompleteSubmitDetails = ChangeDetails<string>;
export type AutocompleteTriggerState = PrimitiveAutocompleteState;
export type AutocompleteValueChangeDetails = ChangeDetails<string>;
export type AutocompleteValueChangeReason = AutocompleteReason;
