/**
 * Section 2 — Hologram Rendering Module
 * Exposes the warm bronze & antique gold Three.js GLTFLoader hologram pipeline,
 * shader constants, platform builder, particle field, and wireframe placeholder.
 */

export {
  createCyanHologramMaterial as createBronzeHologramMaterial,
  createHoloPlatform,
  createHoloParticles,
  createWireframePlaceholder,
} from '../components/hologram/hologramShader';

export {
  HOLO_PALETTE,
  createHoloStageDisc,
} from '../components/hologram/hologramMaterials';

export const HOLOGRAM_RENDER_SPEC = {
  baseColorHex: 0x9c642d,
  rimColorHex: 0xebb96a,
  coolEdgeColorHex: 0x62b0df,
  platformColor: 'warm bronze & antique gold concentric rings',
  scanLineDirection: 'upward',
  fadeInStyle: 'slow smooth opacity ramp',
  preservesRealProportions: true,
  autoCenterAndScale: true,
  supportsOrbitMouseAndTouch: true,
  supportsZoom: true,
  supportsAutoRotateToggle: true,
} as const;
