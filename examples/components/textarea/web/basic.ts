import "@bevelo/web/elements/field";
import "@bevelo/web/elements/textarea";

export function mount(root: HTMLElement) {
  root.innerHTML =
    '<bevelo-field label="Message"><bevelo-textarea name="message" placeholder="Type your message here…"></bevelo-textarea></bevelo-field>';
}
