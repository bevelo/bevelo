// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
import { BehaviorsPoster } from "@/components/home-behaviors";
import {
  AccordionCard,
  CalendarCard,
  ColorCard,
  CommandCard,
  NumberInputCard,
  OTPCard,
  RatingCard,
  ResizableCard,
  SegmentedCard,
  SliderCard,
  SwitchCard,
  TabsCard,
  TokenInputCard,
  ToolbarCard,
  TreeCard,
} from "@/components/home-cards";
import { hatch } from "@/components/home-patterns";
import { Poster, StartPoster } from "@/components/home-posters";
import {
  AgentsTile,
  AskPoster,
  CanvasTile,
  FlowTile,
  OperatePoster,
  SheetTile,
  TimelineTile,
  WeekTile,
} from "@/components/home-tiles";
import { PhoneShot, PhoneStrip } from "@/components/home-more";
import { CopyPromptButton } from "@/components/copy-prompt";
import { SelectBlueprint } from "@/components/home-select";
import { Logo } from "@/components/site/logo";
import { Link } from "fumadocs-core/framework";
import { cn } from "cn";
import { createFileRoute } from "@tanstack/react-router";

const components = [
  { name: "Color Picker", Card: ColorCard, phone: true },
  { name: "Token Input", Card: TokenInputCard, phone: true },
  { name: "Number Input", Card: NumberInputCard, phone: true },
  { name: "Switch", Card: SwitchCard },
  { name: "Resizable", Card: ResizableCard, phone: true },
  { name: "Slider", Card: SliderCard },
  { name: "Command", Card: CommandCard, phone: true },
  { name: "Accordion", Card: AccordionCard },
  { name: "Rating", Card: RatingCard },
  { name: "Segmented Control", Card: SegmentedCard },
  { name: "Calendar", Card: CalendarCard, phone: true },
  { name: "Tabs", Card: TabsCard },
  { name: "OTP Input", Card: OTPCard },
  { name: "Tree", Card: TreeCard },
  { name: "Toolbar", Card: ToolbarCard },
];

const builds = [
  { name: "Timeline", Tile: TimelineTile },
  { name: "Week", Tile: WeekTile },
  { name: "Agents", Tile: AgentsTile },
  { name: "Spreadsheet", Tile: SheetTile },
  { name: "Canvas", Tile: CanvasTile },
  { name: "Workflow", Tile: FlowTile },
];

function Rule({ className }: { className?: string }) {
  return (
    <div aria-hidden="true" className={cn("relative mb-4 h-2.75", className)}>
      <span className="absolute inset-x-0 top-1.25 h-px bg-[color-mix(in_oklab,var(--foreground)_30%,var(--canvas))]" />
    </div>
  );
}

function Section({
  title,
  children,
}: {
  title: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <>
      <Rule className="mt-20 sm:mt-28" />
      <div className="flex flex-col gap-4 pt-3 sm:gap-5 sm:pt-5">
        <h2 className="text-4xl leading-[1.15] font-[450] tracking-[-0.045em] text-balance sm:text-6xl sm:leading-[1.08] lg:text-7xl">
          {title}
        </h2>
        <p className="max-w-200 text-lg leading-normal tracking-[-0.015em] text-pretty text-foreground/70 sm:text-xl lg:text-2xl lg:leading-[1.45]">
          {children}
        </p>
      </div>
      <div aria-hidden="true" className="h-8 sm:h-10" />
    </>
  );
}

function HomePage() {
  return (
    <div className="relative flex flex-1 flex-col">
      <main data-width="wide" className="container flex-1 pt-6 pb-24 sm:pt-10">
        <h1 className="text-5xl leading-none font-[450] tracking-[-0.045em] text-balance sm:text-6xl sm:leading-[1.08] lg:max-w-[13em] lg:text-7xl xl:text-8xl xl:leading-[1.02]">
          A library of components for agents to build the next generation of
          user interfaces.
        </h1>
        <div className="mt-8 grid grid-cols-1 gap-3 sm:mt-10 lg:grid-cols-[4fr_5fr] lg:gap-4">
          <Poster tone="gray" pattern="none" body="gap-6 sm:gap-10">
            <p className="-ms-[0.04em] text-[clamp(2.75rem,17cqi,6.5rem)] leading-[0.82] font-[450] tracking-[-0.06em]">
              /build-a-component
            </p>
            <div className="flex max-w-184 min-w-0 flex-col items-start gap-5 text-xl leading-normal tracking-[-0.02em] text-pretty text-foreground 2xl:text-[1.375rem] [&_code]:border [&_code]:border-foreground/20 [&_code]:px-1 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-[0.8em] [&_code]:whitespace-nowrap [&_code]:text-foreground">
              <p className="text-2xl leading-[1.4] tracking-[-0.025em] sm:leading-[1.3] 2xl:text-[1.75rem]">
                Say we give an agent a Select component. It can build a Select.
                Makes sense, right?
              </p>
              <p>
                But what if, instead, we gave it the pieces that make up a
                Select? The popup layer (<code>bindAnchoredPanel</code>), choosing from
                the list (<code>bindSelection</code>), and finding an option by typing (<code>bindTypeahead</code>).
              </p>
              <p>
                Now not only can it build a Select, but it can build an
                autocomplete, a combobox or even a new component we haven’t
                thought of yet.
              </p>
              <p className="flex items-center gap-2">
                That’s
                <span className="flex items-center">
                  <Logo
                    role="img"
                    aria-hidden={false}
                    aria-label="Bevelo"
                    className="inline-block h-[1em] w-auto"
                  />
                  .
                </span>
              </p>
              <p>
                We abstracted the complex interactions of user interfaces into
                reusable components. And we taught agents how to build and how
                to use them.
              </p>
            </div>
          </Poster>
          <div className="flex flex-col gap-3 max-lg:contents lg:gap-4">
            <div className="grid grid-cols-2 gap-3 max-lg:order-first lg:gap-4">
              <Link
                href="/docs"
                className="group/docs flex h-16 items-center justify-between gap-4 bg-foreground px-4 text-lg font-[450] tracking-[-0.03em] whitespace-nowrap text-background transition-colors outline-none hover:bg-foreground/85 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-blue max-[359px]:px-3 max-[359px]:text-base sm:h-20 sm:px-8 sm:text-2xl"
              >
                Read the Docs
              </Link>
              <CopyPromptButton className="flex h-16 items-center justify-between gap-4 bg-blue-solid px-4 text-start text-lg font-[450] tracking-[-0.03em] whitespace-nowrap text-white transition-colors outline-none hover:bg-blue-solid-hover focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-blue max-[359px]:px-3 max-[359px]:text-base sm:h-20 sm:px-8 sm:text-2xl">
                Copy Prompt
              </CopyPromptButton>
            </div>
            <Poster
              tone="white"
              pattern="blueprint"
              body="justify-between gap-8"
              className="flex-1"
            >
              <SelectBlueprint />
            </Poster>
          </div>
        </div>
        <Rule className="mt-20 sm:mt-28" />
        <div className="flex flex-col gap-4 pt-3 sm:gap-5 sm:pt-5">
          <h2 className="text-4xl leading-[1.15] font-[450] tracking-[-0.045em] text-balance sm:text-6xl sm:leading-[1.08] lg:text-7xl">
            Behaviors? What are those?
          </h2>
          <p className="max-w-200 text-lg leading-normal tracking-[-0.015em] text-pretty text-foreground/70 sm:text-xl lg:text-2xl lg:leading-[1.45]">
            They are the pieces that make a component work: keyboard
            navigation, focus, selection, popups, drag and drop, and screen
            reader support, composed once in core and rendered in five
            frameworks.
          </p>
        </div>
        <div className="mt-8 sm:mt-10">
          <BehaviorsPoster />
        </div>
        <Rule className="mt-20 sm:mt-28" />
        <div className="flex flex-col gap-4 pt-3 sm:gap-5 sm:pt-5">
          <h2 className="text-4xl leading-[1.15] font-[450] tracking-[-0.045em] text-balance sm:text-6xl sm:leading-[1.08] lg:text-7xl">
            How do I use behaviors <br className="hidden sm:inline" />
            to build components?
          </h2>
          <p className="max-w-200 text-lg leading-normal tracking-[-0.015em] text-pretty text-foreground/70 sm:text-xl lg:text-2xl lg:leading-[1.45]">
            You don’t. Ask your agent. We made them really good at it. The agent
            picks the behaviors it needs and wires them up in your framework.
          </p>
        </div>
        <div className="mt-8 sm:mt-10">
          <AskPoster />
        </div>
        <Section
          title={
            <>
              We built a component library <br className="hidden sm:inline" />
              to get you started.
            </>
          }
        >
          Every component is made from the same behaviors and works in React,
          Vue, Svelte, Solid and Web Components.
        </Section>
        <PhoneStrip
          names={components
            .filter((item) => item.phone)
            .map((item) => item.name)}
          className="relative grid grid-cols-1 gap-3 max-sm:-mx-6 max-sm:flex max-sm:gap-6 max-sm:snap-x max-sm:snap-mandatory max-sm:-my-2 max-sm:overflow-x-auto max-sm:overflow-y-hidden max-sm:overscroll-x-contain max-sm:px-6 max-sm:py-2 max-sm:[scrollbar-width:none] sm:grid-cols-2 xl:grid-cols-3"
        >
          {components.map((item) => (
            <item.Card
              key={item.name}
              className={cn(
                "max-sm:w-[calc(100vw-5rem)] max-sm:shrink-0 max-sm:snap-center",
                !item.phone && "max-sm:hidden",
              )}
            />
          ))}
          {/* Fills the last cell when two to a row leaves one empty. */}
          <div
            aria-hidden="true"
            className="hidden border border-frame sm:block xl:hidden"
            style={hatch}
          />
        </PhoneStrip>
        <Section
          title={
            <>
              We taught agents to generate <br className="hidden sm:inline" />
              any interface from behaviors.
            </>
          }
        >
          Add the Bevelo skill to your agent. It learns all the behaviors and
          how they fit together. It writes less code and gets more of it right.
        </Section>
        <PhoneStrip
          names={builds.map((item) => item.name)}
          className="relative grid grid-cols-1 gap-3 max-sm:-mx-6 max-sm:flex max-sm:gap-6 max-sm:snap-x max-sm:snap-mandatory max-sm:-my-2 max-sm:items-start max-sm:overflow-x-auto max-sm:overflow-y-hidden max-sm:overscroll-x-contain max-sm:px-6 max-sm:py-2 max-sm:[scrollbar-width:none] lg:grid-cols-2 lg:gap-4"
        >
          {builds.map((item) => (
            <PhoneShot key={item.name} width={720}>
              <item.Tile />
            </PhoneShot>
          ))}
        </PhoneStrip>
        <Rule className="mt-20 sm:mt-28" />
        <div className="flex flex-col gap-4 pt-3 sm:gap-5 sm:pt-5">
          <h2 className="text-4xl leading-[1.15] font-[450] tracking-[-0.045em] text-balance sm:text-6xl sm:leading-[1.08] lg:text-7xl">
            And we made them really good <br className="hidden sm:inline" />
            at using what they build.
          </h2>
          <p className="max-w-200 text-lg leading-normal tracking-[-0.015em] text-pretty text-foreground/70 sm:text-xl lg:text-2xl lg:leading-[1.45]">
            They read the page and work the controls directly, without
            screenshots. That makes them more than twice as fast, at less than
            half the cost.
          </p>
        </div>
        <div className="mt-8 sm:mt-10">
          <OperatePoster />
        </div>
        <div className="mt-3 lg:mt-4">
          <StartPoster />
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:mt-4 lg:gap-4">
          <Link
            href="/docs/react/components"
            className="flex h-16 items-center bg-foreground px-6 text-xl font-[450] tracking-[-0.03em] whitespace-nowrap text-background transition-colors outline-none hover:bg-foreground/85 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-blue sm:h-20 sm:px-8 sm:text-2xl"
          >
            Browse Components
          </Link>
          <CopyPromptButton className="flex h-16 items-center justify-between gap-4 bg-blue-solid px-6 text-start text-xl font-[450] tracking-[-0.03em] whitespace-nowrap text-white transition-colors outline-none hover:bg-blue-solid-hover focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-blue sm:h-20 sm:px-8 sm:text-2xl">
            Copy Prompt
          </CopyPromptButton>
        </div>
      </main>
    </div>
  );
}

export const Route = createFileRoute("/")({
  component: HomePage,
});
