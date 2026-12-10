/**
 * Compatibility names over Bevelo's avatar.
 *
 * The idle state is a type only: Bevelo starts at `"loading"`, and the extra
 * member keeps an annotation written against the compatibility surface valid.
 */
import { avatarPrimitive } from "@bevelo/core";
import type {
  AvatarStatus,
  AvatarStatusChangeReason,
  PrimitiveAvatarOptions,
  PrimitiveAvatarState,
} from "@bevelo/core";

export type AvatarLoadingStatus = AvatarStatus | "idle";
export type AvatarLoadingStatusChangeReason = AvatarStatusChangeReason;
export type AvatarOptions = PrimitiveAvatarOptions;
export type AvatarState = PrimitiveAvatarState;
export type AvatarPrimitive = typeof avatarPrimitive;
