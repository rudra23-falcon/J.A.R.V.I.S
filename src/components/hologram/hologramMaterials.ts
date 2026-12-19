import * as THREE from 'three';

export const HOLO_PALETTE = {
  obsidian: 0x070605,
  darkBronze: 0x2b1a0c,
  antiqueBronze: 0x8f5b28,
  metallicGold: 0xc99446,
  champagneGold: 0xe8c98a,
  warmAmber: 0xd98a36,
  highlight: 0xf7e6be,
  deepAmber: 0x9c5c1e,
} as const;

export interface HologramMaterialSet {
  shell: THREE.MeshPhysicalMaterial;
  solidBronze: THREE.MeshStandardMaterial;
  solidGold: THREE.MeshStandardMaterial;
  accentAmber: THREE.MeshStandardMaterial;
  wire: THREE.LineBasicMaterial;
  wireBright: THREE.LineBasicMaterial;
  glass: THREE.MeshPhysicalMaterial;
  dispose: () => void;
}

export function createHologramMaterialSet(): HologramMaterialSet {
  const shell = new THREE.MeshPhysicalMaterial({
    color: HOLO_PALETTE.antiqueBronze,
    emissive: HOLO_PALETTE.metallicGold,
    emissiveIntensity: 0.34,
    metalness: 0.65,
    roughness: 0.25,
    transparent: true,
    opacity: 0.34,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  const solidBronze = new THREE.MeshStandardMaterial({
    color: HOLO_PALETTE.antiqueBronze,
    emissive: HOLO_PALETTE.darkBronze,
    emissiveIntensity: 0.55,
    metalness: 0.85,
    roughness: 0.28,
  });

  const solidGold = new THREE.MeshStandardMaterial({
    color: HOLO_PALETTE.metallicGold,
    emissive: HOLO_PALETTE.metallicGold,
    emissiveIntensity: 0.32,
    metalness: 0.9,
    roughness: 0.18,
  });

  const accentAmber = new THREE.MeshStandardMaterial({
    color: HOLO_PALETTE.champagneGold,
    emissive: HOLO_PALETTE.warmAmber,
    emissiveIntensity: 0.95,
    metalness: 0.5,
    roughness: 0.18,
  });

  const wire = new THREE.LineBasicMaterial({
    color: HOLO_PALETTE.metallicGold,
    transparent: true,
    opacity: 0.56,
  });

  const wireBright = new THREE.LineBasicMaterial({
    color: HOLO_PALETTE.champagneGold,
    transparent: true,
    opacity: 0.84,
  });

  const glass = new THREE.MeshPhysicalMaterial({
    color: HOLO_PALETTE.champagneGold,
    emissive: HOLO_PALETTE.metallicGold,
    emissiveIntensity: 0.16,
    metalness: 0.2,
    roughness: 0.1,
    transparent: true,
    opacity: 0.2,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  return {
    shell,
    solidBronze,
    solidGold,
    accentAmber,
    wire,
    wireBright,
    glass,
    dispose: () => {
      shell.dispose();
      solidBronze.dispose();
      solidGold.dispose();
      accentAmber.dispose();
      wire.dispose();
      wireBright.dispose();
      glass.dispose();
    },
  };
}

/** Adds glowing holographic edge wireframe lines directly onto a mesh */
export function addEdgeOverlay(
  mesh: THREE.Mesh,
  material: THREE.LineBasicMaterial,
  thresholdAngle = 18
): THREE.LineSegments {
  const edges = new THREE.EdgesGeometry(mesh.geometry, thresholdAngle);
  const line = new THREE.LineSegments(edges, material);
  line.userData.isEdgeOverlay = true;
  mesh.add(line);
  return line;
}

/** Marks a mesh or group as a voice-highlightable component */
export function tagPart(obj: THREE.Object3D, partKey: string, partLabel: string) {
  obj.userData.partKey = partKey;
  obj.userData.partLabel = partLabel;
  obj.traverse((child) => {
    if (!child.userData.partKey) {
      child.userData.partKey = partKey;
      child.userData.partLabel = partLabel;
    }
  });
}

/** Creates a warm bronze & antique gold HUD radial emitter disc beneath 3D holograms & real PBR models */
export function createHoloStageDisc(radius = 2.6): THREE.Group {
  const group = new THREE.Group();

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const cx = 256;
    const cy = 256;
    const grad = ctx.createRadialGradient(cx, cy, 8, cx, cy, 248);
    grad.addColorStop(0, 'rgba(232, 201, 138, 0.24)');
    grad.addColorStop(0.35, 'rgba(196, 136, 62, 0.14)');
    grad.addColorStop(0.75, 'rgba(120, 74, 30, 0.05)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);

    ctx.strokeStyle = 'rgba(214, 168, 92, 0.34)';
    ctx.lineWidth = 1.5;
    for (const r of [72, 132, 192, 236]) {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Segmented arc calibration ticks
    ctx.strokeStyle = 'rgba(232, 190, 114, 0.46)';
    ctx.lineWidth = 2.0;
    for (const [a0, a1] of [
      [0.2, 1.05],
      [1.8, 2.7],
      [3.35, 4.2],
      [4.95, 5.8],
    ]) {
      ctx.beginPath();
      ctx.arc(cx, cy, 214, a0, a1);
      ctx.stroke();
    }

    ctx.strokeStyle = 'rgba(184, 128, 56, 0.16)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * 40, cy + Math.sin(a) * 40);
      ctx.lineTo(cx + Math.cos(a) * 240, cy + Math.sin(a) * 240);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const plane = new THREE.Mesh(new THREE.PlaneGeometry(radius * 2, radius * 2), mat);
  plane.rotation.x = -Math.PI / 2;
  group.add(plane);

  return group;
}

/** Applies highlight emphasis to matching `partKey` meshes and gently dims siblings */
export function applyPartHighlight(root: THREE.Object3D, partKey: string | null) {
  const normalized = partKey ? partKey.trim().toLowerCase() : null;

  root.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh || !mesh.material) return;
    if (mesh.userData.ignoreHighlight) return;

    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const nodeKey = String(node.userData.partKey || '').toLowerCase();
    const isMatch = Boolean(
      normalized &&
        nodeKey &&
        (nodeKey === normalized ||
          nodeKey.includes(normalized) ||
          normalized.includes(nodeKey))
    );

    for (const m of mats) {
      const std = m as THREE.MeshStandardMaterial;
      if (std.emissiveIntensity !== undefined) {
        if (std.userData.baseEmissive === undefined) {
          std.userData.baseEmissive = std.emissiveIntensity;
        }
        if (std.userData.baseOpacity === undefined) {
          std.userData.baseOpacity = std.opacity;
        }
        if (!normalized) {
          std.emissiveIntensity = std.userData.baseEmissive as number;
          std.opacity = std.userData.baseOpacity as number;
        } else if (isMatch) {
          std.emissiveIntensity = Math.max(1.35, (std.userData.baseEmissive as number) * 2.8);
          if (std.transparent) {
            std.opacity = Math.min(0.95, Math.max(0.75, std.userData.baseOpacity as number));
          }
        } else {
          std.emissiveIntensity = (std.userData.baseEmissive as number) * 0.45;
          if (std.transparent) {
            std.opacity = Math.max(0.14, (std.userData.baseOpacity as number) * 0.45);
          }
        }
      }
    }
  });
}

/** Recursively disposes geometries, materials, and textures under an Object3D */
export function disposeObjectTree(root: THREE.Object3D) {
  const seenMaterials = new Set<THREE.Material>();
  const seenGeometries = new Set<THREE.BufferGeometry>();
  const seenTextures = new Set<THREE.Texture>();

  root.traverse((obj) => {
    const renderable = obj as THREE.Mesh;
    if (renderable.geometry && !seenGeometries.has(renderable.geometry)) {
      seenGeometries.add(renderable.geometry);
      renderable.geometry.dispose();
    }
    const mat = renderable.material;
    if (mat) {
      const list = Array.isArray(mat) ? mat : [mat];
      for (const m of list) {
        if (seenMaterials.has(m)) continue;
        seenMaterials.add(m);
        const anyMat = m as unknown as Record<string, unknown>;
        for (const key of ['map', 'emissiveMap', 'alphaMap', 'normalMap', 'roughnessMap']) {
          const val = anyMat[key];
          if (val instanceof THREE.Texture && !seenTextures.has(val)) {
            seenTextures.add(val);
            val.dispose();
          }
        }
        m.dispose();
      }
    }
  });
}
