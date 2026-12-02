import "@bevelo/web/elements/otp-input";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  root.innerHTML = '<bevelo-otp-input label="Verification code" name="code" length="6" group-size="3"></bevelo-otp-input>';
  const otp = root.querySelector("bevelo-otp-input");
  otp?.addEventListener("bevelo-change", (event) => {
    otp.value = event.detail;
  });
  otp?.addEventListener("bevelo-complete", (event) => log(root, "code entered: " + event.detail));
}
