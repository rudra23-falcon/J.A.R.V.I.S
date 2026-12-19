import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { HologramAction, HologramState, JarvisVisualState } from '../types';
import { buildHolographicGlobe, getCameraPositionForLatLon } from './hologram/buildGlobe';
import { buildHologramModel, type BuiltHologramModel } from './hologram/buildModels';
import {
  buildJarvisCore3D,
  type JarvisCore3DController,
} from './hologram/buildJarvisCore3D';
import {
  HOLO_PALETTE,
  disposeObjectTree,
} from './hologram/hologramMaterials';
import {
  createCyanHologramMaterial,
  createHoloParticles,
  createHoloPlatform,
  createWireframePlaceholder,
} from './hologram/hologramShader';
import {
  HOLOGRAM_SUBJECT_SPECS,
  type GlobeController,
  type ModelPartMeta,
} from './hologram/types';
import { getCachedGlb, setCachedGlb } from '../utils/glbCache';

export interface CameraActionSignal {
  id: number;
  action: HologramAction;
  degrees?: number;
}

export interface GlbLoadStatus {
  state: 'loading' | 'loaded' | 'error';
  message?: string;
  cached?: boolean;
  partCount?: number;
}

export interface HologramGestureHandle {
  zoomBy: (delta: number) => void;
  rotateBy: (deltaRad: number) => void;
  panBy: (dx: number, dy: number) => void;
  scaleBy: (delta: number) => void;
}

interface HologramViewportProps {
  hologram: HologramState;
  visualState: JarvisVisualState;
  audioLevel: number;
  cameraSignal: CameraActionSignal | null;
  gestureHandleRef?: React.MutableRefObject<HologramGestureHandle | null>;
  onCoreClick?: () => void;
  onGlbStatus?: (status: GlbLoadStatus | null) => void;
  onGlbPartsDiscovered?: (parts: ModelPartMeta[]) => void;
  onAutoRotateChange?: (active: boolean) => void;
}

// Module-scope reusable math helpers (zero GC inside animation loop)
const _targetCamPos = new THREE.Vector3();
const _offset = new THREE.Vector3();
const _spherical = new THREE.Spherical();
const _worldCenter = new THREE.Vector3();
const _meshCenter = new THREE.Vector3();

function detectSoftwareGl(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

// In-memory parsed GLB template cache keyed by URL (backed by persistent IndexedDB ArrayBuffers)
const glbTemplateCache = new Map<string, THREE.Group>();

interface ExplodeEntry {
  mesh: THREE.Mesh;
  restLocalPos: THREE.Vector3;
  explodeDirLocal: THREE.Vector3;
  explodeDist: number;
}

interface PreparedGlbController {
  parts: ModelPartMeta[];
  partCount: number;
  setHighlight: (partKey: string | null) => void;
  setRenderStyle: (style: 'hologram' | 'pbr') => void;
  updateShader: (elapsed: number, fade: number, explodeFactor: number) => void;
  disposeMaterials: () => void;
}

/**
 * Prepares any GLB/GLTF model keeping 100% of original geometry and proportions intact.
 * Supports:
 * - Authentic cyan Fresnel hologram shader (upward scan lines, flicker, smooth fade-in)
 * - Optional solid PBR material toggle
 * - Multi-part Explode View offsets
 * - Reversible component highlighting
 */
function prepareGlbModel(root: THREE.Group, initialStyle: 'hologram' | 'pbr'): PreparedGlbController {
  const discovered = new Map<string, string>();
  const meshEntries: Array<{
    mesh: THREE.Mesh;
    key: string;
    holoMat: THREE.ShaderMaterial;
    pbrMats: THREE.Material[];
    pbrOriginals: Array<{
      mat: THREE.MeshStandardMaterial;
      baseEmissive: THREE.Color;
      baseEmissiveIntensity: number;
    }>;
  }> = [];

  root.updateMatrixWorld(true);
  const fullBox = new THREE.Box3().setFromObject(root);
  fullBox.getCenter(_worldCenter);
  const fullSize = new THREE.Vector3();
  fullBox.getSize(fullSize);
  const modelRadius = Math.max(fullSize.x, fullSize.y, fullSize.z, 0.5) * 0.5;

  const explodeEntries: ExplodeEntry[] = [];

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    obj.castShadow = true;
    obj.receiveShadow = true;

    const rawName = (obj.name || obj.parent?.name || '').trim();
    const cleaned = rawName
      .replace(/[_\-.]+/g, ' ')
      .replace(/\d+$/g, '')
      .trim();
    const key = rawName.toLowerCase();
    if (cleaned.length >= 2 && cleaned.length <= 28 && discovered.size < 12 && !discovered.has(key)) {
      discovered.set(key, cleaned);
    }

    const matList = Array.isArray(obj.material) ? obj.material : [obj.material];
    const clonedPbr = matList.map((m) => m.clone());
    const pbrOriginals: Array<{
      mat: THREE.MeshStandardMaterial;
      baseEmissive: THREE.Color;
      baseEmissiveIntensity: number;
    }> = [];

    for (const m of clonedPbr) {
      if (m instanceof THREE.MeshStandardMaterial || m instanceof THREE.MeshPhysicalMaterial) {
        m.envMapIntensity = Math.max(m.envMapIntensity || 1.0, 1.15);
        pbrOriginals.push({
          mat: m,
          baseEmissive: m.emissive.clone(),
          baseEmissiveIntensity: m.emissiveIntensity,
        });
      }
    }

    const holoMat = createCyanHologramMaterial({ opacity: 0 });
    meshEntries.push({
      mesh: obj,
      key,
      holoMat,
      pbrMats: clonedPbr,
      pbrOriginals,
    });

    // Compute radial explode vector in parent local space
    const meshBox = new THREE.Box3().setFromObject(obj);
    meshBox.getCenter(_meshCenter);
    const outWorld = _meshCenter.clone().sub(_worldCenter);
    const dist = outWorld.length();
    if (dist < 0.001) {
      outWorld.set(0, 1, 0);
    } else {
      outWorld.divideScalar(dist);
    }
    // Transform world direction into parent's local basis
    const parentQuat = new THREE.Quaternion();
    if (obj.parent) {
      obj.parent.getWorldQuaternion(parentQuat);
    }
    const explodeDirLocal = outWorld.clone().applyQuaternion(parentQuat.invert()).normalize();
    explodeEntries.push({
      mesh: obj,
      restLocalPos: obj.position.clone(),
      explodeDirLocal,
      explodeDist: Math.max(modelRadius * 0.45, Math.min(dist * 0.9, modelRadius * 0.9)),
    });
  });

  const applyStyle = (style: 'hologram' | 'pbr') => {
    for (const entry of meshEntries) {
      if (style === 'hologram') {
        entry.mesh.material = entry.holoMat;
        entry.mesh.castShadow = false;
        entry.mesh.receiveShadow = false;
      } else {
        entry.mesh.material =
          entry.pbrMats.length === 1 ? entry.pbrMats[0] : entry.pbrMats;
        entry.mesh.castShadow = true;
        entry.mesh.receiveShadow = true;
      }
    }
  };

  applyStyle(initialStyle);

  const highlightTint = new THREE.Color(0xe6b45c);

  const setHighlight = (partKey: string | null) => {
    const q = partKey ? partKey.trim().toLowerCase() : null;
    for (const entry of meshEntries) {
      const matched = Boolean(q && (entry.key === q || entry.key.includes(q) || q.includes(entry.key)));
      entry.holoMat.uniforms.uHighlight.value = matched ? 1 : 0;
      entry.holoMat.uniforms.uDimmed.value = q && !matched ? 1 : 0;
      for (const orig of entry.pbrOriginals) {
        if (!q) {
          orig.mat.emissive.copy(orig.baseEmissive);
          orig.mat.emissiveIntensity = orig.baseEmissiveIntensity;
        } else if (matched) {
          orig.mat.emissive.copy(highlightTint);
          orig.mat.emissiveIntensity = Math.max(0.55, orig.baseEmissiveIntensity + 0.45);
        } else {
          orig.mat.emissive.copy(orig.baseEmissive);
          orig.mat.emissiveIntensity = orig.baseEmissiveIntensity * 0.4;
        }
      }
    }
  };

  const parts: ModelPartMeta[] = Array.from(discovered.entries()).map(([key, label]) => ({
    key,
    label,
  }));

  return {
    parts,
    partCount: meshEntries.length,
    setHighlight,
    setRenderStyle: applyStyle,
    updateShader: (elapsed: number, fade: number, explodeFactor: number) => {
      for (const entry of meshEntries) {
        entry.holoMat.uniforms.uTime.value = elapsed;
        entry.holoMat.uniforms.uOpacity.value = fade;
      }
      if (explodeEntries.length > 1) {
        for (const e of explodeEntries) {
          e.mesh.position
            .copy(e.restLocalPos)
            .addScaledVector(e.explodeDirLocal, e.explodeDist * explodeFactor);
        }
      }
    },
    disposeMaterials: () => {
      for (const entry of meshEntries) {
        entry.holoMat.dispose();
        for (const m of entry.pbrMats) {
          m.dispose();
        }
      }
    },
  };
}

function normalizeAndGroundModel(root: THREE.Group, targetMaxDim = 3.55, floorY = -1.28) {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const maxDim = Math.max(size.x, size.y, size.z, 0.001);
  const scale = targetMaxDim / maxDim;
  root.scale.multiplyScalar(scale);

  root.position.set(
    -center.x * scale,
    -box.min.y * scale + floorY,
    -center.z * scale
  );
}

export function HologramViewport({
  hologram,
  visualState,
  audioLevel,
  cameraSignal,
  gestureHandleRef,
  onCoreClick,
  onGlbStatus,
  onGlbPartsDiscovered,
  onAutoRotateChange,
}: HologramViewportProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const hologramRef = useRef<HologramState>(hologram);
  const visualStateRef = useRef<JarvisVisualState>(visualState);
  const audioLevelRef = useRef<number>(audioLevel);
  const onCoreClickRef = useRef(onCoreClick);
  const onGlbStatusRef = useRef(onGlbStatus);
  const onGlbPartsRef = useRef(onGlbPartsDiscovered);
  const onAutoRotateChangeRef = useRef(onAutoRotateChange);

  hologramRef.current = hologram;
  visualStateRef.current = visualState;
  audioLevelRef.current = audioLevel;
  onCoreClickRef.current = onCoreClick;
  onGlbStatusRef.current = onGlbStatus;
  onGlbPartsRef.current = onGlbPartsDiscovered;
  onAutoRotateChangeRef.current = onAutoRotateChange;

  const cameraGoalRef = useRef<{
    active: boolean;
    pos: THREE.Vector3;
    lookAt: THREE.Vector3;
  }>({
    active: false,
    pos: new THREE.Vector3(0, 0.12, 5.45),
    lookAt: new THREE.Vector3(0, 0, 0),
  });
  const autoRotateRef = useRef<boolean>(true);
  const activeSubjectRef = useRef<string>('none');
  const stageGroupRef = useRef<THREE.Group | null>(null);
  const core3DRef = useRef<JarvisCore3DController | null>(null);
  const globeRef = useRef<{ group: THREE.Group; controller: GlobeController } | null>(null);
  const activeModelRef = useRef<BuiltHologramModel | null>(null);
  const activeGlbCtrlRef = useRef<PreparedGlbController | null>(null);
  const platformRef = useRef<ReturnType<typeof createHoloPlatform> | null>(null);
  const particlesRef = useRef<ReturnType<typeof createHoloParticles> | null>(null);
  const studioFloorRef = useRef<THREE.Mesh | null>(null);
  const lightsRef = useRef<{
    hemi: THREE.HemisphereLight;
    key: THREE.DirectionalLight;
    rim: THREE.DirectionalLight;
    fill: THREE.DirectionalLight;
    renderer: THREE.WebGLRenderer;
  } | null>(null);
  const maxAnisoRef = useRef<number>(1);
  const transitionScaleRef = useRef<number>(1);
  const gestureScaleRef = useRef<number>(1);
  const gesturePanRef = useRef<THREE.Vector2>(new THREE.Vector2(0, 0));
  const fadeRef = useRef<number>(0);
  const explodeRef = useRef<number>(0);
  const lastSignalIdRef = useRef<number>(0);
  const glbRequestIdRef = useRef<number>(0);

  // Sync controlled autoRotate prop
  useEffect(() => {
    if (typeof hologram.autoRotate === 'boolean') {
      autoRotateRef.current = hologram.autoRotate;
    }
  }, [hologram.autoRotate]);

  // Sync render style toggle (warm bronze-amber hologram shader vs original solid PBR)
  useEffect(() => {
    if (activeGlbCtrlRef.current && hologram.subject === 'custom_glb') {
      activeGlbCtrlRef.current.setRenderStyle(hologram.renderStyle || 'hologram');
    }
  }, [hologram.renderStyle, hologram.subject]);

  // Main scene synchronization
  const syncSceneToHologram = useRef<(state: HologramState) => void>(() => {});
  syncSceneToHologram.current = (state: HologramState) => {
    const stage = stageGroupRef.current;
    if (!stage) return;

    const subjectKey =
      state.subject === 'custom_glb'
        ? `custom_glb:${state.assetMeta?.glbUrl ?? ''}`
        : state.subject === 'wireframe_placeholder'
          ? `wireframe:${state.title}`
          : state.subject;

    const isGlbPbr = state.subject === 'custom_glb' && state.renderStyle === 'pbr';

    // 1. Lighting rig
    const lights = lightsRef.current;
    if (lights) {
      if (isGlbPbr) {
        lights.hemi.color.setHex(0xffffff);
        lights.hemi.groundColor.setHex(0x28282b);
        lights.hemi.intensity = 1.05;
        lights.key.color.setHex(0xffffff);
        lights.key.intensity = 2.7;
        lights.rim.color.setHex(0xe8f4ff);
        lights.rim.intensity = 1.1;
        lights.fill.color.setHex(0xdbeafe);
        lights.fill.intensity = 0.95;
        lights.renderer.toneMappingExposure = 1.08;
      } else {
        lights.hemi.color.setHex(0xf2d9ab);
        lights.hemi.groundColor.setHex(0x160f09);
        lights.hemi.intensity = 0.72;
        lights.key.color.setHex(0xffe2b2);
        lights.key.intensity = 2.25;
        lights.rim.color.setHex(0xc98a3e);
        lights.rim.intensity = 1.45;
        lights.fill.color.setHex(0x7c542c);
        lights.fill.intensity = 0.52;
        lights.renderer.toneMappingExposure = 1.08;
      }
    }

    const isCardOverlay =
      state.subject === 'catalog_card' ||
      state.subject === 'research_card' ||
      state.subject === 'comparison_card';

    // 2. Glowing circular base platform visibility
    if (platformRef.current) {
      platformRef.current.group.visible = state.subject !== 'core' && !isCardOverlay;
      platformRef.current.group.position.y =
        state.subject === 'custom_glb' || state.subject === 'wireframe_placeholder'
          ? -1.32
          : -2.02;
    }
    if (studioFloorRef.current) {
      studioFloorRef.current.visible = isGlbPbr;
    }

    // 3. Swap active 3D object when subject changes
    if (activeSubjectRef.current !== subjectKey) {
      glbRequestIdRef.current += 1;
      const reqId = glbRequestIdRef.current;

      activeGlbCtrlRef.current = null;
      if (activeModelRef.current) {
        stage.remove(activeModelRef.current.group);
        disposeObjectTree(activeModelRef.current.group);
        activeModelRef.current.dispose();
        activeModelRef.current = null;
      }

      if (core3DRef.current) core3DRef.current.group.visible = false;
      if (globeRef.current) globeRef.current.group.visible = false;

      onGlbStatusRef.current?.(null);
      onGlbPartsRef.current?.([]);
      fadeRef.current = 0;
      explodeRef.current = 0;

      if (state.subject === 'core') {
        if (!core3DRef.current) {
          core3DRef.current = buildJarvisCore3D();
          stage.add(core3DRef.current.group);
        }
        core3DRef.current.group.visible = true;
      } else if (state.subject === 'earth') {
        if (!globeRef.current) {
          globeRef.current = buildHolographicGlobe(maxAnisoRef.current);
          stage.add(globeRef.current.group);
        }
        globeRef.current.group.visible = true;
      } else if (state.subject === 'wireframe_placeholder') {
        const ph = createWireframePlaceholder(state.title);
        activeModelRef.current = {
          group: ph.group,
          setHighlightedPart: () => {},
          update: (elapsed, delta) => ph.update(elapsed, delta),
          dispose: ph.dispose,
        };
        stage.add(ph.group);
      } else if (state.subject === 'custom_glb' && state.assetMeta?.glbUrl) {
        const glbUrl = state.assetMeta.glbUrl;
        const isBlobUrl = glbUrl.startsWith('blob:');
        const style = state.renderStyle || 'hologram';

        const mountLoadedRoot = (sourceGroup: THREE.Group, fromCache: boolean) => {
          if (glbRequestIdRef.current !== reqId) return;
          const wrapper = new THREE.Group();
          const cloned = sourceGroup.clone(true);
          normalizeAndGroundModel(cloned, 3.55, -1.28);
          const ctrl = prepareGlbModel(cloned, style);
          activeGlbCtrlRef.current = ctrl;
          wrapper.add(cloned);

          activeModelRef.current = {
            group: wrapper,
            setHighlightedPart: ctrl.setHighlight,
            update: (elapsed) => {
              ctrl.updateShader(elapsed, fadeRef.current, explodeRef.current);
            },
            dispose: () => {
              ctrl.disposeMaterials();
            },
          };
          stage.add(wrapper);
          transitionScaleRef.current = 0.9;
          fadeRef.current = 0.0;
          onGlbPartsRef.current?.(ctrl.parts);
          onGlbStatusRef.current?.({
            state: 'loaded',
            cached: fromCache,
            partCount: ctrl.partCount,
          });
        };

        const memCached = !isBlobUrl ? glbTemplateCache.get(glbUrl) : undefined;
        if (memCached) {
          mountLoadedRoot(memCached, true);
        } else {
          onGlbStatusRef.current?.({
            state: 'loading',
            message: `Downloading real GLB model for ${state.title}...`,
          });

          const loadWithBuffer = async () => {
            try {
              const loader = new GLTFLoader();
              if (isBlobUrl) {
                loader.load(
                  glbUrl,
                  (gltf) => mountLoadedRoot(gltf.scene, false),
                  undefined,
                  (err) => {
                    if (glbRequestIdRef.current !== reqId) return;
                    console.warn('[Jarvis GLB] Local blob load error:', err);
                    onGlbStatusRef.current?.({
                      state: 'error',
                      message: 'Could not parse that GLB/GLTF file. Make sure it is a valid binary .glb.',
                    });
                  }
                );
                return;
              }

              // Check persistent IndexedDB browser cache first
              let buffer = await getCachedGlb(glbUrl);
              let fromCache = false;
              if (buffer && buffer.byteLength > 0) {
                fromCache = true;
              } else {
                const resp = await fetch(glbUrl);
                if (!resp.ok) {
                  throw new Error(`HTTP ${resp.status} downloading 3D model`);
                }
                buffer = await resp.arrayBuffer();
                if (buffer.byteLength < 64) {
                  throw new Error('Downloaded file was empty or invalid.');
                }
                void setCachedGlb(glbUrl, buffer);
              }

              if (glbRequestIdRef.current !== reqId) return;
              loader.parse(
                buffer.slice(0),
                '',
                (gltf) => {
                  glbTemplateCache.set(glbUrl, gltf.scene);
                  mountLoadedRoot(gltf.scene, fromCache);
                },
                (err) => {
                  if (glbRequestIdRef.current !== reqId) return;
                  console.warn('[Jarvis GLB] Parse error:', err);
                  onGlbStatusRef.current?.({
                    state: 'error',
                    message: 'Downloaded model could not be parsed as a valid GLB.',
                  });
                }
              );
            } catch (err) {
              if (glbRequestIdRef.current !== reqId) return;
              console.warn('[Jarvis GLB] Fetch error:', err);
              onGlbStatusRef.current?.({
                state: 'error',
                message:
                  err instanceof Error
                    ? err.message
                    : 'Could not download the GLB model (check network or API token).',
              });
            }
          };
          void loadWithBuffer();
        }
      } else if (!isCardOverlay) {
        const built = buildHologramModel(state.subject);
        if (built) {
          activeModelRef.current = built;
          stage.add(built.group);
        }
      }

      activeSubjectRef.current = subjectKey;
      transitionScaleRef.current = state.subject === 'core' ? 0.68 : 0.72;
    }

    // 4. Camera framing & highlight
    if (state.subject === 'core') {
      autoRotateRef.current = false;
      cameraGoalRef.current = {
        active: true,
        pos: new THREE.Vector3(0, 0.08, 5.45),
        lookAt: new THREE.Vector3(0, 0, 0),
      };
    } else if (state.subject === 'earth' && globeRef.current) {
      const spec = HOLOGRAM_SUBJECT_SPECS.earth;
      const target = state.globeTarget ?? null;
      const arc = state.globeArc ?? null;
      globeRef.current.controller.setArc(arc);
      globeRef.current.controller.focusTarget(arc ? null : target);
      globeRef.current.controller.setHighlightedPart(state.highlightPart ?? null);

      if (arc) {
        autoRotateRef.current = false;
        const p0 = getCameraPositionForLatLon(arc.origin.lat, arc.origin.lon, 1);
        const p1 = getCameraPositionForLatLon(arc.destination.lat, arc.destination.lon, 1);
        const mid = p0.clone().add(p1).normalize();
        const angle = p0.angleTo(p1);
        const dist = Math.min(6.4, Math.max(3.6, 3.1 + angle * 1.45));
        cameraGoalRef.current = {
          active: true,
          pos: mid.multiplyScalar(dist),
          lookAt: new THREE.Vector3(0, 0, 0),
        };
      } else if (target && target.kind !== 'planet') {
        autoRotateRef.current = false;
        const zoomDist =
          target.zoom ??
          (target.kind === 'continent'
            ? 3.45
            : target.kind === 'country'
              ? 2.85
              : target.kind === 'landmark'
                ? 2.15
                : 2.3);
        const camPos = getCameraPositionForLatLon(target.lat, target.lon, zoomDist);
        cameraGoalRef.current = {
          active: true,
          pos: camPos,
          lookAt: new THREE.Vector3(0, 0, 0),
        };
      } else {
        autoRotateRef.current = state.autoRotate ?? true;
        cameraGoalRef.current = {
          active: true,
          pos: new THREE.Vector3(0, 0.55, spec.defaultCameraDist),
          lookAt: new THREE.Vector3(0, 0, 0),
        };
      }
    } else if (activeModelRef.current) {
      activeModelRef.current.setHighlightedPart(state.highlightPart ?? null);
      autoRotateRef.current =
        typeof state.autoRotate === 'boolean' ? state.autoRotate : !state.highlightPart;
      const spec = HOLOGRAM_SUBJECT_SPECS[state.subject] ?? {
        defaultCameraDist: 5.1,
      };
      const dist =
        state.subject === 'custom_glb' || state.subject === 'wireframe_placeholder'
          ? 5.0
          : spec.defaultCameraDist;
      const elevation =
        state.subject === 'solar_system'
          ? 3.8
          : state.subject === 'custom_glb' || state.subject === 'wireframe_placeholder'
            ? 1.15
            : state.subject === 'eiffel_tower' || state.subject === 'building'
              ? 1.15
              : state.subject === 'car' || state.subject === 'motorcycle'
                ? 1.55
                : 1.1;
      const side =
        state.subject === 'custom_glb' ||
        state.subject === 'car' ||
        state.subject === 'motorcycle'
          ? dist * 0.65
          : state.subject === 'engine'
            ? dist * 0.65
            : 0.9;
      const frontZ = Math.sqrt(Math.max(2, dist * dist - side * side));
      cameraGoalRef.current = {
        active: true,
        pos: new THREE.Vector3(side, elevation, frontZ),
        lookAt: new THREE.Vector3(
          0,
          state.subject === 'custom_glb' || state.subject === 'wireframe_placeholder' ? -0.32 : 0,
          0
        ),
      };
    }
  };

  useEffect(() => {
    syncSceneToHologram.current(hologram);
  }, [
    hologram.subject,
    hologram.title,
    hologram.globeTarget?.lat,
    hologram.globeTarget?.lon,
    hologram.globeTarget?.kind,
    hologram.globeArc?.origin.lat,
    hologram.globeArc?.origin.lon,
    hologram.globeArc?.destination.lat,
    hologram.globeArc?.destination.lon,
    hologram.assetMeta?.glbUrl,
    hologram.highlightPart,
    hologram.renderStyle,
    hologram.updatedAt,
  ]);

  // Imperative camera/voice signals
  const applyCameraActionRef = useRef<(sig: CameraActionSignal) => void>(() => {});
  useEffect(() => {
    if (!cameraSignal || cameraSignal.id === lastSignalIdRef.current) return;
    lastSignalIdRef.current = cameraSignal.id;
    applyCameraActionRef.current(cameraSignal);
  }, [cameraSignal]);

  // Initialize Three.js WebGL stage once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(HOLO_PALETTE.obsidian, 0.028);

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    camera.position.set(0, 0.08, 5.45);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.setClearColor(0x000000, 0);
    maxAnisoRef.current = renderer.capabilities.getMaxAnisotropy();
    container.appendChild(renderer.domElement);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmremGenerator.dispose();

    const hemi = new THREE.HemisphereLight(0xf2d9ab, 0x160f09, 0.72);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffe2b2, 2.25);
    keyLight.position.set(5, 8, 6);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xc98a3e, 1.45);
    rimLight.position.set(-5, 3.5, -5.5);
    scene.add(rimLight);

    const fillLight = new THREE.DirectionalLight(0x7c542c, 0.52);
    fillLight.position.set(-4.5, -1, 4.5);
    scene.add(fillLight);

    lightsRef.current = { hemi, key: keyLight, rim: rimLight, fill: fillLight, renderer };

    // Subtle drifting embers / fine gold dust across the deep charcoal void
    const particles = createHoloParticles(320);
    scene.add(particles.points);
    particlesRef.current = particles;

    // Glowing circular base platform with soft pulsing light rings
    const platform = createHoloPlatform(2.35);
    platform.group.position.y = -1.32;
    platform.group.visible = false;
    scene.add(platform.group);
    platformRef.current = platform;

    // Optional shadow floor shown only when toggled to solid PBR mode
    const studioFloor = new THREE.Mesh(
      new THREE.CircleGeometry(4.2, 64),
      new THREE.ShadowMaterial({ opacity: 0.45 })
    );
    studioFloor.rotation.x = -Math.PI / 2;
    studioFloor.position.y = -1.29;
    studioFloor.receiveShadow = true;
    studioFloor.visible = false;
    scene.add(studioFloor);
    studioFloorRef.current = studioFloor;

    const stageGroup = new THREE.Group();
    scene.add(stageGroup);
    stageGroupRef.current = stageGroup;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.enablePan = true;
    controls.minDistance = 1.6;
    controls.maxDistance = 14;
    controls.rotateSpeed = 0.75;
    controls.zoomSpeed = 0.88;

    const onControlStart = () => {
      cameraGoalRef.current.active = false;
      if (autoRotateRef.current) {
        autoRotateRef.current = false;
        onAutoRotateChangeRef.current?.(false);
      }
    };
    controls.addEventListener('start', onControlStart);

    let downX = 0;
    let downY = 0;
    let downTime = 0;
    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
      downTime = performance.now();
    };
    const onPointerUp = (e: PointerEvent) => {
      const dist = Math.hypot(e.clientX - downX, e.clientY - downY);
      const elapsedMs = performance.now() - downTime;
      if (hologramRef.current.subject === 'core' && dist < 8 && elapsedMs < 320) {
        onCoreClickRef.current?.();
      }
    };
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    applyCameraActionRef.current = (sig: CameraActionSignal) => {
      _offset.copy(camera.position).sub(controls.target);
      _spherical.setFromVector3(_offset);
      const stepRad = THREE.MathUtils.degToRad(sig.degrees ?? 55);

      switch (sig.action) {
        case 'rotate_left':
          autoRotateRef.current = false;
          onAutoRotateChangeRef.current?.(false);
          _spherical.theta += stepRad;
          break;
        case 'rotate_right':
          autoRotateRef.current = false;
          onAutoRotateChangeRef.current?.(false);
          _spherical.theta -= stepRad;
          break;
        case 'flip_other_side':
          autoRotateRef.current = false;
          onAutoRotateChangeRef.current?.(false);
          _spherical.theta += Math.PI;
          break;
        case 'zoom_in':
          _spherical.radius = Math.max(controls.minDistance, _spherical.radius * 0.72);
          break;
        case 'zoom_out':
          _spherical.radius = Math.min(controls.maxDistance, _spherical.radius * 1.38);
          break;
        case 'auto_rotate_toggle': {
          const next = !autoRotateRef.current;
          autoRotateRef.current = next;
          onAutoRotateChangeRef.current?.(next);
          return;
        }
        case 'reset_view': {
          const spec =
            HOLOGRAM_SUBJECT_SPECS[hologramRef.current.subject] ??
            HOLOGRAM_SUBJECT_SPECS.earth;
          const nextAuto = hologramRef.current.subject !== 'core';
          autoRotateRef.current = nextAuto;
          onAutoRotateChangeRef.current?.(nextAuto);
          cameraGoalRef.current = {
            active: true,
            pos: new THREE.Vector3(
              0,
              hologramRef.current.subject === 'solar_system' ? 3.8 : 0.9,
              hologramRef.current.subject === 'core' ? 5.45 : spec.defaultCameraDist
            ),
            lookAt: new THREE.Vector3(0, hologramRef.current.subject === 'custom_glb' ? -0.32 : 0, 0),
          };
          return;
        }
        default:
          return;
      }

      _targetCamPos.setFromSpherical(_spherical).add(controls.target);
      cameraGoalRef.current = {
        active: true,
        pos: _targetCamPos.clone(),
        lookAt: controls.target.clone(),
      };
    };

    if (gestureHandleRef) {
      gestureHandleRef.current = {
        zoomBy: (delta: number) => {
          cameraGoalRef.current.active = false;
          _offset.copy(camera.position).sub(controls.target);
          _spherical.setFromVector3(_offset);
          _spherical.radius = THREE.MathUtils.clamp(
            _spherical.radius - delta * 0.45,
            controls.minDistance,
            controls.maxDistance
          );
          camera.position.setFromSpherical(_spherical).add(controls.target);
        },
        rotateBy: (deltaRad: number) => {
          autoRotateRef.current = false;
          cameraGoalRef.current.active = false;
          _offset.copy(camera.position).sub(controls.target);
          _spherical.setFromVector3(_offset);
          _spherical.theta -= deltaRad;
          camera.position.setFromSpherical(_spherical).add(controls.target);
        },
        panBy: (dx: number, dy: number) => {
          gesturePanRef.current.x = THREE.MathUtils.clamp(gesturePanRef.current.x + dx, -2.4, 2.4);
          gesturePanRef.current.y = THREE.MathUtils.clamp(gesturePanRef.current.y + dy, -1.6, 1.6);
        },
        scaleBy: (delta: number) => {
          gestureScaleRef.current = THREE.MathUtils.clamp(
            gestureScaleRef.current + delta,
            0.55,
            1.85
          );
        },
      };
    }

    syncSceneToHologram.current(hologramRef.current);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const onResize = () => {
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    let disposed = false;
    let frameId = 0;
    const clock = new THREE.Clock();

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      if (gl.flush) gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync && gl.deleteSync) gl.deleteSync(sync);
          return;
        }
        const status =
          sync && gl.getSyncParameter
            ? gl.getSyncParameter(sync, gl.SYNC_STATUS)
            : gl.ALREADY_SIGNALED;
        if (status === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync && gl.deleteSync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (disposed) return;
      const delta = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.getElapsedTime();
      const level = audioLevelRef.current;

      // Slow, smooth, luxurious hologram fade-in and scale entrance
      fadeRef.current = THREE.MathUtils.damp(fadeRef.current, 1, 1.45, delta);
      transitionScaleRef.current = THREE.MathUtils.damp(
        transitionScaleRef.current,
        1,
        2.6,
        delta
      );
      stageGroup.scale.setScalar(transitionScaleRef.current * gestureScaleRef.current);
      stageGroup.position.x = THREE.MathUtils.damp(stageGroup.position.x, gesturePanRef.current.x, 8, delta);
      stageGroup.position.y = THREE.MathUtils.damp(stageGroup.position.y, gesturePanRef.current.y, 8, delta);

      // Smooth explode view factor
      const targetExplode = hologramRef.current.exploded ? 1 : 0;
      explodeRef.current = THREE.MathUtils.damp(explodeRef.current, targetExplode, 4.8, delta);

      // Auto-rotate
      if (autoRotateRef.current) {
        if (globeRef.current?.group.visible) {
          globeRef.current.group.rotation.y += delta * 0.14;
        } else if (activeModelRef.current) {
          activeModelRef.current.group.rotation.y += delta * 0.3;
        }
      } else if (
        hologramRef.current.subject === 'earth' &&
        globeRef.current?.group.visible
      ) {
        let r = globeRef.current.group.rotation.y % (Math.PI * 2);
        if (r > Math.PI) r -= Math.PI * 2;
        if (r < -Math.PI) r += Math.PI * 2;
        globeRef.current.group.rotation.y = THREE.MathUtils.damp(r, 0, 4.2, delta);
      }

      if (cameraGoalRef.current.active) {
        const goal = cameraGoalRef.current;
        camera.position.x = THREE.MathUtils.damp(camera.position.x, goal.pos.x, 4.5, delta);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, goal.pos.y, 4.5, delta);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, goal.pos.z, 4.5, delta);
        controls.target.x = THREE.MathUtils.damp(controls.target.x, goal.lookAt.x, 4.5, delta);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, goal.lookAt.y, 4.5, delta);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, goal.lookAt.z, 4.5, delta);
        if (camera.position.distanceTo(goal.pos) < 0.025) {
          goal.active = false;
        }
      }

      particles.update(elapsed, delta);
      if (platform.group.visible) {
        platform.update(elapsed, delta, fadeRef.current);
      }

      if (core3DRef.current?.group.visible) {
        core3DRef.current.update(elapsed, delta, level, visualStateRef.current);
      } else if (globeRef.current?.group.visible) {
        globeRef.current.controller.update(elapsed, delta, level);
      } else if (activeModelRef.current) {
        activeModelRef.current.update(elapsed, delta, level);
      }

      controls.update();
      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    tick();

    return () => {
      disposed = true;
      if (gestureHandleRef) {
        gestureHandleRef.current = null;
      }
      cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      controls.removeEventListener('start', onControlStart);
      controls.dispose();
      if (core3DRef.current) {
        core3DRef.current.dispose();
        core3DRef.current = null;
      }
      if (globeRef.current) {
        disposeObjectTree(globeRef.current.group);
        globeRef.current = null;
      }
      if (activeModelRef.current) {
        disposeObjectTree(activeModelRef.current.group);
        activeModelRef.current.dispose();
        activeModelRef.current = null;
      }
      activeGlbCtrlRef.current = null;
      particles.dispose();
      platform.dispose();
      studioFloor.geometry.dispose();
      (studioFloor.material as THREE.Material).dispose();
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div
      ref={mountRef}
      className={`absolute inset-0 w-full h-full touch-none ${
        hologram.subject === 'core' ? 'cursor-pointer' : 'cursor-grab active:cursor-grabbing'
      }`}
      aria-label={
        hologram.subject === 'core'
          ? 'Interactive 3D JARVIS neural core — click to speak or interrupt'
          : `Interactive 3D hologram of ${hologram.title}`
      }
    />
  );
}
