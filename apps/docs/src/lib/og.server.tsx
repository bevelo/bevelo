import { ogImageSize } from "@/lib/og-image";
import { ImageResponse } from "takumi-js/response";

// The Open Graph card: the wordmark, the section, the page's title and the
// sentence under it.
//
// This is the one file that could not simply move. next/og's ImageResponse is a
// Next entry point; its engine is satori rendering JSX to SVG and then to PNG.
// takumi-js/response is the same contract - new ImageResponse(jsx, { width,
// height, headers }) returning a Response with an image/png body - and it embeds
// the same Geist face next/og did, so nothing here passes a font and the same URL
// still renders the same image. The markup below is unchanged from the Next
// version, which is what keeps the two cards identical.
//
// The ".server" suffix is TanStack Start's import protection: this module is
// mocked in the client build, so the native renderer can never be pulled into a
// browser bundle.

export interface OgImageOptions {
  title: string;
  description?: string | undefined;
  section?: string | undefined;
  /** How long a crawler may keep the image; absent keeps the engine's default. */
  cacheControl?: string | undefined;
}

const KIT = "A TypeScript component kit with its own kernel.";

function clip(text: string, length: number): string {
  if (text.length <= length) {
    return text;
  }
  return text.slice(0, text.lastIndexOf(" ", length)).trimEnd() + "…";
}

export function renderOgImage({ title, description, section, cacheControl }: OgImageOptions) {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "72px 80px",
          backgroundColor: "#fafafa",
          color: "#0a0a0a",
          fontFamily: "ui-sans-serif, system-ui, -apple-system, sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              width: 52,
              height: 52,
              borderRadius: 14,
              backgroundColor: "#0a0a0a",
              color: "#fafafa",
            }}
          >
            <svg viewBox="0 0 64 64" width="38" height="38" fill="#fafafa">
              <path
                fillRule="evenodd"
                d="M17 12 H26 V26 H40 L48 34 V44 L40 52 H17 Z M26 33 V45 H37 L40 42 V36 L37 33 Z"
              />
              <path fillOpacity="0.85" d="M38 12 H48 V22 Z" />
            </svg>
          </div>
          <div style={{ display: "flex", fontSize: 30, fontWeight: 600, letterSpacing: "-0.02em" }}>bevelo</div>
          {section === undefined ? null : (
            <div style={{ display: "flex", fontSize: 26, color: "#6b7280" }}>· {section}</div>
          )}
        </div>

        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", maxWidth: 980, fontSize: 76, fontWeight: 600, lineHeight: 1.05, letterSpacing: "-0.035em" }}>
            {title}
          </div>
          {description === undefined || description === "" ? null : (
            <div style={{ display: "flex", maxWidth: 920, marginTop: 28, fontSize: 28, lineHeight: 1.35, color: "#6b7280" }}>
              {clip(description, 150)}
            </div>
          )}
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            borderTop: "1px solid #e5e7eb",
            paddingTop: 28,
            fontSize: 22,
            color: "#6b7280",
          }}
        >
          <div style={{ display: "flex" }}>{KIT}</div>
          <div style={{ display: "flex", fontFamily: "ui-monospace, SFMono-Regular, monospace" }}>bevelo</div>
        </div>
      </div>
    ),
    cacheControl === undefined
      ? { ...ogImageSize }
      : { ...ogImageSize, headers: { "cache-control": cacheControl } },
  );
}
