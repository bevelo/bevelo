// The Solid port of components/tabs/react/basic.tsx (tabs-basic): the same
// props and visible behaviour, using @bevelo/solid.
import { Tabs } from "@bevelo/solid";

const items = [
  {
    value: "profile",
    label: "Profile",
    content: [{ tag: "p", children: ["Your name, email and avatar, shown wherever you comment."] }],
  },
  {
    value: "notifications",
    label: "Notifications",
    content: [{ tag: "p", children: ["Digest mail is on; mentions are sent immediately."] }],
  },
  {
    value: "billing",
    label: "Billing",
    content: [{ tag: "p", children: ["Three seats are in use."] }],
  },
];

/** Uncontrolled: arrows move and select, Home and End jump to the ends. */
export function Example() {
  return <Tabs label="Account" defaultValue="profile" items={items} />;
}
