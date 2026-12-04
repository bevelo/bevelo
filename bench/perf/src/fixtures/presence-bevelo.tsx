// A keyed group whose members enter and exit with a 200 ms CSS animation, on usePresenceGroup.

import { useEffect, useLayoutEffect, useState } from "react";
import type { JSX } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { usePresenceGroup } from "@bevelo/react/presence";
import { bench } from "../harness";
import type { Fixture } from "../harness";
import { int, keys } from "../data";

let toggle: (show: boolean) => void = () => {};
const keyOf = (id: string): string => id;

function Group({ all }: { all: string[] }): JSX.Element {
  const [shown, setShown] = useState<string[]>([]);
  toggle = (show) => flushSync(() => setShown(show ? all : []));
  const entries = usePresenceGroup(shown, keyOf);
  useLayoutEffect(() => bench.commit(), []);
  useEffect(() => bench.publish({ shown: shown.length }), [shown]);
  return (
    <ul className="presence">
      {entries.map((entry) => (
        <li key={entry.key} ref={entry.ref} data-row={entry.key}>
          {entry.value}
        </li>
      ))}
    </ul>
  );
}

export const mount: Fixture = (root, params) => {
  createRoot(root).render(<Group all={keys(int(params, "n", 200))} />);
  return { show: () => toggle(true), hide: () => toggle(false) };
};
