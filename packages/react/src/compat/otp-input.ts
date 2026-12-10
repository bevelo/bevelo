/**
 * Compatibility names over Bevelo's OTP input.
 */
import type { OtpInputState } from "../otp-input";
import type { OtpInputApi } from "../otp-input";
import type { OTPInputSlot } from "../otp-input";
import type { OtpSlotState } from "../otp-input";
import { otpInputPrimitive } from "@bevelo/core";
import type {
  OtpChangeReason,
  OtpSlotData,
  PrimitiveOtpInputOptions,
} from "@bevelo/core";
import type { ComponentProps } from "react";
import type { Controller } from "../controller";

export type OTPInputOptions = PrimitiveOtpInputOptions;
export type OTPInputState = OtpInputState;
export type OtpInputPrimitive = typeof otpInputPrimitive;
export type OTPInputPattern = "numeric" | "alphanumeric";
export type OTPInputSlotData = OtpSlotData;
export type OTPInputSlotProps = ComponentProps<typeof OTPInputSlot>;
export type OTPInputSlotState = OtpSlotState;
export type OTPInputValueChangeReason = OtpChangeReason;
export type OTPInputChangeOptions = {
  readonly reason?: OtpChangeReason | undefined;
  readonly event?: Event | undefined;
};
export type OTPInputController = Controller<OtpInputApi>;
