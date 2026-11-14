// The public surface of the core package: four layers and the components
// built on them. Subpath exports (./signal, ./machine, ./render, ./component,
// ./button, ./slider) exist for adapters and for tests that want one layer
// without the rest.

export { atom, batch, computed, createScope, effect, flush, untrack } from "./signal";
export type { Atom, Cleanup, ReadonlySignal, Scope } from "./signal";

export { createMachine } from "./machine";
export type {
  Machine,
  MachineOptions,
  MachineSpec,
  Send,
  StateName,
  StateSpec,
  Transition,
  TransitionList,
} from "./machine";

export { create as createElement, update as updateElement } from "./render";
export type { AttrValue, Child, Description, PatchReport } from "./render";

export { defineComponent, prop } from "./component";
export type {
  ComponentDefinition,
  ComponentInstance,
  MachineHandle,
  PropSpec,
  PropsOf,
  ResolvedProps,
  SetupContext,
  SetupResult,
} from "./component";

export { button } from "./components/button";
export type {
  ButtonContext,
  ButtonEvents,
  ButtonStates,
  PressDetails,
} from "./components/button";

export { clamp, slider, snap, valueFromPointer } from "./components/slider";
export type { SliderContext, SliderEvents, SliderStates } from "./components/slider";

export {
  calendar,
  calendarGrid,
  DEFAULT_TODAY,
  moveFocus,
  resolveFocus,
} from "./components/calendar";
export type {
  CalendarGrid,
  CalendarGridOptions,
  FocusBounds,
  FocusResolveOptions,
} from "./components/calendar";

export { sortable } from "./components/sortable";
export type {
  SortableApi,
  SortableContext,
  SortableEvents,
  SortableItem,
  SortableOrientation,
  SortableStates,
} from "./components/sortable";

export { virtualList } from "./components/virtual-list";
export type { VirtualListAlign, VirtualListVisibleRange } from "./components/virtual-list";
