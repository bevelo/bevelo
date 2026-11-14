import { useState } from "react";
import { Slider } from "@ui-next/react";
import type { Example } from "./types";

export const sliderExamples: Example[] = [
  {
    id: "slider-basic",
    component: "slider",
    title: "Basic",
    description:
      "Arrows move by one step, PageUp/PageDown by ten, Home/End jump to the ends, and a pointer drag sets the value directly.",
    render() {
      return <Slider defaultValue={30} step={5} />;
    },
  },
  {
    id: "slider-vertical",
    component: "slider",
    title: "Vertical",
    description: "Vertical sliders read from the bottom and use Up/Down; Left/Right do nothing.",
    render() {
      return (
        <div style={{ height: 160 }}>
          <Slider defaultValue={60} orientation="vertical" />
        </div>
      );
    },
  },
  {
    id: "slider-rtl",
    component: "slider",
    title: "Right to left",
    description:
      "Inside dir=rtl the horizontal arrows follow the reading direction: Left increases, Right decreases, and a drag counts from the right edge.",
    render() {
      const [value, setValue] = useState(50);
      return (
        <div dir="rtl">
          <Slider defaultValue={value} />
          <p>{value}</p>
        </div>
      );
    },
  },
];
