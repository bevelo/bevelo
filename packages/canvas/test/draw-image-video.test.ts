// @vitest-environment jsdom
// drawImage with a video source, against the recording stub. A video is drawn by the same call as an
// image; what differs is that its frame size arrives late (videoWidth and videoHeight are 0 until the
// first frame) and changes when the stream changes. The suite pins both: an unready video is stretched,
// and each call reads the frame size as it is at that call. Repainting a playing video is the host's
// job (see the drawImage docs), so nothing here runs a frame loop.

import { describe, expect, it } from "vite-plus/test";
import { drawImage } from "../src/draw";
import { RECT, destinationOf, draws, source, spy, type Call } from "./support/image-recorder";

const SQUARE = { x: 0, y: 0, width: 100, height: 100 };

/** A video-shaped source whose frame size the test can change between draws. */
function video(width: number, height: number): { readonly picture: CanvasImageSource; readonly frame: { videoWidth: number; videoHeight: number } } {
  const frame = { videoWidth: width, videoHeight: height };
  return { picture: source(frame as unknown as Record<string, unknown>), frame };
}

describe("drawImage: a video before its first frame", () => {
  it("a video with no frame yet (0 × 0) is stretched into the rect, even when contain is asked for", () => {
    const stubbed = spy();
    const { picture } = video(0, 0);
    expect(() => drawImage(stubbed.ctx, picture, RECT, { fit: "contain" })).not.toThrow();
    const [call] = draws(stubbed);
    expect(call?.args).toHaveLength(5);
    expect(destinationOf(call as Call)).toEqual([10, 20, 100, 50]);
  });

  it("a video whose width is known but whose height is not is stretched too", () => {
    const stubbed = spy();
    const { picture } = video(640, 0);
    drawImage(stubbed.ctx, picture, RECT, { fit: "contain" });
    expect(destinationOf(draws(stubbed)[0] as Call)).toEqual([10, 20, 100, 50]);
  });

  it("the same video is contained once its frame size arrives", () => {
    const stubbed = spy();
    const { picture, frame } = video(0, 0);
    drawImage(stubbed.ctx, picture, SQUARE, { fit: "contain" });
    frame.videoWidth = 200;
    frame.videoHeight = 100;
    drawImage(stubbed.ctx, picture, SQUARE, { fit: "contain" });
    const [before, after] = draws(stubbed);
    expect(destinationOf(before as Call)).toEqual([0, 0, 100, 100]);
    expect(destinationOf(after as Call)).toEqual([0, 25, 100, 50]);
  });
});

describe("drawImage: a video's frame size is read on every call", () => {
  it("a frame size change is used from the next draw on, not the one before", () => {
    const stubbed = spy();
    const { picture, frame } = video(200, 100);
    drawImage(stubbed.ctx, picture, SQUARE, { fit: "contain" });
    frame.videoWidth = 100;
    frame.videoHeight = 200;
    drawImage(stubbed.ctx, picture, SQUARE, { fit: "contain" });
    const [first, second] = draws(stubbed);
    expect(destinationOf(first as Call)).toEqual([0, 25, 100, 50]);
    expect(destinationOf(second as Call)).toEqual([25, 0, 50, 100]);
  });

  it("a frame that enlarges the picture is smoothed at high quality, and the next frame that shrinks it is not", () => {
    const stubbed = spy();
    const { picture, frame } = video(10, 10);
    drawImage(stubbed.ctx, picture, RECT);
    frame.videoWidth = 1920;
    frame.videoHeight = 1080;
    drawImage(stubbed.ctx, picture, RECT);
    const [small, large] = draws(stubbed);
    expect(small?.state.imageSmoothingQuality).toBe("high");
    expect(large?.state.imageSmoothingQuality).toBe("low");
  });
});
