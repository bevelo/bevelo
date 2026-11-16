/**
 * The Open Graph card's size, on its own.
 *
 * It lived in lib/og.tsx under Next, which was fine because that file only
 * imported next/og at type level. Here the renderer is a server-only module
 * (lib/og.server.tsx, satori's engine cannot be bundled for the browser), and a
 * page's head() has to import the size without dragging the renderer in - so the
 * constant is the one thing both halves share.
 */
export const ogImageSize = { width: 1200, height: 630 };
