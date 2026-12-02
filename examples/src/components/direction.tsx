import { Direction } from "@bevelo/react";
import type { ComponentDoc } from "../types";

export const doc: ComponentDoc = {
  name: "direction",
  title: "Direction",
  description:
    "Sets the writing direction for everything inside it. It renders a dir attribute rather than a class, so the browser's own bidi algorithm, the logical CSS properties and every kit component inside it read the same direction from one source.",
  notes: [
    "A direction set here is inherited: the components inside read their own computed direction and mirror their keys, their chevrons and their popup sides. There is no second prop to set on each child.",
    "dir on a subtree is the platform's mechanism; a stylesheet must use logical properties (margin-inline, inset-inline) for the mirroring to reach it. Physical properties stay physical, which is why the kit's own styles are logical.",
    "The kit never mirrors a transform by scale(-1). A negative scale breaks the rectangle maths in hit testing and dirty rects, so RTL is a direction attribute and a mirrored gesture intent, not a flipped coordinate system.",
    "direction=ltr inside an rtl page is the supported case: a code block or a formula that must stay left-to-right sets its own direction here instead of fighting the page.",
    "It carries no role and no name. It is a direction, not a landmark.",
  ],
  examples: [
    {
      id: "direction-rtl",
      title: "Right to left",
      description:
        "The same content in an RTL subtree. Text alignment, the arrow direction and the popup side all follow the dir attribute, not a class.",
      render() {
        return (
          <Direction direction="rtl">
            <div className="stack">
              <span>مرحبا بالعالم</span>
              <span>This Latin run stays left-to-right inside the RTL paragraph.</span>
            </div>
          </Direction>
        );
      },
    },
    {
      id: "direction-nested",
      title: "An LTR island",
      description:
        "A code sample inside an RTL page sets its own direction, which is the case that a page-level dir gets wrong.",
      render() {
        return (
          <Direction direction="rtl">
            <div className="stack">
              <span>نص عربي</span>
              <Direction direction="ltr">
                <code>const answer = 42;</code>
              </Direction>
            </div>
          </Direction>
        );
      },
    },
  ],
};
