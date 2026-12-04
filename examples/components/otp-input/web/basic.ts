import "@bevelo/web/elements/field";
import "@bevelo/web/elements/otp-input";

export function mount(root: HTMLElement) {
  root.innerHTML =
    '<bevelo-field label="Verification code"><bevelo-otp-input length="6" group-size="3"></bevelo-otp-input></bevelo-field>';
}
