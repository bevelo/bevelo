// Eighth composition proof: a streaming chat log with no primitive behind it.
// bindStickToBottom owns the follow decision and the scrolling; the host owns
// appending messages and the jump button. jsdom has no layout, so the scroller's
// geometry is mocked — the decision logic the mock feeds is the same pure
// function the browser feeds.

import { bindStickToBottom } from "@ui-kit/core";
import { afterEach, describe, expect, it } from "vite-plus/test";

function renderLog(): { scroller: HTMLElement; setGeometry: (geometry: { scrollHeight: number; clientHeight: number }) => void } {
  const scroller = document.createElement("div");
  document.body.append(scroller);
  let geometry = { scrollHeight: 1000, clientHeight: 200 };
  Object.defineProperty(scroller, "scrollHeight", { get: () => geometry.scrollHeight, configurable: true });
  Object.defineProperty(scroller, "clientHeight", { get: () => geometry.clientHeight, configurable: true });
  return {
    scroller,
    setGeometry: (next) => {
      geometry = next;
    },
  };
}

function scrollTo(scroller: HTMLElement, top: number): void {
  scroller.scrollTop = top;
  scroller.dispatchEvent(new Event("scroll"));
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("stick-to-bottom composition", () => {
  it("a fresh log follows: content growth pins the scroll to the end", () => {
    const { scroller, setGeometry } = renderLog();
    const binding = bindStickToBottom(scroller);
    expect(binding.state().following).toBe(true);

    setGeometry({ scrollHeight: 1200, clientHeight: 200 });
    binding.notifyGrew();
    expect(scroller.scrollTop).toBe(1200);
    expect(scroller.hasAttribute("data-following")).toBe(true);
  });

  it("scrolling up ends following, and growth then marks unseen", () => {
    const { scroller, setGeometry } = renderLog();
    const binding = bindStickToBottom(scroller);
    scrollTo(scroller, 800);
    binding.notifyGrew();

    scroller.dispatchEvent(new WheelEvent("wheel", { deltaY: -100, cancelable: true }));
    scrollTo(scroller, 400);
    expect(binding.state().following).toBe(false);

    const before = scroller.scrollTop;
    binding.notifyGrew();
    expect(scroller.scrollTop).toBe(before);
    expect(binding.state().unseen).toBe(true);
    expect(scroller.hasAttribute("data-unseen")).toBe(true);
    setGeometry({ scrollHeight: 1400, clientHeight: 200 });
  });

  it("jumpToEnd resumes following and clears unseen — the jump button's whole job", () => {
    const { scroller } = renderLog();
    const binding = bindStickToBottom(scroller);
    scrollTo(scroller, 800);
    scroller.dispatchEvent(new WheelEvent("wheel", { deltaY: -100, cancelable: true }));
    scrollTo(scroller, 400);
    binding.notifyGrew();
    expect(binding.state().unseen).toBe(true);

    binding.jumpToEnd();
    expect(binding.state().following).toBe(true);
    expect(binding.state().atBottom).toBe(true);
    expect(binding.state().unseen).toBe(false);
    expect(scroller.hasAttribute("data-unseen")).toBe(false);
  });

  it("arriving at the end by hand also resumes following", () => {
    const { scroller } = renderLog();
    const binding = bindStickToBottom(scroller);
    scrollTo(scroller, 800);
    scroller.dispatchEvent(new WheelEvent("wheel", { deltaY: -100, cancelable: true }));
    scrollTo(scroller, 400);
    expect(binding.state().following).toBe(false);

    // The reader scrolls back down to the very end: scrollHeight - clientHeight
    // is 800, so distance reaches zero and following resumes without the button.
    scrollTo(scroller, 795);
    expect(binding.state().following).toBe(true);
  });

  it("onChange fires only when the state actually changes", () => {
    const { scroller } = renderLog();
    let calls = 0;
    const binding = bindStickToBottom(scroller, { onChange: () => { calls += 1; } });
    const initial = calls;
    scrollTo(scroller, 800);
    scrollTo(scroller, 799);
    scrollTo(scroller, 798);
    // Small movements at the end change nothing: the transcript of ten thousand
    // messages must not re-render because nothing happened.
    expect(calls).toBe(initial);
    binding.dispose();
  });
});
