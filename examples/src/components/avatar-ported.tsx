// The reference kit's avatar examples, ported as written.
//
// These variants are the reference's `examples/components/avatar/react/*.tsx`
// with one change: the import path. The tree, the part names, the values and the
// copy are the reference's; only the import path changed.

import { Avatar, AvatarFallback, AvatarImage } from "@bevelo/react/avatar";
import type { ComponentDoc } from "../types";

// The reference's two example files, unchanged except for the import above. They
// keep their own names (the second one is renamed `RtlExample` only because both
// files call theirs `Example`), so they can be compared with the originals line
// by line.
const person = {
  name: "shadcn",
  src: "https://github.com/shadcn.png",
}

export function Example() {
  return (
    <div data-slot="row">
      <Avatar>
        <AvatarImage src={person.src} alt={person.name} />
        <AvatarFallback>
          <span aria-hidden="true">CN</span>
          <span data-slot="visually-hidden">shadcn</span>
        </AvatarFallback>
      </Avatar>
    </div>
  )
}

const team = [
  {
    name: "آدا لوفليس",
    initials: "آ ل",
    src: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAACqklEQVR42u2Yu2tUQRSH7z+itShYCBYRMRaSFIKPIj4qMQppVhexEVIYVHwEExGCWUHYCCEhUVZB4osEERITsDFLwJBoYZcqRCzsxA8GhiXujffOmdwzCwO/YnfnnDO/b+7c2ZlJPqz+aWklESACRIAIEAEiQATYpPH3S9dvDPacv3DuVBfiA1/5sQUAHjyePH64rX33jqaiiYBAARjg00c706w3ijCPTyPx5b5z/54s7o0I9sWQFO/eL4MU4M2XDQf3loF0ZYBy6YqbeyPSNQGqLz5J3BtRRA1AOPxeHkIimf3WRNehvbMjt3KJFJsueRPcAYZH31oHGPo5P5ZLpNh0SikAsDsw3ZdOtud1b0SiqUApBQA2Oab72v2rbgAkmgqU0gRwc2+kD+A8fxpnkSbAQPmsBIB0NQB2+fRdudYtASCdIpRSW4W8AOisQuwlfQFItqWirQQnLPk7QBG1vRCPXr4KSeaPFMAcBiQA8iOB9DxwZ/DJu0e9bu5JJF3/SDl077YbAIlBnImZA98+1vK6J0V+nvR2KzG3/Gt94Xl29wSTEta9UH3pe3YAgkO8mcvI4NG9/6vFha/ra59fp1mniYDQL3eXF+tpADS1wO10BIgAESACaAE8m9+4Wa2/nJhKA6CJAMLCAng6s3axb2bfscrOA/3obl8lDYAmE0MwKSQqAzCcB8+MGE9Wl8pD06PVpqJpUzDpFFEAGH71ww65XJSiYEEAU4u/T5Rqvqw3irIU314AZq3HgW/6KPK+GEku97uOPNw+90Z0kYshCcq9A0OScYEvzL1lyPh3kQng37WyANGpH4DL/bPFuzeiaylA8ZMn70T6DwB/+FrujTAgAlAcfvsQ3AEGJlZ03RthwxFAff5kmUVbAXR0j4cAgA1HgBDcG21h8i9D6D5a5WfrvgAAAABJRU5ErkJggg==",
  },
  {
    name: "كاثرين جونسون",
    initials: "ك ج",
    src: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAACqklEQVR42u2YwUtUURSH39/QJgqJZtGkQmGlILkwBhljqHBRUEEkGkIxgsHsXCS6E4UWtig3UiAE2iIXkSs3s3MR1CIRXElEG2nVKuiLG89B59l791zfuQMXfgudd855v+++8+6790a/v822tKIAEAACQAAIAAEgABzQ543a3NTQyL2+2ze6EX/wLz+2AMDblw97r5xrO3WyqbhEgKcADHC5/0KS9UYR5vBpRK7cdxbPpHFvRLArhih/924ZpAB7WzMW7mMG0pUBJsZKdu6NSNcEqK+NS9wbUUQNQDj8Th5CJOn+/W4utD2tXM4kUuJ0yZtgD/BheSx2gKH5+32ZREqcTikFAFYH/76vHWezujci0VSglAIAixxz+9HSRTsAEk0FSmkC2Lk30gew7p/GLtIEuNlzXgJAuhoAq/y/977aIQEgnSKUUpuFnADozEKsJV0BSJaloqUEOyz5O0ARtbUQj14+C0n6RwpgNgMSAPmWQLofWJy7+6TcZeeeRNL1t5TPHg/YAZDoxZ6YHlicuJ7VPSny/aSzU4m9L1MLo9fSuyeYFM/Ohd5X0wMQ7OPJXEoGh+7dHy1+35x8XaskWecSAb4f7taXRpIAuNQCp9MBIAAEgACgBfDz0+TXNw9WaolrOy4RQJhfAD/qtfp0eblSeNV9Ai0MFhOXQINFE0MwKSQqAzCcq3fajadYL0qF50OXmopLB4JJp4gCwO56NR5yuShFwZwAfm1Pf6z2urLeKMpS/HgB6FqHA9/0UWR9MaJM7pf6Tx+feyNukYkh8sq9BUOUcoLPzX3MkPJzkQrg8FyZg7ipG4DN+Vv5uzfi1lKA/JsnayP9B4APvpZ7IwyIABSHP34I9gA77x7pujfChiWAev+k6aKjANaGu3wAwIYlgA/ujY4w+QdlmgOMzzUtTQAAAABJRU5ErkJggg==",
  },
  {
    name: "آلان تورينج",
    initials: "آ ت",
    src: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAACqElEQVR42u2Yz0tVQRTH765/IIJ27qVdLdrUTqJFUDsJIoIHldUiiN4mCzGMqMAEEanErIdaSHJF+iGlaJGgEG8RgkFthCDQZds+MDE87F27d854zzwY+C7ee3POme9n7tx5M5O8+/2lpZVEgAgQASJABIgAEWCbZtcnp15emujvGO87jPjAV35sAYDpD7efXWsbPbenqWgiIFAABrjWfSDLeqMI8/g0El/ux7r25nFvRLAvhqR8934ZpABvNhcd3FsG0pUBXgyfcnNvRLomwEz9icS9EUXUAITD7+UhJJLZb01MXt7/9enVQiLFpkveBHeA9HO/dYChn68HC4kUm04pBQB2B3+7r7YXdW9EoqlAKQUANjmm+9Whs24AJJoKlNIEcHNvpA/gPH8aZ5EmwPydDgkA6WoA7PLpe+n+CQkA6RShlNoq5AVAZxViL+kLQLItFW0lOGHJ3wGKqO2FePTyVUgyf6QA5jAgAZAfCaTngVez1frjC27uSSQ9gDNx7aIbAIlBnImZA+vvh4q6J0V+nvR2K7GwtbwxN5zfPcGkhHUvtPL9bX4AgkO8mcvJ4NG9/6vFxV8ffyyNZlmniYDQL3fra2nmurmWtsDtdASIABEgAmgB1DbmbswPjqf3sgBoIoCwsAAefUvPPK+2Xz+2r3IQ3XxQyQKgycQQTAqJygAM56FbJ40nq0pv58xYd1PRtC2YdIooADysT9ghl4tSFCwJYHrz0/GBii/rjaIsxXcXgFnrceCbPoqiL0ZSyH3blSO7596ILgoxJEG5d2BIci7wpbm3DDn/LnIB/LtWliA69QNwfqqnfPdGdC0FKH/yFJ1I/wHgD1/LvREGRACKw28fgjtA3/KIrnsjbDgCqM+fPLNoJ4Cjd0+HAIANR4AQ3BvtYPIP6eT82uvB/KAAAAAASUVORK5CYII=",
  },
]

export function RtlExample() {
  return (
    <div data-slot="row" dir="rtl">
      {team.map((person) => (
        <Avatar key={person.name}>
          <AvatarImage src={person.src} alt={person.name} />
          <AvatarFallback>{person.initials}</AvatarFallback>
        </Avatar>
      ))}
      <span data-slot="media">+٣</span>
    </div>
  )
}

export const doc: ComponentDoc = {
  name: "avatar-ported",
  title: "Avatar (reference port)",
  description:
    "The reference kit's avatar examples, composed out of a root, an image and a fallback. This page exists to prove the part API against the reference: the examples are the reference's markup, not a second tutorial.",
  notes: [
    "Ported from the reference's examples/components/avatar/react: the markup, the part names and the copy are the reference's; only the import path changed.",
    "The parts are the model: a composed avatar reads its src and alt off <AvatarImage>, so the host writes the person once instead of repeating them as props.",
    "Both parts are always rendered on a composed avatar, with hidden on whichever the state is not showing: the host placed both, so neither may vanish from the tree.",
    "The image's own load and error events move the state, exactly as in the whole component: a failed picture is what shows the fallback.",
  ],
  examples: [
    {
      id: "avatar-ported-basic",
      title: "Basic",
      description:
        "The reference's basic example: a root with the image and a two-line fallback, the visible initials and a visually hidden name.",
      render() {
        return <Example />;
      },
    },
    {
      id: "avatar-ported-rtl",
      title: "Right to left",
      description:
        "The reference's rtl example: three people, each with a picture and initials, in a right-to-left row with a count beside them.",
      render() {
        return <RtlExample />;
      },
    },
  ],
};
