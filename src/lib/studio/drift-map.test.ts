import { describe, expect, it } from "vitest";
import { createDriftFeatureMapForTests, pickDriftPointForTests } from "./drift-map";

function rectanglePixels(width: number, height: number) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = (y * width + x) * 4;
      const inside = x >= 22 && x <= 42 && y >= 14 && y <= 50;
      const value = inside ? 235 : 12;
      data[index] = value;
      data[index + 1] = inside ? 245 : 10;
      data[index + 2] = inside ? 255 : 18;
      data[index + 3] = 255;
    }
  }
  return data;
}

describe("drift feature mapping", () => {
  it("scores visible form edges more strongly than flat media", () => {
    const map = createDriftFeatureMapForTests(rectanglePixels(64, 64), 64, 64, {
      fieldResolution: 64,
      mapMode: "hybrid",
      toneBands: 6,
      hueFocus: 0.55,
    });

    expect(map.sample(22, 32).score).toBeGreaterThan(map.sample(4, 4).score + 0.25);
    expect(map.sample(42, 32).score).toBeGreaterThan(map.sample(56, 56).score + 0.25);
  });

  it("picks deterministic particle candidates from high-scoring form regions", () => {
    const map = createDriftFeatureMapForTests(rectanglePixels(64, 64), 64, 64, {
      fieldResolution: 64,
      mapMode: "edge",
      toneBands: 6,
      hueFocus: 0.55,
    });

    const point = pickDriftPointForTests(map, {
      index: 12,
      seed: 2112,
      formStrength: 2,
      canvasWidth: 64,
      canvasHeight: 64,
    });

    expect(point.score).toBeGreaterThan(0.35);
    expect(point.x).toBeGreaterThanOrEqual(18);
    expect(point.x).toBeLessThanOrEqual(46);
  });
});
