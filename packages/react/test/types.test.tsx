// The props types a host can name.
//
// The gate runs `tsc`, so a passing typecheck *is* the assertion: the
// `@ts-expect-error` lines below fail the build when the error they expect stops
// happening, and the `expectTypeOf` calls are compile-time equalities. At runtime
// every one of these bodies is inert.

import type { ReactNode } from "react";
import type { Child } from "@bevelo/core";
import { expectTypeOf, it } from "vite-plus/test";
import type { ButtonProps } from "../src/button";
import type { CheckboxProps } from "../src/checkbox";
import type { DialogProps } from "../src/dialog";
import type { SliderProps } from "../src/slider";
import type { ToggleProps } from "../src/toggle";
import type { VirtualListProps } from "../src/virtual-list";
import type { ButtonProps as BarrelButtonProps } from "@bevelo/react";
import type { ButtonProps as SubpathButtonProps } from "@bevelo/react/button";

it("names a Button props object with onClick and a label", () => {
  const props: ButtonProps = {
    label: "Save",
    disabled: true,
    onClick: (event, details) => {
      // The handler receives the event, then the details.
      expectTypeOf(event).toEqualTypeOf<Event | undefined>();
      expectTypeOf(details).toEqualTypeOf<{
        readonly event: Event | undefined;
        readonly source: "mouse" | "keyboard" | "programmatic";
      }>();
    },
  };
  expectTypeOf(props.label).toEqualTypeOf<string | undefined>();
});

it("widens children to React content on a component whose schema takes a list", () => {
  expectTypeOf<ButtonProps["children"]>().toEqualTypeOf<
    ReactNode | readonly Child[] | undefined
  >();
  const props: ButtonProps = { children: <span>Save</span> };
  void props;
});

it("rejects a misspelled prop, a non-function handler and a wrong handler type", () => {
  // @ts-expect-error `lable` is not a prop of ButtonProps
  const misspelled: ButtonProps = { lable: "Save" };
  // @ts-expect-error onClick takes (event, details), not a string
  const wrongHandler: ButtonProps = { onClick: (value: string) => value };
  // @ts-expect-error onClick is a function prop
  const notAFunction: ButtonProps = { onClick: "press" };
  void misspelled;
  void wrongHandler;
  void notAFunction;
});

it("types each change handler with the value it reports", () => {
  expectTypeOf<Parameters<NonNullable<CheckboxProps["onChange"]>>[0]>().toEqualTypeOf<boolean>();
  expectTypeOf<Parameters<NonNullable<ToggleProps["onChange"]>>[0]>().toEqualTypeOf<boolean>();
});

it("declares no onChange where the schema name is already the React idiom", () => {
  // `onOpenChange` is what a React host writes; there is no `onChange` to reach for.
  const dialog: DialogProps = { onOpenChange: (open, reason) => {
    expectTypeOf(open).toEqualTypeOf<boolean>();
    expectTypeOf(reason).toEqualTypeOf<DialogProps["onOpenChange"] extends
      | ((open: boolean, reason: infer Reason) => void)
      | undefined
      ? Reason
      : never>();
  } };
  // @ts-expect-error Dialog declares no onChange
  const wrongName: DialogProps = { onChange: () => {} };
  void dialog;
  void wrongName;
});

it("types a slider's value by its shape", () => {
  const slider: SliderProps<number> = { defaultValue: 10, onChange: (value) => {
    expectTypeOf(value).toEqualTypeOf<number>();
  } };
  const range: SliderProps<number[]> = { defaultValue: [20, 80], onCommit: (value) => {
    expectTypeOf(value).toEqualTypeOf<number[]>();
  } };
  // @ts-expect-error a range takes one number per thumb
  const wrongShape: SliderProps<number[]> = { defaultValue: 10 };
  void slider;
  void range;
  void wrongShape;
});

it("widens a content-returning callback to React content", () => {
  const props: VirtualListProps = {
    count: 10,
    itemSize: 20,
    height: 100,
    renderRow: (index) => <b>{index}</b>,
  };
  void props;
});

it("exports the same props type from the subpath, the barrel and the module", () => {
  expectTypeOf<SubpathButtonProps>().toEqualTypeOf<ButtonProps>();
  expectTypeOf<BarrelButtonProps>().toEqualTypeOf<ButtonProps>();
});
