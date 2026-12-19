import * as THREE from 'three';
import { feature } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import worldAtlas from 'world-atlas/countries-110m.json';
import type { GlobeArc, GlobeTarget } from '../../types';
import { HOLO_PALETTE, applyPartHighlight, tagPart } from './hologramMaterials';
import { latLonToVector3 } from './locations';
import type { GlobeController } from './types';

type LonLat = [number, number];

interface GeoFeature {
  type: 'Feature';
  properties?: { name?: string };
  geometry:
    | { type: 'Polygon'; coordinates: LonLat[][] }
    | { type: 'MultiPolygon'; coordinates: LonLat[][][] }
    | null;
}

const EARTH_RADIUS = 1.48;

function drawGeoRing(
  ctx: CanvasRenderingContext2D,
  ring: LonLat[],
  width: number,
  height: number
) {
  if (ring.length < 2) return;
  let prevX = ((ring[0][0] + 180) / 360) * width;
  let prevY = ((90 - ring[0][1]) / 180) * height;
  ctx.moveTo(prevX, prevY);

  for (let i = 1; i < ring.length; i++) {
    const lon = ring[i][0];
    const lat = ring[i][1];
    const x = ((lon + 180) / 360) * width;
    const y = ((90 - lat) / 180) * height;
    // Skip antimeridian wrap lines so polygons don't streak across the texture
    if (Math.abs(x - prevX) > width * 0.5) {
      ctx.moveTo(x, y);
    } else {
      ctx.lineTo(x, y);
    }
    prevX = x;
    prevY = y;
  }
}

function createHolographicEarthTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const width = 2048;
  const height = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  // Deep obsidian-charcoal ocean with subtle bronze sheen
  const bg = ctx.createLinearGradient(0, 0, 0, height);
  bg.addColorStop(0, '#100c08');
  bg.addColorStop(0.5, '#090705');
  bg.addColorStop(1, '#100c08');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Fine holographic latitude / longitude graticule
  ctx.strokeStyle = 'rgba(212, 154, 63, 0.14)';
  ctx.lineWidth = 1;
  for (let lon = -180; lon <= 180; lon += 15) {
    const x = ((lon + 180) / 360) * width;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
  }
  for (let lat = -75; lat <= 75; lat += 15) {
    const y = ((90 - lat) / 180) * height;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }

  // Emphasized equator line
  ctx.strokeStyle = 'rgba(245, 220, 156, 0.34)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0, height / 2);
  ctx.lineTo(width, height / 2);
  ctx.stroke();

  // Render real world countries from bundled TopoJSON (zero external 404s)
  const topology = worldAtlas as unknown as Topology<{
    countries: GeometryCollection;
  }>;
  const geo = feature(topology, topology.objects.countries) as unknown as {
    features: GeoFeature[];
  };

  ctx.fillStyle = 'rgba(182, 122, 42, 0.38)';
  ctx.strokeStyle = 'rgba(245, 214, 140, 0.9)';
  ctx.lineWidth = 1.45;
  ctx.lineJoin = 'round';

  for (const f of geo.features) {
    if (!f.geometry) continue;
    const polys =
      f.geometry.type === 'Polygon'
        ? [f.geometry.coordinates]
        : f.geometry.coordinates;

    for (const poly of polys) {
      ctx.beginPath();
      for (const ring of poly) {
        drawGeoRing(ctx, ring, width, height);
      }
      ctx.fill();
      ctx.stroke();
    }
  }

  // Subtle champagne-gold coastal glow pass
  ctx.strokeStyle = 'rgba(255, 214, 122, 0.25)';
  ctx.lineWidth = 3.2;
  for (const f of geo.features) {
    if (!f.geometry) continue;
    const polys =
      f.geometry.type === 'Polygon'
        ? [f.geometry.coordinates]
        : f.geometry.coordinates;
    for (const poly of polys) {
      ctx.beginPath();
      if (poly[0]) {
        drawGeoRing(ctx, poly[0], width, height);
      }
      ctx.stroke();
    }
  }

  // Fine horizontal holographic scanlines
  ctx.fillStyle = 'rgba(0, 0, 0, 0.14)';
  for (let y = 0; y < height; y += 6) {
    ctx.fillRect(0, y, width, 1);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

function createBeaconGroup(): {
  group: THREE.Group;
  ringOuter: THREE.Mesh;
  ringInner: THREE.Mesh;
  spike: THREE.Mesh;
} {
  const group = new THREE.Group();

  const dotGeo = new THREE.SphereGeometry(0.032, 16, 16);
  const dotMat = new THREE.MeshBasicMaterial({
    color: 0xfff0c2,
  });
  const dot = new THREE.Mesh(dotGeo, dotMat);
  group.add(dot);

  const ringInnerGeo = new THREE.RingGeometry(0.048, 0.068, 32);
  const ringInnerMat = new THREE.MeshBasicMaterial({
    color: HOLO_PALETTE.champagneGold,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const ringInner = new THREE.Mesh(ringInnerGeo, ringInnerMat);
  group.add(ringInner);

  const ringOuterGeo = new THREE.RingGeometry(0.095, 0.115, 36);
  const ringOuterMat = new THREE.MeshBasicMaterial({
    color: HOLO_PALETTE.warmAmber,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const ringOuter = new THREE.Mesh(ringOuterGeo, ringOuterMat);
  group.add(ringOuter);

  const spikeGeo = new THREE.CylinderGeometry(0.004, 0.012, 0.34, 8);
  spikeGeo.translate(0, 0.17, 0);
  spikeGeo.rotateX(Math.PI / 2);
  const spikeMat = new THREE.MeshBasicMaterial({
    color: HOLO_PALETTE.champagneGold,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const spike = new THREE.Mesh(spikeGeo, spikeMat);
  group.add(spike);

  tagPart(group, 'beacon', 'Target Coordinates');
  return { group, ringOuter, ringInner, spike };
}

export function buildHolographicGlobe(maxAnisotropy: number): {
  group: THREE.Group;
  controller: GlobeController;
} {
  const root = new THREE.Group();
  const earthTex = createHolographicEarthTexture(maxAnisotropy);

  // Main textured globe sphere
  const sphereGeo = new THREE.SphereGeometry(EARTH_RADIUS, 72, 48);
  const sphereMat = new THREE.MeshStandardMaterial({
    map: earthTex,
    emissive: HOLO_PALETTE.metallicGold,
    emissiveMap: earthTex,
    emissiveIntensity: 0.72,
    roughness: 0.38,
    metalness: 0.65,
    transparent: true,
    opacity: 0.94,
  });
  const earthMesh = new THREE.Mesh(sphereGeo, sphereMat);
  tagPart(earthMesh, 'globe', 'Surface Terrain & Borders');
  root.add(earthMesh);

  // Fine inner core glow sphere
  const innerCore = new THREE.Mesh(
    new THREE.SphereGeometry(EARTH_RADIUS * 0.985, 32, 24),
    new THREE.MeshBasicMaterial({
      color: HOLO_PALETTE.darkBronze,
      transparent: true,
      opacity: 0.48,
    })
  );
  innerCore.userData.ignoreHighlight = true;
  root.add(innerCore);

  // Subtle holographic atmosphere shell
  const atmoGeo = new THREE.SphereGeometry(EARTH_RADIUS * 1.045, 48, 32);
  const atmoMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.BackSide,
    uniforms: {
      glowColor: { value: new THREE.Color(HOLO_PALETTE.metallicGold) },
    },
    vertexShader: `
      varying vec3 vNormal;
      void main() {
        vNormal = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 glowColor;
      varying vec3 vNormal;
      void main() {
        float intensity = pow(0.66 - dot(vNormal, vec3(0.0, 0.0, 1.0)), 2.8);
        gl_FragColor = vec4(glowColor, clamp(intensity, 0.0, 0.85));
      }
    `,
  });
  const atmosphere = new THREE.Mesh(atmoGeo, atmoMat);
  atmosphere.userData.ignoreHighlight = true;
  tagPart(atmosphere, 'atmosphere', 'Orbital Grid & Atmosphere');
  root.add(atmosphere);

  // Tilted orbital diagnostic rings around Earth
  const orbitRing1 = new THREE.Mesh(
    new THREE.TorusGeometry(EARTH_RADIUS * 1.18, 0.0045, 8, 96),
    new THREE.MeshBasicMaterial({
      color: HOLO_PALETTE.champagneGold,
      transparent: true,
      opacity: 0.34,
    })
  );
  orbitRing1.rotation.x = Math.PI * 0.42;
  orbitRing1.rotation.y = 0.25;
  orbitRing1.userData.ignoreHighlight = true;
  root.add(orbitRing1);

  const orbitRing2 = new THREE.Mesh(
    new THREE.TorusGeometry(EARTH_RADIUS * 1.29, 0.003, 8, 96),
    new THREE.MeshBasicMaterial({
      color: HOLO_PALETTE.antiqueBronze,
      transparent: true,
      opacity: 0.26,
    })
  );
  orbitRing2.rotation.x = Math.PI * 0.56;
  orbitRing2.rotation.z = -0.3;
  orbitRing2.userData.ignoreHighlight = true;
  root.add(orbitRing2);

  // Coordinate beacon pin positioned accurately via latLonToVector3
  const beacon = createBeaconGroup();
  beacon.group.visible = false;
  root.add(beacon.group);

  // Slight equatorial star/data dust shell
  const nodeCount = 120;
  const nodePos = new Float32Array(nodeCount * 3);
  for (let i = 0; i < nodeCount; i++) {
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);
    const r = EARTH_RADIUS * (1.14 + Math.random() * 0.32);
    nodePos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    nodePos[i * 3 + 1] = r * Math.cos(phi);
    nodePos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(nodePos, 3));
  const dust = new THREE.Points(
    dustGeo,
    new THREE.PointsMaterial({
      color: HOLO_PALETTE.champagneGold,
      size: 0.024,
      transparent: true,
      opacity: 0.52,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  dust.userData.ignoreHighlight = true;
  root.add(dust);

  // Second beacon pin (origin) + glowing geodesic arc group for distance & travel mode
  const originBeacon = createBeaconGroup();
  originBeacon.group.visible = false;
  root.add(originBeacon.group);

  const arcGroup = new THREE.Group();
  arcGroup.visible = false;
  arcGroup.userData.ignoreHighlight = true;
  root.add(arcGroup);

  let activeArcCurve: THREE.CatmullRomCurve3 | null = null;
  let arcMesh: THREE.Mesh | null = null;
  let arcGlowMesh: THREE.Mesh | null = null;
  const arcBead = new THREE.Mesh(
    new THREE.SphereGeometry(0.036, 14, 14),
    new THREE.MeshBasicMaterial({
      color: 0xfff3cf,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  arcBead.visible = false;
  arcGroup.add(arcBead);

  const clearArcMeshes = () => {
    if (arcMesh) {
      arcGroup.remove(arcMesh);
      arcMesh.geometry.dispose();
      (arcMesh.material as THREE.Material).dispose();
      arcMesh = null;
    }
    if (arcGlowMesh) {
      arcGroup.remove(arcGlowMesh);
      arcGlowMesh.geometry.dispose();
      (arcGlowMesh.material as THREE.Material).dispose();
      arcGlowMesh = null;
    }
    activeArcCurve = null;
    arcBead.visible = false;
  };

  const _normal = new THREE.Vector3();
  const _zAxis = new THREE.Vector3(0, 0, 1);

  const placeBeacon = (grp: THREE.Group, lat: number, lon: number) => {
    const pos = latLonToVector3(lat, lon, EARTH_RADIUS * 1.008);
    grp.position.set(pos.x, pos.y, pos.z);
    _normal.set(pos.x, pos.y, pos.z).normalize();
    grp.quaternion.setFromUnitVectors(_zAxis, _normal);
    grp.visible = true;
  };

  const focusTarget = (target: GlobeTarget | null) => {
    if (!target || target.kind === 'planet') {
      beacon.group.visible = false;
      return;
    }
    placeBeacon(beacon.group, target.lat, target.lon);
  };

  const setArc = (arc: GlobeArc | null) => {
    clearArcMeshes();
    if (!arc) {
      originBeacon.group.visible = false;
      arcGroup.visible = false;
      return;
    }

    placeBeacon(originBeacon.group, arc.origin.lat, arc.origin.lon);
    placeBeacon(beacon.group, arc.destination.lat, arc.destination.lon);

    const p0 = latLonToVector3(arc.origin.lat, arc.origin.lon, EARTH_RADIUS * 1.008);
    const p1 = latLonToVector3(arc.destination.lat, arc.destination.lon, EARTH_RADIUS * 1.008);
    const v0 = new THREE.Vector3(p0.x, p0.y, p0.z);
    const v1 = new THREE.Vector3(p1.x, p1.y, p1.z);

    const angle = v0.clone().normalize().angleTo(v1.clone().normalize());
    const peakLift = Math.max(0.14, Math.min(0.88, angle * 0.42));
    const segments = 48;
    const pts: THREE.Vector3[] = [];
    const n0 = v0.clone().normalize();
    const n1 = v1.clone().normalize();

    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      // Spherical linear interpolation for accurate great-circle curve
      const sinTotal = Math.sin(angle);
      let dir: THREE.Vector3;
      if (sinTotal > 0.001) {
        dir = n0
          .clone()
          .multiplyScalar(Math.sin((1 - t) * angle) / sinTotal)
          .add(n1.clone().multiplyScalar(Math.sin(t * angle) / sinTotal));
      } else {
        dir = n0.clone().lerp(n1, t).normalize();
      }
      const r = EARTH_RADIUS * 1.008 + Math.sin(t * Math.PI) * peakLift;
      pts.push(dir.multiplyScalar(r));
    }

    const curve = new THREE.CatmullRomCurve3(pts);
    activeArcCurve = curve;

    arcMesh = new THREE.Mesh(
      new THREE.TubeGeometry(curve, 64, 0.012, 8, false),
      new THREE.MeshBasicMaterial({
        color: 0xffe49c,
        transparent: true,
        opacity: 0.94,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    arcGlowMesh = new THREE.Mesh(
      new THREE.TubeGeometry(curve, 64, 0.028, 8, false),
      new THREE.MeshBasicMaterial({
        color: 0xc98a3e,
        transparent: true,
        opacity: 0.32,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    arcGroup.add(arcGlowMesh);
    arcGroup.add(arcMesh);
    arcBead.visible = true;
    arcGroup.visible = true;
  };

  const controller: GlobeController = {
    focusTarget,
    setArc,
    setHighlightedPart: (partKey) => {
      applyPartHighlight(root, partKey);
    },
    update: (elapsed, delta, audioLevel) => {
      orbitRing1.rotation.z += delta * 0.08;
      orbitRing2.rotation.z -= delta * 0.05;
      dust.rotation.y += delta * 0.025;
      sphereMat.emissiveIntensity = 0.68 + audioLevel * 0.28;

      if (beacon.group.visible) {
        const pulse = (elapsed * 1.15) % 1;
        const outerScale = 0.8 + pulse * 1.75;
        beacon.ringOuter.scale.set(outerScale, outerScale, 1);
        (beacon.ringOuter.material as THREE.MeshBasicMaterial).opacity =
          (1 - pulse) * 0.85;
        const innerScale = 1 + Math.sin(elapsed * 4.2) * 0.14;
        beacon.ringInner.scale.set(innerScale, innerScale, 1);
        beacon.spike.scale.z = 0.88 + audioLevel * 0.55;
      }

      if (originBeacon.group.visible) {
        const pulse = ((elapsed * 1.15) + 0.5) % 1;
        const outerScale = 0.8 + pulse * 1.5;
        originBeacon.ringOuter.scale.set(outerScale, outerScale, 1);
        (originBeacon.ringOuter.material as THREE.MeshBasicMaterial).opacity =
          (1 - pulse) * 0.72;
      }

      if (activeArcCurve && arcBead.visible) {
        const u = (elapsed * 0.32) % 1;
        const pos = activeArcCurve.getPointAt(u);
        arcBead.position.copy(pos);
      }
    },
  };

  return { group: root, controller };
}

/**
 * Returns the exact camera position on a sphere centered at origin that faces (lat, lon)
 * directly head-on at distance `dist`.
 */
export function getCameraPositionForLatLon(
  lat: number,
  lon: number,
  dist: number
): THREE.Vector3 {
  const p = latLonToVector3(lat, lon, dist);
  return new THREE.Vector3(p.x, p.y, p.z);
}
