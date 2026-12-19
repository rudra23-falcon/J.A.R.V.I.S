import * as THREE from 'three';

/**
 * Custom GLSL cyan hologram ShaderMaterial:
 * - Slightly transparent cyan body preserving real geometry proportions & normals
 * - Crisp Fresnel edge glow
 * - Upward-moving scan lines + travelling bright sweep band
 * - Faint authentic hologram flicker
 * - Smooth fade-in via uOpacity (0 -> 1)
 */
export function createCyanHologramMaterial(options?: {
  opacity?: number;
  baseColor?: number;
  rimColor?: number;
  doubleSide?: boolean;
}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: options?.opacity ?? 0 },
      uBaseColor: { value: new THREE.Color(options?.baseColor ?? 0x0ea5e9) },
      uRimColor: { value: new THREE.Color(options?.rimColor ?? 0x7ef9ff) },
      uHighlight: { value: 0 },
      uDimmed: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormalWorld;
      varying vec3 vWorldPos;
      varying vec3 vViewDir;

      void main() {
        vec4 worldPosition = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPosition.xyz;
        vNormalWorld = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - worldPosition.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uOpacity;
      uniform vec3 uBaseColor;
      uniform vec3 uRimColor;
      uniform float uHighlight;
      uniform float uDimmed;

      varying vec3 vNormalWorld;
      varying vec3 vWorldPos;
      varying vec3 vViewDir;

      void main() {
        vec3 N = normalize(vNormalWorld);
        vec3 V = normalize(vViewDir);
        float ndotv = abs(dot(N, V));

        // Crisp Fresnel edge glow
        float fresnel = pow(1.0 - clamp(ndotv, 0.0, 1.0), 2.15);

        // Subtle directional shading so real contours/creases read sharply
        float keyShade = 0.55 + 0.45 * max(dot(N, normalize(vec3(0.45, 0.85, 0.55))), 0.0);

        // Upward-moving scan lines
        float fineScan = 0.78 + 0.22 * sin(vWorldPos.y * 54.0 - uTime * 3.8);
        float coarseScan = smoothstep(0.65, 1.0, sin(vWorldPos.y * 6.5 - uTime * 1.45));
        float sweepBand = pow(max(0.0, sin(vWorldPos.y * 1.8 - uTime * 1.15)), 16.0);

        // Faint dual-frequency holographic flicker
        float flicker = 0.94
          + 0.035 * sin(uTime * 19.0 + vWorldPos.y * 2.0)
          + 0.025 * sin(uTime * 47.0);

        vec3 tint = mix(uBaseColor * keyShade, uRimColor, fresnel * 0.85 + coarseScan * 0.28 + sweepBand * 0.6);
        tint += vec3(0.35, 0.95, 1.0) * (sweepBand * 0.35 + uHighlight * 0.42);
        tint *= mix(1.0, 0.38, uDimmed);

        float alpha = (0.16 + fresnel * 0.72 + coarseScan * 0.14 + sweepBand * 0.22) * fineScan * flicker;
        alpha = clamp(alpha + uHighlight * 0.28, 0.05, 0.94);
        alpha *= mix(1.0, 0.45, uDimmed) * clamp(uOpacity, 0.0, 1.0);

        gl_FragColor = vec4(tint * flicker, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: options?.doubleSide === false ? THREE.FrontSide : THREE.DoubleSide,
  });
}

/**
 * Glowing circular holographic base platform with concentric soft light rings & rotating tick arcs.
 */
export function createHoloPlatform(radius = 2.35): {
  group: THREE.Group;
  update: (elapsed: number, delta: number, fade: number) => void;
  dispose: () => void;
} {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  // Radial glow base texture
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(256, 256, 12, 256, 256, 252);
    grad.addColorStop(0, 'rgba(0, 232, 255, 0.48)');
    grad.addColorStop(0.28, 'rgba(14, 165, 233, 0.22)');
    grad.addColorStop(0.62, 'rgba(0, 140, 220, 0.08)');
    grad.addColorStop(0.86, 'rgba(0, 217, 255, 0.2)');
    grad.addColorStop(1, 'rgba(0, 217, 255, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);

    ctx.strokeStyle = 'rgba(126, 249, 255, 0.45)';
    ctx.lineWidth = 2;
    [90, 148, 204, 228].forEach((r) => {
      ctx.beginPath();
      ctx.arc(256, 256, r, 0, Math.PI * 2);
      ctx.stroke();
    });

    // Calibration tick marks around the perimeter
    ctx.strokeStyle = 'rgba(126, 249, 255, 0.55)';
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      const inner = i % 4 === 0 ? 210 : 220;
      const outer = 236;
      ctx.beginPath();
      ctx.moveTo(256 + Math.cos(a) * inner, 256 + Math.sin(a) * inner);
      ctx.lineTo(256 + Math.cos(a) * outer, 256 + Math.sin(a) * outer);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  disposables.push(tex);

  const discGeo = new THREE.CircleGeometry(radius, 72);
  const discMat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const disc = new THREE.Mesh(discGeo, discMat);
  disc.rotation.x = -Math.PI / 2;
  group.add(disc);
  disposables.push(discGeo, discMat);

  // Soft pulsing concentric torus rings
  const ringConfigs = [
    { r: radius * 0.52, t: 0.012, speed: 1.4, phase: 0 },
    { r: radius * 0.78, t: 0.014, speed: 1.1, phase: 1.7 },
    { r: radius * 0.98, t: 0.018, speed: 0.85, phase: 3.1 },
  ];
  const rings = ringConfigs.map((cfg) => {
    const geo = new THREE.TorusGeometry(cfg.r, cfg.t, 10, 96);
    const mat = new THREE.MeshBasicMaterial({
      color: 0x38e8ff,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = Math.PI / 2;
    mesh.position.y = 0.01;
    group.add(mesh);
    disposables.push(geo, mat);
    return { mesh, mat, cfg };
  });

  // Outer rotating telemetry arc pair
  const arcGeo = new THREE.TorusGeometry(radius * 1.07, 0.016, 8, 64, Math.PI * 0.52);
  const arcMat = new THREE.MeshBasicMaterial({
    color: 0x7ef9ff,
    transparent: true,
    opacity: 0.58,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const arcA = new THREE.Mesh(arcGeo, arcMat);
  arcA.rotation.x = Math.PI / 2;
  arcA.position.y = 0.025;
  const arcB = new THREE.Mesh(arcGeo, arcMat);
  arcB.rotation.x = Math.PI / 2;
  arcB.rotation.z = Math.PI;
  arcB.position.y = 0.025;
  group.add(arcA, arcB);
  disposables.push(arcGeo, arcMat);

  // Subtle upward projection light cone
  const coneGeo = new THREE.CylinderGeometry(radius * 0.95, radius * 0.48, 2.2, 48, 1, true);
  const coneMat = new THREE.MeshBasicMaterial({
    color: 0x0ea5e9,
    transparent: true,
    opacity: 0.045,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const cone = new THREE.Mesh(coneGeo, coneMat);
  cone.position.y = 1.1;
  group.add(cone);
  disposables.push(coneGeo, coneMat);

  return {
    group,
    update: (elapsed: number, delta: number, fade: number) => {
      discMat.opacity = 0.85 * fade;
      arcA.rotation.z += delta * 0.28;
      arcB.rotation.z += delta * 0.28;
      arcMat.opacity = (0.42 + 0.16 * Math.sin(elapsed * 2.1)) * fade;
      coneMat.opacity = (0.032 + 0.015 * Math.sin(elapsed * 1.6)) * fade;
      for (const r of rings) {
        const pulse = 0.5 + 0.5 * Math.sin(elapsed * r.cfg.speed + r.cfg.phase);
        r.mat.opacity = (0.28 + pulse * 0.42) * fade;
        r.mesh.position.y = 0.01 + pulse * 0.045;
      }
    },
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}

/**
 * Subtle drifting cyan ambient particle field framing the dark JARVIS void.
 */
export function createHoloParticles(count = 420): {
  points: THREE.Points;
  update: (elapsed: number, delta: number) => void;
  dispose: () => void;
} {
  const positions = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const r = 4.2 + Math.random() * 11;
    const theta = Math.random() * Math.PI * 2;
    const y = (Math.random() - 0.5) * 9.5;
    positions[i * 3] = Math.cos(theta) * r;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = Math.sin(theta) * r;
    sizes[i] = 0.025 + Math.random() * 0.05;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

  const dotCanvas = document.createElement('canvas');
  dotCanvas.width = 64;
  dotCanvas.height = 64;
  const ctx = dotCanvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
    grad.addColorStop(0, 'rgba(180, 248, 255, 1)');
    grad.addColorStop(0.45, 'rgba(0, 210, 255, 0.55)');
    grad.addColorStop(1, 'rgba(0, 210, 255, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
  }
  const tex = new THREE.CanvasTexture(dotCanvas);
  const mat = new THREE.PointsMaterial({
    color: 0x67e8f9,
    map: tex,
    size: 0.095,
    transparent: true,
    opacity: 0.5,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    sizeAttenuation: true,
  });

  const points = new THREE.Points(geo, mat);
  return {
    points,
    update: (elapsed: number, delta: number) => {
      points.rotation.y += delta * 0.018;
      mat.opacity = 0.42 + 0.12 * Math.sin(elapsed * 0.7);
    },
    dispose: () => {
      geo.dispose();
      mat.dispose();
      tex.dispose();
    },
  };
}

/**
 * Honest, clearly labelled cyan wireframe placeholder shown ONLY when no free
 * downloadable CC GLB was found (never disguised as a real-world object).
 */
export function createWireframePlaceholder(label: string): {
  group: THREE.Group;
  update: (elapsed: number, delta: number) => void;
  dispose: () => void;
} {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  const boxGeo = new THREE.BoxGeometry(1.9, 1.35, 1.9);
  const edgesGeo = new THREE.EdgesGeometry(boxGeo);
  const lineMat = new THREE.LineBasicMaterial({
    color: 0x22d3ee,
    transparent: true,
    opacity: 0.78,
  });
  const wire = new THREE.LineSegments(edgesGeo, lineMat);
  wire.position.y = -0.35;
  group.add(wire);
  disposables.push(boxGeo, edgesGeo, lineMat);

  // Inner faint hologram cube core
  const innerGeo = new THREE.OctahedronGeometry(0.46, 1);
  const innerMat = new THREE.MeshBasicMaterial({
    color: 0x0ea5e9,
    wireframe: true,
    transparent: true,
    opacity: 0.35,
  });
  const inner = new THREE.Mesh(innerGeo, innerMat);
  inner.position.y = -0.35;
  group.add(inner);
  disposables.push(innerGeo, innerMat);

  // Floating canvas label plate
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 160;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 512, 160);
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.72)';
    ctx.fillStyle = 'rgba(4, 13, 29, 0.85)';
    ctx.lineWidth = 3;
    ctx.fillRect(16, 20, 480, 120);
    ctx.strokeRect(16, 20, 480, 120);

    ctx.fillStyle = '#facc15';
    ctx.font = 'bold 20px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('APPROXIMATE · WIREFRAME PLACEHOLDER', 256, 62);

    ctx.fillStyle = '#e0f2fe';
    ctx.font = '600 28px sans-serif';
    const shortTitle = label.length > 26 ? `${label.slice(0, 24)}…` : label;
    ctx.fillText(shortTitle, 256, 102);

    ctx.fillStyle = '#7dd3fc';
    ctx.font = '16px monospace';
    ctx.fillText('No free downloadable GLB matched', 256, 128);
  }
  const spriteTex = new THREE.CanvasTexture(canvas);
  spriteTex.colorSpace = THREE.SRGBColorSpace;
  const spriteMat = new THREE.SpriteMaterial({
    map: spriteTex,
    transparent: true,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(spriteMat);
  sprite.scale.set(2.55, 0.8, 1);
  sprite.position.y = 0.85;
  group.add(sprite);
  disposables.push(spriteTex, spriteMat);

  return {
    group,
    update: (elapsed: number, delta: number) => {
      inner.rotation.y += delta * 0.65;
      inner.rotation.x += delta * 0.25;
      sprite.position.y = 0.85 + Math.sin(elapsed * 1.8) * 0.05;
      lineMat.opacity = 0.65 + 0.18 * Math.sin(elapsed * 2.2);
    },
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
