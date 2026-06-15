import type { GpuCapabilities } from "./types";

export function probeGpuCapabilities(): GpuCapabilities {
  if (typeof document === "undefined") {
    return {
      hasWebGL2: false,
      hasFloatRenderTargets: false,
      maxTextureSize: 0,
      maxTextureUnits: 0,
    };
  }

  const canvas = document.createElement("canvas");
  const gl = canvas.getContext("webgl2", {
    antialias: false,
    powerPreference: "high-performance",
  });

  if (!gl) {
    return {
      hasWebGL2: false,
      hasFloatRenderTargets: false,
      maxTextureSize: 0,
      maxTextureUnits: 0,
    };
  }

  return {
    hasWebGL2: true,
    hasFloatRenderTargets: Boolean(gl.getExtension("EXT_color_buffer_float")),
    maxTextureSize: gl.getParameter(gl.MAX_TEXTURE_SIZE) as number,
    maxTextureUnits: gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS) as number,
  };
}
