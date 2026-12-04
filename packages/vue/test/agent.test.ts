import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { Button } from "../src/button";
import { createAgent } from "../src/agent";
import { Input } from "../src/input";

afterEach(() => {
  document.body.innerHTML = "";
});

describe("vue/agent", () => {
  it("describes mounted Vue components, invokes actions, guards confirmations, and undoes values", async () => {
    const onClick = vi.fn();
    const inputWrapper = mount(Input, {
      props: { label: "Project Name", defaultValue: "alpha" },
      attachTo: document.body,
    });
    const buttonWrapper = mount(Button, {
      props: { onClick },
      slots: { default: "Deploy" },
      attrs: { "data-agent-confirm": "Confirm deployment" },
      attachTo: document.body,
    });

    const agent = createAgent({ allow: () => true });
    const snap = agent.snapshot();
    expect(snap.outline.join("\n")).toContain('textbox "Project Name"');
    expect(agent.query({ kind: "input" })[0]?.value).toBe("alpha");

    const history = agent.createHistory();
    const updated = await agent.act({
      kind: "invoke",
      target: "Project Name",
      action: "setValue",
      args: ["beta"],
    });
    expect(updated.ok).toBe(true);
    expect(agent.query({ kind: "input" })[0]?.value).toBe("beta");

    const undone = await history.undo();
    expect(undone.ok).toBe(true);
    expect(agent.query({ kind: "input" })[0]?.value).toBe("alpha");

    const deployed = await agent.act({ kind: "click", target: "Deploy" });
    expect(deployed.ok).toBe(true);
    expect(onClick).toHaveBeenCalledTimes(1);

    history.dispose();
    inputWrapper.unmount();
    buttonWrapper.unmount();
  });
});
