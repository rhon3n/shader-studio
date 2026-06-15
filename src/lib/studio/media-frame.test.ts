import { describe, expect, it } from "vitest";
import { mediaDrawRectForTests } from "./media-frame";

describe("media frame mapping", () => {
  it("covers the canvas by default and lets focus choose the crop", () => {
    expect(mediaDrawRectForTests({
      fit: "cover",
      focusX: 0.5,
      focusY: 0.5,
      zoom: 1,
      sourceWidth: 100,
      sourceHeight: 100,
      targetWidth: 200,
      targetHeight: 100,
    })).toEqual({ x: 0, y: -50, width: 200, height: 200 });

    expect(mediaDrawRectForTests({
      fit: "cover",
      focusX: 0.5,
      focusY: 0,
      zoom: 1,
      sourceWidth: 100,
      sourceHeight: 100,
      targetWidth: 200,
      targetHeight: 100,
    })).toEqual({ x: 0, y: 0, width: 200, height: 200 });
  });

  it("can contain or stretch media without implicit crop", () => {
    expect(mediaDrawRectForTests({
      fit: "contain",
      focusX: 0.5,
      focusY: 0.5,
      zoom: 1,
      sourceWidth: 100,
      sourceHeight: 100,
      targetWidth: 200,
      targetHeight: 100,
    })).toEqual({ x: 50, y: 0, width: 100, height: 100 });

    expect(mediaDrawRectForTests({
      fit: "stretch",
      focusX: 0.5,
      focusY: 0.5,
      zoom: 1,
      sourceWidth: 100,
      sourceHeight: 100,
      targetWidth: 200,
      targetHeight: 100,
    })).toEqual({ x: 0, y: 0, width: 200, height: 100 });
  });
});
