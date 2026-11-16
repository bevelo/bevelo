import { ImageResponse } from "next/og";

// The Open Graph card: the wordmark, the section, the page's title and the
// sentence under it. No font is passed, so next/og draws with the Geist it
// embeds; the family names below are the fallback a browser-like stack would
// use, and Satori resolves them to the embedded face. Nothing here fetches, so
// the same URL always renders the same image.

export const ogImageSize = { width: 1200, height: 630 };

export interface OgImageOptions {
  title: string;
  description?: string | undefined;
  section?: string | undefined;
  /** How long a crawler may keep the image; absent keeps next/og's revalidate default. */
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
              color: "#ffffff",
              fontSize: 24,
              fontWeight: 600,
            }}
          >
            ui
          </div>
          <div style={{ display: "flex", fontSize: 30, fontWeight: 600, letterSpacing: "-0.02em" }}>ui-kit</div>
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
          <div style={{ display: "flex", fontFamily: "ui-monospace, SFMono-Regular, monospace" }}>ui-kit</div>
        </div>
      </div>
    ),
    cacheControl === undefined
      ? { ...ogImageSize }
      : { ...ogImageSize, headers: { "cache-control": cacheControl } },
  );
}
