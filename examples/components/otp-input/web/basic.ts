import "@bevelo/web/elements/otp-input";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  root.innerHTML = '<ui-otp-input label="Verification code" name="code" length="6" group-size="3"></ui-otp-input>';
  const otp = root.querySelector("ui-otp-input");
  otp?.addEventListener("ui-change", (event) => {
    otp.value = event.detail;
  });
  otp?.addEventListener("ui-complete", (event) => log(root, "code entered: " + event.detail));
}
