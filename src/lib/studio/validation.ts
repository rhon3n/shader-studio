import type { GpuCapabilities, PerformanceBudget, StudioProject, TransformModule } from "./types";

export function validateProject(project: StudioProject, moduleRegistry: TransformModule[]): string[] {
  const messages: string[] = [];
  const moduleIds = new Set(moduleRegistry.map((transform) => transform.id));

  for (const layer of project.layers) {
    if (!moduleIds.has(layer.moduleId)) {
      messages.push(`Layer ${layer.id} uses unknown transform module ${layer.moduleId}.`);
    }
  }

  for (const transform of moduleRegistry) {
    for (const param of transform.params) {
      if (!param.label.trim()) {
        messages.push(`${transform.id}.${param.key} is missing a label.`);
      }
      if (!param.tooltip.trim()) {
        messages.push(`${transform.id}.${param.key} is missing a tooltip.`);
      }
      if (!param.appliesTo.includes(transform.id)) {
        messages.push(`${transform.id}.${param.key} must list ${transform.id} in appliesTo.`);
      }
      if (param.defaultValue === undefined) {
        messages.push(`${transform.id}.${param.key} is missing a default value.`);
      }
    }
  }

  return messages;
}

export function computePerformanceBudget(
  project: StudioProject,
  moduleRegistry: TransformModule[],
  capabilities: GpuCapabilities,
): PerformanceBudget {
  const modulesById = new Map(moduleRegistry.map((transform) => [transform.id, transform]));
  const activeModules = project.layers
    .filter((layer) => layer.enabled)
    .map((layer) => modulesById.get(layer.moduleId))
    .filter((transform): transform is TransformModule => Boolean(transform));

  const activeLayers = activeModules.length;
  const particleLayers = activeModules.filter((transform) => transform.id === "particular-drift").length;
  const cpuReadbackLayers = activeModules.filter((transform) => transform.inputMode === "snapshot").length;
  const totalCost = activeModules.reduce((sum, transform) => sum + transform.cost, 0);
  const exportPixels = project.exportSettings.width * project.exportSettings.height;
  const largestDimension = Math.max(project.canvas.width, project.canvas.height, project.exportSettings.width, project.exportSettings.height);
  const recommendedPreviewScale = totalCost >= 9 || largestDimension > 2048 ? 0.45 : activeLayers >= 3 ? 0.65 : 1;
  const warnings: string[] = [];

  if (!capabilities.hasWebGL2) {
    warnings.push("WebGL2 is unavailable; shader preview and export cannot run in this browser.");
  }
  if (!capabilities.hasFloatRenderTargets) {
    warnings.push("Float render targets are unavailable; high-precision effects will use lower precision.");
  }
  if (activeLayers > 4) {
    warnings.push("Active transform layers exceed the smooth-editor limit of 4.");
  }
  if (particleLayers > 1) {
    warnings.push("Particle layers exceed the smooth-editor limit of 1.");
  }
  if (cpuReadbackLayers > 1) {
    warnings.push("CPU/readback layers exceed the smooth-editor limit of 1.");
  }
  if (largestDimension > capabilities.maxTextureSize) {
    warnings.push(`Canvas or export dimensions exceed the GPU max texture size of ${capabilities.maxTextureSize}px.`);
  }
  if (activeLayers + 2 > capabilities.maxTextureUnits) {
    warnings.push(`Layer stack may exceed the available ${capabilities.maxTextureUnits} texture units.`);
  }
  if (totalCost >= 9) {
    warnings.push(`Layer cost is high; consider preview scale ${recommendedPreviewScale.toFixed(2)} for smoother editing.`);
  }

  const hasHighAscii = project.layers.some((layer) => {
    const transform = modulesById.get(layer.moduleId);
    return layer.enabled && transform?.id === "ascii" && Number(layer.params.resolution ?? 64) >= 140;
  });
  const hasLiquidEdgePull = project.layers.some((layer) => {
    const transform = modulesById.get(layer.moduleId);
    return layer.enabled && transform?.id === "liquid-shape" && Number(layer.params.edgePull ?? 0) >= 0.75;
  });

  if (hasHighAscii && exportPixels >= 1920 * 1080) {
    warnings.push("High ASCII resolution at large export size may be slow.");
  }
  if (hasLiquidEdgePull && exportPixels >= 1920 * 1080) {
    warnings.push("Liquid edge pull at high export scale may be slow.");
  }
  if (project.media.kind === "video" && (project.media.width ?? 0) * (project.media.height ?? 0) >= 1920 * 1080) {
    warnings.push("Large video sources may slow deterministic exports.");
  }

  return {
    activeLayers,
    particleLayers,
    cpuReadbackLayers,
    totalCost,
    recommendedPreviewScale,
    warnings,
  };
}
