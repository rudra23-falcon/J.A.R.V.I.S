import * as THREE from 'three';
import type { JarvisVisualState } from '../../types';

export interface JarvisCore3DController {
  group: THREE.Group;
  update: (
    elapsed: number,
    delta: number,
    audioLevel: number,
    visualState: JarvisVisualState
  ) => void;
  dispose: () => void;
}

// Deterministic pseudo-random generator for stable neural lattice geometry
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createGlowSpriteTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const cx = size / 2;
    const g = ctx.createRadialGradient(cx, cx, 0, cx, cx, cx);
    g.addColorStop(0.0, 'rgba(255, 246, 224, 1.0)');
    g.addColorStop(0.18, 'rgba(235, 198, 128, 0.88)');
    g.addColorStop(0.45, 'rgba(192, 128, 54, 0.36)');
    g.addColorStop(0.75, 'rgba(92, 52, 18, 0.08)');
    g.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createParticleDotTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const cx = size / 2;
    const g = ctx.createRadialGradient(cx, cx, 0, cx, cx, cx);
    g.addColorStop(0.0, 'rgba(255, 242, 212, 1.0)');
    g.addColorStop(0.32, 'rgba(224, 168, 86, 0.78)');
    g.addColorStop(0.7, 'rgba(138, 84, 30, 0.16)');
    g.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Warm bronze / antique gold / champagne gold / soft amber palette (preserving exact 3D neural core geometry)
const BRONZE = {
  ivorySpark: new THREE.Color(0xfbf0d6),
  champagne: new THREE.Color(0xe6c88a),
  copperHighlight: new THREE.Color(0xd99643),
  metallicBronze: new THREE.Color(0xb87a38),
  antiqueBronze: new THREE.Color(0x7c4c1e),
  darkBronze: new THREE.Color(0x2d1a0b),
  faultCopper: new THREE.Color(0xc96254),
};

function createArcRing(
  radius: number,
  tube: number,
  arc: number,
  startAngle: number,
  material: THREE.Material,
  radialSegments = 8,
  tubularSegments = 48
): THREE.Mesh {
  const geo = new THREE.TorusGeometry(radius, tube, radialSegments, tubularSegments, arc);
  const mesh = new THREE.Mesh(geo, material);
  mesh.rotation.z = startAngle;
  return mesh;
}

/**
 * Genuine 3D Three.js WebGL recreation of the Marvel JARVIS neural matrix sphere
 * finished in metallic bronze, antique bronze, champagne bronze, and copper-bronze highlights.
 */
export function buildJarvisCore3D(): JarvisCore3DController {
  const rand = mulberry32(20150501);
  const root = new THREE.Group();
  root.name = 'jarvis-neural-core-3d';

  const glowTex = createGlowSpriteTexture();
  const dotTex = createParticleDotTexture();
  const textures: THREE.Texture[] = [glowTex, dotTex];
  const materials: THREE.Material[] = [];
  const geometries: THREE.BufferGeometry[] = [];

  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };

  // --- Shared Metallic Bronze PBR & Luminous Materials ---
  const matMetalBronze = trackMat(
    new THREE.MeshStandardMaterial({
      color: BRONZE.metallicBronze.clone(),
      emissive: BRONZE.darkBronze.clone(),
      emissiveIntensity: 0.45,
      metalness: 0.92,
      roughness: 0.24,
    })
  );

  const matChampagneMetal = trackMat(
    new THREE.MeshStandardMaterial({
      color: BRONZE.champagne.clone(),
      emissive: BRONZE.copperHighlight.clone(),
      emissiveIntensity: 0.72,
      metalness: 0.88,
      roughness: 0.16,
    })
  );

  const matLuminousArc = trackMat(
    new THREE.MeshStandardMaterial({
      color: BRONZE.ivorySpark.clone(),
      emissive: BRONZE.copperHighlight.clone(),
      emissiveIntensity: 1.55,
      metalness: 0.45,
      roughness: 0.18,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );

  const matWideBackBezel = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x4f3016,
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );

  const matWirePrimary = trackMat(
    new THREE.LineBasicMaterial({
      color: BRONZE.champagne.clone(),
      transparent: true,
      opacity: 0.68,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );

  const matWireCopper = trackMat(
    new THREE.LineBasicMaterial({
      color: BRONZE.copperHighlight.clone(),
      transparent: true,
      opacity: 0.52,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );

  const matWireDeep = trackMat(
    new THREE.LineBasicMaterial({
      color: BRONZE.antiqueBronze.clone(),
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );

  // =========================================================================
  // LAYER 1: Wide Translucent Swept Back Bezel (Echoing reference composition)
  // =========================================================================
  const backBezelGeo = trackGeo(new THREE.RingGeometry(1.92, 2.38, 96, 1, Math.PI * 0.56, Math.PI * 1.18));
  const backBezel = new THREE.Mesh(backBezelGeo, matWideBackBezel);
  backBezel.position.z = -0.52;
  root.add(backBezel);

  const backRimGeo = trackGeo(new THREE.RingGeometry(1.915, 1.93, 96, 1, Math.PI * 0.56, Math.PI * 1.18));
  const backRim = new THREE.Mesh(
    backRimGeo,
    trackMat(
      new THREE.MeshBasicMaterial({
        color: BRONZE.champagne.clone(),
        transparent: true,
        opacity: 0.24,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    )
  );
  backRim.position.z = -0.51;
  root.add(backRim);

  // =========================================================================
  // LAYER 2: Dense Incandescent Inner Neural Nucleus (Intertwining Energy Loops)
  // =========================================================================
  const nucleusGroup = new THREE.Group();
  root.add(nucleusGroup);

  const coreGlowMat = trackMat(
    new THREE.SpriteMaterial({
      map: glowTex,
      color: 0xe6bf7a,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const coreGlow = new THREE.Sprite(coreGlowMat);
  coreGlow.scale.set(1.55, 1.55, 1);
  nucleusGroup.add(coreGlow);

  const innerHeartMat = trackMat(
    new THREE.SpriteMaterial({
      map: glowTex,
      color: 0xfff3d4,
      transparent: true,
      opacity: 0.86,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const innerHeart = new THREE.Sprite(innerHeartMat);
  innerHeart.scale.set(0.72, 0.72, 1);
  nucleusGroup.add(innerHeart);

  // Braided knotted plasma energy rings at the center
  const knotLoopDefs = [
    { r: 0.28, t: 0.016, rx: 0.4, ry: 0.2, rz: 0 },
    { r: 0.34, t: 0.014, rx: -0.7, ry: 0.55, rz: 0.3 },
    { r: 0.42, t: 0.012, rx: 1.05, ry: -0.45, rz: 0.8 },
    { r: 0.24, t: 0.013, rx: 0.15, ry: 1.2, rz: -0.4 },
    { r: 0.52, t: 0.009, rx: -0.35, ry: -0.8, rz: 1.1 },
  ];
  const knotMeshes: THREE.Mesh[] = [];
  for (const def of knotLoopDefs) {
    const g = trackGeo(new THREE.TorusGeometry(def.r, def.t, 10, 64));
    const m = new THREE.Mesh(g, matLuminousArc);
    m.rotation.set(def.rx, def.ry, def.rz);
    nucleusGroup.add(m);
    knotMeshes.push(m);
  }

  // Tiny faceted metallic inner core node
  const innerOrbGeo = trackGeo(new THREE.IcosahedronGeometry(0.16, 2));
  const innerOrb = new THREE.Mesh(innerOrbGeo, matChampagneMetal);
  nucleusGroup.add(innerOrb);

  // =========================================================================
  // LAYER 3: Iconic Inner Crescent Lens Arc & Swept Metallic Bronze Rings
  // =========================================================================
  const crescentGroup = new THREE.Group();
  root.add(crescentGroup);

  const leftCrescent = createArcRing(
    0.88,
    0.036,
    Math.PI * 1.12,
    Math.PI * 0.46,
    matLuminousArc,
    12,
    64
  );
  trackGeo(leftCrescent.geometry);
  leftCrescent.rotation.y = 0.28;
  crescentGroup.add(leftCrescent);

  const leftCrescentMetal = createArcRing(
    0.92,
    0.016,
    Math.PI * 1.05,
    Math.PI * 0.5,
    matChampagneMetal,
    10,
    64
  );
  trackGeo(leftCrescentMetal.geometry);
  leftCrescentMetal.rotation.y = 0.22;
  crescentGroup.add(leftCrescentMetal);

  const innerCounterArc = createArcRing(
    0.68,
    0.02,
    Math.PI * 0.92,
    Math.PI * -0.18,
    matLuminousArc,
    10,
    56
  );
  trackGeo(innerCounterArc.geometry);
  innerCounterArc.rotation.x = 0.52;
  crescentGroup.add(innerCounterArc);

  // =========================================================================
  // LAYER 4: Concentric 3D Gimbaled Technical Rings & Calibration Ticks
  // =========================================================================
  const gimbalA = new THREE.Group();
  const gimbalB = new THREE.Group();
  const gimbalC = new THREE.Group();
  root.add(gimbalA, gimbalB, gimbalC);

  const ringSpecs = [
    { group: gimbalA, r: 1.18, tube: 0.012, segs: [1.3, 0.7, 1.1, 0.6], mat: matMetalBronze, tiltX: 0.32, tiltY: 0.24 },
    { group: gimbalB, r: 1.46, tube: 0.014, segs: [1.1, 0.9, 0.85, 0.55], mat: matChampagneMetal, tiltX: -0.58, tiltY: 0.42 },
    { group: gimbalC, r: 1.72, tube: 0.016, segs: [1.05, 0.5, 1.2, 0.42, 0.65], mat: matMetalBronze, tiltX: 0.22, tiltY: -0.62 },
  ];

  for (const spec of ringSpecs) {
    const holder = new THREE.Group();
    holder.rotation.set(spec.tiltX, spec.tiltY, 0);
    let cursor = 0;
    for (const arcLen of spec.segs) {
      const m = createArcRing(spec.r, spec.tube, arcLen, cursor, spec.mat, 8, 42);
      trackGeo(m.geometry);
      holder.add(m);
      cursor += arcLen + 0.28 + rand() * 0.24;
    }

    // Fine radial calibration ticks along each gimbal ring
    const tickPts: number[] = [];
    const tickCount = 64;
    for (let i = 0; i < tickCount; i++) {
      if (rand() < 0.24) continue; // organic broken clusters
      const a = (i / tickCount) * Math.PI * 2;
      const major = i % 4 === 0;
      const r0 = spec.r + (major ? 0.03 : 0.04);
      const r1 = spec.r + (major ? 0.14 + rand() * 0.08 : 0.085);
      tickPts.push(
        Math.cos(a) * r0, Math.sin(a) * r0, 0,
        Math.cos(a) * r1, Math.sin(a) * r1, 0
      );
    }
    const tickGeo = trackGeo(new THREE.BufferGeometry());
    tickGeo.setAttribute('position', new THREE.Float32BufferAttribute(tickPts, 3));
    holder.add(new THREE.LineSegments(tickGeo, spec.group === gimbalB ? matWirePrimary : matWireCopper));

    spec.group.add(holder);
  }

  // =========================================================================
  // LAYER 5: Spherical Neural Lattice & Radial Synaptic Spokes
  // =========================================================================
  const latticeGroup = new THREE.Group();
  root.add(latticeGroup);

  const spokePts: number[] = [];
  const outerSpokePts: number[] = [];
  const shellNodes: THREE.Vector3[] = [];
  const nodeCount = 190;

  for (let i = 0; i < nodeCount; i++) {
    // Fibonacci-like spherical distribution with subtle organic jitter
    const phi = Math.acos(1 - (2 * (i + 0.5)) / nodeCount) + (rand() - 0.5) * 0.12;
    const theta = Math.PI * (1 + Math.sqrt(5)) * i + (rand() - 0.5) * 0.2;

    const dir = new THREE.Vector3(
      Math.sin(phi) * Math.cos(theta),
      Math.cos(phi),
      Math.sin(phi) * Math.sin(theta)
    );

    const rOuter = 1.56 + rand() * 0.32;
    const outerPoint = dir.clone().multiplyScalar(rOuter);
    shellNodes.push(outerPoint);

    // Radiate delicate synaptic filaments outward from inner shell clusters
    if (rand() < 0.72) {
      const rStart = 0.78 + rand() * 0.72;
      const rEnd = rStart + 0.18 + rand() * 0.34;
      spokePts.push(
        dir.x * rStart, dir.y * rStart, dir.z * rStart,
        dir.x * rEnd, dir.y * rEnd, dir.z * rEnd
      );
    }

    // Outer technical crown spokes protruding beyond the glowing sphere rim
    if (rand() < 0.42) {
      const r0 = 1.62 + rand() * 0.1;
      const r1 = 1.88 + rand() * 0.28;
      outerSpokePts.push(
        dir.x * r0, dir.y * r0, dir.z * r0,
        dir.x * r1, dir.y * r1, dir.z * r1
      );
    }
  }

  const spokeGeo = trackGeo(new THREE.BufferGeometry());
  spokeGeo.setAttribute('position', new THREE.Float32BufferAttribute(spokePts, 3));
  latticeGroup.add(new THREE.LineSegments(spokeGeo, matWireCopper));

  const outerSpokeGeo = trackGeo(new THREE.BufferGeometry());
  outerSpokeGeo.setAttribute('position', new THREE.Float32BufferAttribute(outerSpokePts, 3));
  latticeGroup.add(new THREE.LineSegments(outerSpokeGeo, matWirePrimary));

  // Connect nearby spherical nodes with curved neural web edges
  const webPts: number[] = [];
  for (let i = 0; i < shellNodes.length; i++) {
    const a = shellNodes[i];
    let links = 0;
    for (let j = i + 1; j < shellNodes.length && links < 3; j++) {
      const b = shellNodes[j];
      const d = a.distanceTo(b);
      if (d < 0.62) {
        webPts.push(a.x, a.y, a.z, b.x, b.y, b.z);
        links++;
      }
    }
  }
  const webGeo = trackGeo(new THREE.BufferGeometry());
  webGeo.setAttribute('position', new THREE.Float32BufferAttribute(webPts, 3));
  latticeGroup.add(new THREE.LineSegments(webGeo, matWireDeep));

  // Fine geodesic translucent sphere cage
  const geoSphere = trackGeo(new THREE.IcosahedronGeometry(1.52, 2));
  const geoEdges = trackGeo(new THREE.EdgesGeometry(geoSphere, 2));
  latticeGroup.add(new THREE.LineSegments(geoEdges, matWireDeep));

  // =========================================================================
  // LAYER 6: Dense Luminous Energy Particle Cloud (Outer Halo & Interior Dust)
  // =========================================================================
  const particleCount = 1900;
  const positions = new Float32Array(particleCount * 3);
  const colors = new Float32Array(particleCount * 3);

  for (let i = 0; i < particleCount; i++) {
    const u = rand();
    const v = rand();
    const theta = u * 2.0 * Math.PI;
    const phi = Math.acos(2.0 * v - 1.0);

    // Concentrate 65% of particles near the dramatic outer sphere shell (matching reference silhouette!)
    let r: number;
    const roll = rand();
    if (roll < 0.62) {
      r = 1.56 + (rand() - 0.35) * 0.36;
    } else if (roll < 0.88) {
      r = 0.72 + rand() * 0.82;
    } else {
      r = 0.16 + rand() * 0.56;
    }

    const x = r * Math.sin(phi) * Math.cos(theta);
    const y = r * Math.cos(phi);
    const z = r * Math.sin(phi) * Math.sin(theta);

    positions[i * 3] = x;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = z;

    const shade = rand();
    const col =
      shade < 0.18
        ? BRONZE.ivorySpark
        : shade < 0.55
          ? BRONZE.champagne
          : shade < 0.85
            ? BRONZE.copperHighlight
            : BRONZE.metallicBronze;

    const brightness = roll < 0.62 ? 0.88 + rand() * 0.35 : 0.65 + rand() * 0.35;
    colors[i * 3] = col.r * brightness;
    colors[i * 3 + 1] = col.g * brightness;
    colors[i * 3 + 2] = col.b * brightness;
  }

  const particleGeo = trackGeo(new THREE.BufferGeometry());
  particleGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  particleGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const particleMat = trackMat(
    new THREE.PointsMaterial({
      size: 0.088,
      map: dotTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    })
  );
  const particles = new THREE.Points(particleGeo, particleMat);
  root.add(particles);

  // =========================================================================
  // LAYER 7: Vertical Scanning Energy Ring Wave
  // =========================================================================
  const scanRingGeo = trackGeo(new THREE.TorusGeometry(1.62, 0.009, 6, 96));
  const scanRingMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: BRONZE.champagne.clone(),
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const scanRing = new THREE.Mesh(scanRingGeo, scanRingMat);
  scanRing.rotation.x = Math.PI / 2;
  root.add(scanRing);

  // Reusable color lerp target (zero GC in render loop)
  const _targetEmissive = new THREE.Color();

  return {
    group: root,
    update: (elapsed, delta, audioLevel, visualState) => {
      const level = Math.max(0, Math.min(1, audioLevel));

      // State-coordinated speed & intensity multipliers
      const speedMult =
        visualState === 'thinking'
          ? 2.25
          : visualState === 'speaking'
            ? 1.55 + level * 1.15
            : visualState === 'interrupted'
              ? 3.1
              : visualState === 'reconnecting'
                ? 1.35
                : visualState === 'listening'
                  ? 1.25 + level * 0.45
                  : visualState === 'unavailable'
                    ? 0.25
                    : 0.72;

      // Multi-axis organic counter-rotation
      nucleusGroup.rotation.y += delta * 0.42 * speedMult;
      nucleusGroup.rotation.x += delta * 0.16 * speedMult;
      for (let i = 0; i < knotMeshes.length; i++) {
        knotMeshes[i].rotation.z += delta * (0.28 + i * 0.09) * speedMult * (i % 2 === 0 ? 1 : -1);
      }

      crescentGroup.rotation.z -= delta * 0.18 * speedMult;
      crescentGroup.rotation.y = Math.sin(elapsed * 0.35) * 0.22;

      gimbalA.rotation.y += delta * 0.22 * speedMult;
      gimbalA.rotation.x += delta * 0.09 * speedMult;

      gimbalB.rotation.y -= delta * 0.18 * speedMult;
      gimbalB.rotation.z += delta * 0.11 * speedMult;

      gimbalC.rotation.x -= delta * 0.07 * speedMult;
      gimbalC.rotation.y += delta * 0.14 * speedMult;

      latticeGroup.rotation.y += delta * 0.08 * speedMult;
      latticeGroup.rotation.z = Math.sin(elapsed * 0.22) * 0.1;

      particles.rotation.y -= delta * 0.065 * speedMult;
      particles.rotation.x += delta * 0.022 * speedMult;

      // Subtle living pulse synced to audio energy
      const breath = Math.sin(elapsed * 2.1) * 0.03;
      const coreScale =
        visualState === 'speaking'
          ? 1.0 + level * 0.24 + breath
          : visualState === 'listening'
            ? 1.0 + level * 0.18 + breath * 1.2
            : visualState === 'interrupted'
              ? 0.92 + Math.abs(Math.sin(elapsed * 18)) * 0.14
              : 1.0 + breath;
      nucleusGroup.scale.setScalar(coreScale);

      const overallScale =
        visualState === 'speaking'
          ? 1.0 + level * 0.055
          : visualState === 'listening'
            ? 1.0 + level * 0.038
            : 1.0 + Math.sin(elapsed * 1.25) * 0.012;
      root.scale.setScalar(overallScale);

      // Coordinated bronze/copper/ivory emission palette per state
      if (visualState === 'unavailable') {
        _targetEmissive.copy(BRONZE.faultCopper);
        matLuminousArc.emissiveIntensity = 0.72;
        coreGlowMat.opacity = 0.52;
        particleMat.opacity = 0.45;
      } else if (visualState === 'reconnecting') {
        const beacon = Math.sin(elapsed * 4.5) * 0.5 + 0.5;
        _targetEmissive.copy(BRONZE.copperHighlight).lerp(BRONZE.champagne, beacon * 0.45);
        matLuminousArc.emissiveIntensity = 1.1 + beacon * 0.75;
        coreGlowMat.opacity = 0.7 + beacon * 0.26;
        particleMat.opacity = 0.72 + beacon * 0.18;
      } else if (visualState === 'interrupted') {
        _targetEmissive.copy(BRONZE.copperHighlight).lerp(BRONZE.ivorySpark, 0.35);
        matLuminousArc.emissiveIntensity = 2.05;
        coreGlowMat.opacity = 1.0;
        particleMat.opacity = 0.96;
      } else if (visualState === 'listening') {
        _targetEmissive.copy(BRONZE.champagne).lerp(BRONZE.copperHighlight, 0.35);
        matLuminousArc.emissiveIntensity = 1.55 + level * 0.75;
        coreGlowMat.opacity = 0.9 + level * 0.1;
        particleMat.opacity = 0.88 + level * 0.12;
      } else if (visualState === 'speaking') {
        _targetEmissive.copy(BRONZE.copperHighlight).lerp(BRONZE.ivorySpark, 0.28 + level * 0.28);
        matLuminousArc.emissiveIntensity = 1.6 + level * 1.1;
        coreGlowMat.opacity = 0.92 + level * 0.08;
        particleMat.opacity = 0.92;
      } else if (visualState === 'thinking') {
        const pulse = Math.sin(elapsed * 5.2) * 0.5 + 0.5;
        _targetEmissive.copy(BRONZE.metallicBronze).lerp(BRONZE.champagne, pulse * 0.5);
        matLuminousArc.emissiveIntensity = 1.35 + pulse * 0.65;
        coreGlowMat.opacity = 0.82 + pulse * 0.16;
        particleMat.opacity = 0.86;
      } else {
        // Serene standby
        _targetEmissive.copy(BRONZE.copperHighlight);
        matLuminousArc.emissiveIntensity = 1.35 + Math.sin(elapsed * 1.6) * 0.18;
        coreGlowMat.opacity = 0.88 + Math.sin(elapsed * 1.6) * 0.08;
        particleMat.opacity = 0.84;
      }
      matLuminousArc.emissive.lerp(_targetEmissive, Math.min(1, delta * 6));

      // Orbital scanning ring sweep during listening / thinking / reconnecting
      const scanActive =
        visualState === 'thinking' ||
        visualState === 'listening' ||
        visualState === 'reconnecting';
      if (scanActive) {
        const cycle = (elapsed * (visualState === 'thinking' ? 0.65 : 0.35)) % 1;
        const y = -1.55 + cycle * 3.1;
        const rFactor = Math.sqrt(Math.max(0.08, 1 - Math.pow(y / 1.72, 2)));
        scanRing.position.y = y;
        scanRing.scale.setScalar(rFactor);
        scanRingMat.opacity = Math.sin(cycle * Math.PI) * 0.42;
      } else {
        scanRingMat.opacity = THREE.MathUtils.damp(scanRingMat.opacity, 0, 5, delta);
      }

      // Subtle slow bezel drift
      backBezel.rotation.z = Math.sin(elapsed * 0.12) * 0.06;
      backRim.rotation.z = backBezel.rotation.z;
    },
    dispose: () => {
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      for (const t of textures) t.dispose();
    },
  };
}
