// What a pointer did, for a React host: @bevelo/dnd's recogniser, which reads the
// time off the event, so a host may drive it from its own pointer handlers.
export { createGestureRecognizer, recognize } from "@bevelo/dnd";
export type {
  GestureEvent,
  GestureKind,
  GestureOptions,
  GestureRecognizer,
  GestureResult,
  SwipeDirection,
} from "@bevelo/dnd";
