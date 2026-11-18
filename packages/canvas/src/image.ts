// Decodes an image URL into an ImageBitmap that drawImage can paint and renderToBitmap can export.
//
// This is the one asynchronous step in the image path, and it is kept out of the primitive: drawImage
// is a synchronous paint that takes a source already decoded. The loader does not cache, does not retry
// and does not know a board. A host keeps the bitmap it is given, closes it when the element that used
// it is gone, and draws it.
//
// The DOM is touched only inside the function body. The capabilities gate imports index.ts in a bare
// Node process, so a top-level reference to `Image` or `createImageBitmap` would fail that import.
//
// Every failure resolves to `undefined` and nothing is logged. A missing bitmap is a state the host
// already draws (a placeholder), so the loader reports the absence rather than making the host catch
// an error it would only turn back into the same placeholder.
//
// @experimental — new surface; the signature may change in any minor release.

/** How the image is requested. */
export interface LoadImageOptions {
  /**
   * The CORS mode of the request. Defaults to `anonymous`, and the default is the point of the
   * option. A cross-origin image drawn without CORS taints the canvas, and the next `toDataURL`
   * then throws a SecurityError, which breaks an export with no visible failure. With `anonymous`
   * a server that sends no CORS headers fails to load instead: the placeholder stays, the promise
   * resolves `undefined`, and the export still works. The cost is that such third-party images are
   * unavailable, so a host needs a local-file entry point. `data:` URLs are unaffected.
   *
   * There is no option to skip CORS. A request that would taint the canvas is not offered.
   */
  readonly crossOrigin?: "anonymous" | "use-credentials";
}

/**
 * Decodes an image URL into an `ImageBitmap`, or resolves `undefined` when it cannot.
 *
 * The bitmap is the decoded pixels, which is what a canvas draws and exports. The function resolves
 * `undefined`, and never rejects, when any of these holds: the request fails (`onerror`), decoding
 * fails, the bitmap cannot be created, or the environment has no `Image`, no `createImageBitmap`, or
 * an `Image` without `decode` (jsdom and Node have none of these). Resolving rather than rejecting is
 * deliberate: the host draws its placeholder for an absent bitmap, so a failure is a state, not an error.
 *
 * The CORS mode is set before `src`, because setting `src` starts the request and the mode is part of
 * it. See {@link LoadImageOptions.crossOrigin} for why it defaults to `anonymous`.
 */
export async function loadImageBitmap(src: string, options?: LoadImageOptions): Promise<ImageBitmap | undefined> {
  try {
    // Checked here, inside the body: a Node process has none of these, and the answer is "no image",
    // not an error.
    if (typeof globalThis.Image !== "function" || typeof createImageBitmap !== "function") return undefined;
    const img = new globalThis.Image();
    if (typeof img.decode !== "function") return undefined;

    img.crossOrigin = options?.crossOrigin ?? "anonymous";
    // Both failure paths resolve the same way: `onerror` for a request that never produced an image,
    // and a rejected `decode` for one that arrived but did not decode. A browser may fire either or both.
    // The order matters: `src` is set before `decode()` is called. A decode on an image with no source
    // rejects at once, which would make every load fail.
    const decoded = new Promise<boolean>((resolve) => {
      img.onerror = () => resolve(false);
      img.src = src;
      img.decode().then(
        () => resolve(true),
        () => resolve(false),
      );
    });
    if (!(await decoded)) return undefined;
    return await createImageBitmap(img);
  } catch {
    return undefined;
  }
}
