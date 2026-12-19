import * as THREE from 'three';

/**
 * Custom GLSL warm bronze-amber hologram ShaderMaterial:
 * - Warm bronze and antique gold translucent body preserving real geometry proportions & normals
 * - Warm amber Fresnel edge glow with a subtle touch of cool blue ONLY on the outermost grazing edges
 * - Thin, crisp scan lines moving smoothly upward + soft sweeping amber highlight band
 * - Faint, restrained hologram flicker
 * - Smooth, slow fade-in via uOpacity (0 -> 1)
 */
export function createCyanHologramMaterial(options?: {
  opacity?: number;
  baseColor?: number;
  rimColor?: number;
  coolEdgeColor?: number;
  doubleSide?: boolean;
}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: options?.opacity ?? 0 },
      uBaseColor: { value: new THREE.Color(options?.baseColor ?? 0x9c642d) },
      uRimColor: { value: new THREE.Color(options?.rimColor ?? 0xebb96a) },
      uCoolEdgeColor: { value: new THREE.Color(options?.coolEdgeColor ?? 0x62b0df) },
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
      uniform vec3 uCoolEdgeColor;
      uniform float uHighlight;
      uniform float uDimmed;

      varying vec3 vNormalWorld;
      varying vec3 vWorldPos;
      varying vec3 vViewDir;

      void main() {
        vec3 N = normalize(vNormalWorld);
        vec3 V = normalize(vViewDir);
        float ndotv = abs(dot(N, V));
        float inv = 1.0 - clamp(ndotv, 0.0, 1.0);

        // Warm bronze-amber Fresnel edge lighting
        float fresnelWarm = pow(inv, 2.25);

        // Small touch of cool blue ONLY on the very outermost grazing edge for contrast
        float fresnelCoolEdge = pow(inv, 5.2);

        // Subtle directional shading so real contours & seams read crisply
        float keyShade = 0.54 + 0.46 * max(dot(N, normalize(vec3(0.42, 0.85, 0.52))), 0.0);

        // Thin, elegant upward-moving scan lines
        float thinScan = 0.82 + 0.18 * smoothstep(0.35, 0.95, sin(vWorldPos.y * 86.0 - uTime * 2.35));
        float gentleBand = smoothstep(0.76, 1.0, sin(vWorldPos.y * 5.2 - uTime * 0.85));
        float sweep = pow(max(0.0, sin(vWorldPos.y * 1.45 - uTime * 0.65)), 20.0);

        // Faint, expensive-feeling hologram flicker
        float flicker = 0.96
          + 0.022 * sin(uTime * 15.0 + vWorldPos.y * 1.8)
          + 0.015 * sin(uTime * 37.0);

        vec3 warmTone = mix(uBaseColor * keyShade, uRimColor, fresnelWarm * 0.82 + gentleBand * 0.2 + sweep * 0.55);
        warmTone += vec3(0.95, 0.78, 0.45) * (sweep * 0.24 + uHighlight * 0.36);

        // Blend a delicate cool blue rim strictly at the extreme outer silhouette
        vec3 color = mix(warmTone, uCoolEdgeColor, clamp(fresnelCoolEdge * 0.52, 0.0, 0.34));
        color *= mix(1.0, 0.34, uDimmed);

        float alpha = (0.18 + fresnelWarm * 0.64 + gentleBand * 0.1 + sweep * 0.18) * thinScan * flicker;
        alpha = clamp(alpha + uHighlight * 0.26, 0.04, 0.9);
        alpha *= mix(1.0, 0.42, uDimmed) * clamp(uOpacity, 0.0, 1.0);

        gl_FragColor = vec4(color * flicker, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: options?.doubleSide === false ? THREE.FrontSide : THREE.DoubleSide,
  });
}

/**
 * Glowing bronze circular base platform with soft concentric antique-gold light rings.
 */
export function createHoloPlatform(radius = 2.35): {
  group: THREE.Group;
  update: (elapsed: number, delta: number, fade: number) => void;
  dispose: () => void;
} {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(256, 256, 12, 256, 256, 252);
    grad.addColorStop(0, 'rgba(232, 190, 110, 0.38)');
    grad.addColorStop(0.28, 'rgba(184, 120, 48, 0.18)');
    grad.addColorStop(0.62, 'rgba(120, 72, 26, 0.06)');
    grad.addColorStop(0.86, 'rgba(214, 158, 78, 0.18)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);

    ctx.strokeStyle = 'rgba(232, 194, 124, 0.42)';
    ctx.lineWidth = 1.6;
    [92, 150, 204, 228].forEach((r) => {
      ctx.beginPath();
      ctx.arc(256, 256, r, 0, Math.PI * 2);
      ctx.stroke();
    });

    // Fine watchmaker-style calibration ticks around the bronze ring
    ctx.strokeStyle = 'rgba(240, 208, 146, 0.48)';
    for (let i = 0; i < 60; i++) {
      const a = (i / 60) * Math.PI * 2;
      const inner = i % 5 === 0 ? 208 : 220;
      const outer = 235;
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
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const disc = new THREE.Mesh(discGeo, discMat);
  disc.rotation.x = -Math.PI / 2;
  group.add(disc);
  disposables.push(discGeo, discMat);

  // Soft pulsing concentric bronze/gold torus rings
  const ringConfigs = [
    { r: radius * 0.54, t: 0.01, speed: 0.9, phase: 0, color: 0xc99446 },
    { r: radius * 0.8, t: 0.012, speed: 0.72, phase: 1.8, color: 0xd9a458 },
    { r: radius * 0.98, t: 0.019, speed: 0.55, phase: 3.2, color: 0xe8c47a },
  ];
  const rings = ringConfigs.map((cfg) => {
    const geo = new THREE.TorusGeometry(cfg.r, cfg.t, 12, 96);
    const mat = new THREE.MeshBasicMaterial({
      color: cfg.color,
      transparent: true,
      opacity: 0.5,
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

  // Outer rotating antique-gold arc pair
  const arcGeo = new THREE.TorusGeometry(radius * 1.06, 0.013, 8, 64, Math.PI * 0.48);
  const arcMat = new THREE.MeshBasicMaterial({
    color: 0xf0d296,
    transparent: true,
    opacity: 0.46,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const arcA = new THREE.Mesh(arcGeo, arcMat);
  arcA.rotation.x = Math.PI / 2;
  arcA.position.y = 0.022;
  const arcB = new THREE.Mesh(arcGeo, arcMat);
  arcB.rotation.x = Math.PI / 2;
  arcB.rotation.z = Math.PI;
  arcB.position.y = 0.022;
  group.add(arcA, arcB);
  disposables.push(arcGeo, arcMat);

  // Subtle upward warm amber projection mist
  const coneGeo = new THREE.CylinderGeometry(radius * 0.9, radius * 0.48, 2.0, 48, 1, true);
  const coneMat = new THREE.MeshBasicMaterial({
    color: 0xb87a38,
    transparent: true,
    opacity: 0.032,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const cone = new THREE.Mesh(coneGeo, coneMat);
  cone.position.y = 1.0;
  group.add(cone);
  disposables.push(coneGeo, coneMat);

  return {
    group,
    update: (elapsed: number, delta: number, fade: number) => {
      discMat.opacity = 0.82 * fade;
      arcA.rotation.z += delta * 0.14;
      arcB.rotation.z += delta * 0.14;
      arcMat.opacity = (0.32 + 0.12 * Math.sin(elapsed * 1.3)) * fade;
      coneMat.opacity = (0.026 + 0.01 * Math.sin(elapsed * 1.0)) * fade;
      for (const r of rings) {
        const pulse = 0.5 + 0.5 * Math.sin(elapsed * r.cfg.speed + r.cfg.phase);
        r.mat.opacity = (0.24 + pulse * 0.34) * fade;
        r.mesh.position.y = 0.01 + pulse * 0.03;
      }
    },
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}

/**
 * Subtle drifting embers / fine gold dust particle field across the dark charcoal void.
 */
export function createHoloParticles(count = 320): {
  points: THREE.Points;
  update: (elapsed: number, delta: number) => void;
  dispose: () => void;
} {
  const positions = new Float32Array(count * 3);
  const riseSpeeds = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const r = 3.8 + Math.random() * 10.5;
    const theta = Math.random() * Math.PI * 2;
    const y = (Math.random() - 0.5) * 9.0;
    positions[i * 3] = Math.cos(theta) * r;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = Math.sin(theta) * r;
    riseSpeeds[i] = 0.035 + Math.random() * 0.095;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

  const dotCanvas = document.createElement('canvas');
  dotCanvas.width = 64;
  dotCanvas.height = 64;
  const ctx = dotCanvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(32, 32, 1, 32, 32, 30);
    grad.addColorStop(0, 'rgba(255, 240, 200, 1)');
    grad.addColorStop(0.35, 'rgba(218, 158, 72, 0.58)');
    grad.addColorStop(0.75, 'rgba(148, 86, 30, 0.14)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
  }
  const tex = new THREE.CanvasTexture(dotCanvas);
  const mat = new THREE.PointsMaterial({
    color: 0xe6be75,
    map: tex,
    size: 0.072,
    transparent: true,
    opacity: 0.42,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    sizeAttenuation: true,
  });

  const points = new THREE.Points(geo, mat);
  return {
    points,
    update: (elapsed: number, delta: number) => {
      points.rotation.y += delta * 0.012;
      const posAttr = geo.getAttribute('position') as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      for (let i = 0; i < count; i++) {
        let y = arr[i * 3 + 1] + riseSpeeds[i] * delta;
        if (y > 4.6) y = -4.6;
        arr[i * 3 + 1] = y;
      }
      posAttr.needsUpdate = true;
      mat.opacity = 0.34 + 0.08 * Math.sin(elapsed * 0.55);
    },
    dispose: () => {
      geo.dispose();
      mat.dispose();
      tex.dispose();
    },
  };
}

/**
 * Honest, clearly labelled warm-bronze wireframe placeholder shown ONLY when no free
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
    color: 0xd9a452,
    transparent: true,
    opacity: 0.72,
  });
  const wire = new THREE.LineSegments(edgesGeo, lineMat);
  wire.position.y = -0.35;
  group.add(wire);
  disposables.push(boxGeo, edgesGeo, lineMat);

  // Inner faint octahedron core
  const innerGeo = new THREE.OctahedronGeometry(0.46, 1);
  const innerMat = new THREE.MeshBasicMaterial({
    color: 0x9c642d,
    wireframe: true,
    transparent: true,
    opacity: 0.38,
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
    ctx.strokeStyle = 'rgba(217, 164, 82, 0.72)';
    ctx.fillStyle = 'rgba(14, 11, 8, 0.9)';
    ctx.lineWidth = 2;
    ctx.fillRect(16, 20, 480, 120);
    ctx.strokeRect(16, 20, 480, 120);

    ctx.fillStyle = '#e8c47a';
    ctx.font = '500 18px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('APPROXIMATE · WIREFRAME PLACEHOLDER', 256, 62);

    ctx.fillStyle = '#f5e8cf';
    ctx.font = '500 30px Georgia, serif';
    const shortTitle = label.length > 26 ? `${label.slice(0, 24)}…` : label;
    ctx.fillText(shortTitle, 256, 102);

    ctx.fillStyle = '#b99764';
    ctx.font = '15px monospace';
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
      inner.rotation.y += delta * 0.42;
      inner.rotation.x += delta * 0.16;
      sprite.position.y = 0.85 + Math.sin(elapsed * 1.4) * 0.04;
      lineMat.opacity = 0.6 + 0.14 * Math.sin(elapsed * 1.7);
    },
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
