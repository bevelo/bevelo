// What a pointer did, for a React host: @ui-kit/dnd's recogniser, which reads the
// time off the event, so a host may drive it from its own pointer handlers.
export { createGestureRecognizer, recognize } from "@ui-kit/dnd";
export type {
  GestureEvent,
  GestureKind,
  GestureOptions,
  GestureRecognizer,
  GestureResult,
  SwipeDirection,
} from "@ui-kit/dnd";
