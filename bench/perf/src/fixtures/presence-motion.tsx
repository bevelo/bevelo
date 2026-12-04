// A keyed group whose members enter and exit with a 200 ms animation, on motion/react AnimatePresence.

import { useEffect, useLayoutEffect, useState } from "react";
import type { JSX } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { AnimatePresence, motion } from "motion/react";
import { bench } from "../harness";
import type { Fixture } from "../harness";
import { int, keys } from "../data";

let toggle: (show: boolean) => void = () => {};
const hidden = { opacity: 0, y: 8 };
const visible = { opacity: 1, y: 0 };
const enter = { duration: 0.2, ease: "easeOut" } as const;

function Group({ all }: { all: string[] }): JSX.Element {
  const [shown, setShown] = useState<string[]>([]);
  toggle = (show) => flushSync(() => setShown(show ? all : []));
  useLayoutEffect(() => bench.commit(), []);
  useEffect(() => bench.publish({ shown: shown.length }), [shown]);
  return (
    <ul className="presence">
      <AnimatePresence>
        {shown.map((id) => (
          <motion.li key={id} data-row={id} initial={hidden} animate={visible} exit={hidden} transition={enter}>
            {id}
          </motion.li>
        ))}
      </AnimatePresence>
    </ul>
  );
}

export const mount: Fixture = (root, params) => {
  createRoot(root).render(<Group all={keys(int(params, "n", 200))} />);
  return { show: () => toggle(true), hide: () => toggle(false) };
};
