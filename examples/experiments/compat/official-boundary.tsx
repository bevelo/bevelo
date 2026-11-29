import { Component, createElement, Suspense, useEffect, useState, type ComponentType, type ReactNode } from "react";
import { createRoot } from "react-dom/client";

export type OfficialStatus = "loading" | "mounted" | "error";

interface OfficialMessage {
  readonly source: "ui-next-motion-official";
  readonly id: string;
  readonly status: OfficialStatus;
  readonly message?: string;
}

interface BoundaryProps {
  readonly id: string;
  readonly children: ReactNode;
}

interface BoundaryState {
  readonly error?: Error;
}

function report(id: string, status: OfficialStatus, message?: string): void {
  if (window.parent === window) return;
  window.parent.postMessage({ source: "ui-next-motion-official", id, status, ...(message === undefined ? {} : { message }) } satisfies OfficialMessage, window.location.origin);
}

export function isOfficialMessage(value: unknown): value is OfficialMessage {
  if (typeof value !== "object" || value === null) return false;
  if (!("source" in value) || value.source !== "ui-next-motion-official") return false;
  if (!("id" in value) || typeof value.id !== "string") return false;
  if (!("status" in value)) return false;
  return value.status === "loading" || value.status === "mounted" || value.status === "error";
}

export class OfficialBoundary extends Component<BoundaryProps, BoundaryState> {
  public state: BoundaryState = {};

  public static getDerivedStateFromError(error: Error): BoundaryState {
    return { error };
  }

  public componentDidMount(): void {
    report(this.props.id, "mounted");
  }

  public componentDidCatch(error: Error): void {
    report(this.props.id, "error", error.message);
  }

  public render(): ReactNode {
    if (this.state.error !== undefined) {
      return (
        <main className="official-document-error" data-example-error role="alert">
          <span>COMPATIBILITY GAP</span>
          <h1>当前 compat 尚未覆盖此示例</h1>
          <pre>{this.state.error.message}</pre>
        </main>
      );
    }
    return this.props.children;
  }
}

export function ExternalDependency({ id, name }: { readonly id: string; readonly name: string }) {
  return (
    <div data-example={id} data-dependency-missing role="note">
      <strong>此官方示例需要额外依赖</strong>
      <p>{name}</p>
      <p>源码已移植，未将它伪装成可以运行的案例。</p>
    </div>
  );
}

export function OfficialFrame({ id, component: Component }: { readonly id: string; readonly component: ComponentType }) {
  const [status, setStatus] = useState<OfficialStatus>("loading");
  const [message, setMessage] = useState<string>();
  useEffect(() => {
    const receive = (event: MessageEvent<unknown>): void => {
      if (event.origin !== window.location.origin || !isOfficialMessage(event.data) || event.data.id !== id) return;
      setStatus(event.data.status);
      setMessage("message" in event.data && typeof event.data.message === "string" ? event.data.message : undefined);
    };
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, [id]);
  const embedded = typeof navigator === "undefined" || !navigator.userAgent.includes("jsdom");
  return (
    <section className="official-frame" data-example={id} data-mount-state={status} data-official-component={Component.displayName ?? "Motion example"}>
      {embedded ? <iframe src={"/?official=" + encodeURIComponent(id)} title={id + " · Motion official example"} /> : null}
      {status === "loading" ? <div className="official-frame-loading" role="status">正在运行官方源码…</div> : null}
      {status === "error" ? <div className="official-frame-error" data-example-error role="alert"><strong>当前示例运行失败</strong><pre>{message}</pre></div> : null}
    </section>
  );
}

export function renderOfficial(
  root: HTMLElement,
  id: string | null,
  entries: readonly { readonly id: string; readonly Component: ComponentType; readonly dependency?: string }[],
): void {
  const entry = entries.find((candidate) => "official-" + candidate.id === id);
  document.documentElement.dataset.view = "official";
  const content = entry === undefined
    ? createElement("main", { "data-example-error": true, role: "alert" }, "No official Motion example named " + String(id))
    : entry.dependency === undefined
      ? createElement(entry.Component)
      : createElement(ExternalDependency, { id: "official-" + entry.id, name: entry.dependency });
  createRoot(root).render(
    <Suspense fallback={<div data-example-loading={id ?? "missing"} />}>
      <OfficialBoundary id={id ?? "unknown"}>
        <div className="official-document" data-example={id ?? "missing"}>{content}</div>
      </OfficialBoundary>
    </Suspense>,
  );
}
