// The disclosure foundation's public surface: the open model (a boolean or a
// set, controlled or not, and what a toggle does to it) and the presence model
// (what the four phases mean for the panel's element).
//
// Two modules rather than one because they answer at different times: the open
// model answers on a click, the presence model answers on a render, and an
// animation callback only touches the second. Nothing in core imports this file,
// so a host that only needs the toggle maths does not pay for the phases.
//
// @stable

export { normalizeOpenSet, openState, resolveOpen, resolveOpenSet, toggleOpen, toggleOpenSet } from "./open";
export type { DisclosureState, DisclosureType, TogglePolicy } from "./open";

export { isPanelVisible, panelPresence, phaseAfter } from "./presence";
export type {
  DisclosurePhase,
  DisclosurePhaseEvent,
  PanelPresence,
  PanelPresenceOptions,
  PhaseOptions,
} from "./presence";
