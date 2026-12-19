import * as THREE from 'three';
import {
  HOLO_PALETTE,
  addEdgeOverlay,
  applyPartHighlight,
  createHologramMaterialSet,
  tagPart,
} from './hologramMaterials';
import type { HologramSubject } from '../../types';

export interface BuiltHologramModel {
  group: THREE.Group;
  update: (elapsed: number, delta: number, audioLevel: number) => void;
  setHighlightedPart: (partKey: string | null) => void;
  dispose: () => void;
}

/** Solar System with orbiting planets and Saturn's rings */
function buildSolarSystem(): BuiltHologramModel {
  const root = new THREE.Group();
  const mats = createHologramMaterialSet();

  const sunGroup = new THREE.Group();
  const sun = new THREE.Mesh(
    new THREE.SphereGeometry(0.62, 32, 32),
    new THREE.MeshStandardMaterial({
      color: HOLO_PALETTE.champagneGold,
      emissive: HOLO_PALETTE.warmAmber,
      emissiveIntensity: 1.5,
      metalness: 0.3,
      roughness: 0.2,
    })
  );
  sunGroup.add(sun);
  const sunHalo = new THREE.Mesh(
    new THREE.SphereGeometry(0.76, 24, 24),
    mats.glass
  );
  sunGroup.add(sunHalo);
  tagPart(sunGroup, 'sun', 'Sol (Sun)');
  root.add(sunGroup);

  const planets: Array<{
    key: string;
    label: string;
    radius: number;
    orbit: number;
    speed: number;
    phase: number;
    hasRing?: boolean;
    group: THREE.Group;
    mesh: THREE.Mesh;
  }> = [];

  const defs = [
    { key: 'inner_planets', label: 'Mercury', radius: 0.08, orbit: 1.15, speed: 1.25, phase: 0.4 },
    { key: 'inner_planets', label: 'Venus', radius: 0.13, orbit: 1.52, speed: 0.92, phase: 2.1 },
    { key: 'earth', label: 'Earth', radius: 0.16, orbit: 1.98, speed: 0.7, phase: 3.7 },
    { key: 'inner_planets', label: 'Mars', radius: 0.11, orbit: 2.42, speed: 0.56, phase: 5.0 },
    { key: 'outer_planets', label: 'Jupiter', radius: 0.34, orbit: 3.05, speed: 0.32, phase: 1.1 },
    { key: 'saturn', label: 'Saturn', radius: 0.28, orbit: 3.82, speed: 0.24, phase: 4.1, hasRing: true },
    { key: 'outer_planets', label: 'Uranus', radius: 0.18, orbit: 4.45, speed: 0.17, phase: 0.9 },
    { key: 'outer_planets', label: 'Neptune', radius: 0.17, orbit: 4.95, speed: 0.13, phase: 2.9 },
  ];

  for (const d of defs) {
    const orbitRing = new THREE.Mesh(
      new THREE.TorusGeometry(d.orbit, 0.006, 6, 96),
      new THREE.MeshBasicMaterial({
        color: d.key === 'earth' ? HOLO_PALETTE.champagneGold : HOLO_PALETTE.metallicGold,
        transparent: true,
        opacity: d.key === 'earth' ? 0.52 : 0.26,
      })
    );
    orbitRing.rotation.x = Math.PI / 2;
    orbitRing.userData.ignoreHighlight = true;
    root.add(orbitRing);

    const pGroup = new THREE.Group();
    const pMesh = new THREE.Mesh(
      new THREE.SphereGeometry(d.radius, 20, 16),
      d.key === 'earth' ? mats.accentAmber.clone() : mats.solidGold.clone()
    );
    pGroup.add(pMesh);
    addEdgeOverlay(pMesh, mats.wire, 28);

    if (d.hasRing) {
      const satRing = new THREE.Mesh(
        new THREE.RingGeometry(d.radius * 1.45, d.radius * 2.25, 48),
        new THREE.MeshBasicMaterial({
          color: HOLO_PALETTE.champagneGold,
          transparent: true,
          opacity: 0.55,
          side: THREE.DoubleSide,
        })
      );
      satRing.rotation.x = Math.PI * 0.42;
      pGroup.add(satRing);
    }

    tagPart(pGroup, d.key, d.label);
    root.add(pGroup);
    planets.push({ ...d, group: pGroup, mesh: pMesh });
  }

  return {
    group: root,
    update: (elapsed, _delta, audioLevel) => {
      const s = 1 + audioLevel * 0.08 + Math.sin(elapsed * 2.4) * 0.025;
      sunGroup.scale.setScalar(s);
      for (const p of planets) {
        const angle = p.phase + elapsed * p.speed * 0.45;
        p.group.position.set(
          Math.cos(angle) * p.orbit,
          Math.sin(angle * 0.5) * 0.06,
          Math.sin(angle) * p.orbit
        );
        p.mesh.rotation.y += 0.012;
      }
    },
    setHighlightedPart: (partKey) => applyPartHighlight(root, partKey),
    dispose: () => mats.dispose(),
  };
}

/** Composite Stark-styled Longsword (blade, fuller, crossguard, grip, pommel) */
function buildSword(): BuiltHologramModel {
  const root = new THREE.Group();
  const mats = createHologramMaterialSet();

  // Extruded beveled double-edged blade
  const bladeShape = new THREE.Shape();
  bladeShape.moveTo(0, 2.35);
  bladeShape.lineTo(0.145, 1.82);
  bladeShape.lineTo(0.185, 0);
  bladeShape.lineTo(-0.185, 0);
  bladeShape.lineTo(-0.145, 1.82);
  bladeShape.closePath();

  const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, {
    depth: 0.055,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.022,
    bevelSegments: 2,
  });
  bladeGeo.center();
  bladeGeo.translate(0, 0.72, 0);
  const blade = new THREE.Mesh(bladeGeo, mats.shell.clone());
  addEdgeOverlay(blade, mats.wireBright, 15);
  tagPart(blade, 'blade', 'Double-Edged Blade');
  root.add(blade);

  // Central fuller groove
  const fuller = new THREE.Mesh(
    new THREE.BoxGeometry(0.065, 1.48, 0.115),
    mats.accentAmber.clone()
  );
  fuller.position.y = 0.56;
  addEdgeOverlay(fuller, mats.wireBright, 15);
  tagPart(fuller, 'fuller', 'Central Fuller');
  root.add(fuller);

  // Sculpted crossguard
  const guardGroup = new THREE.Group();
  const guardBar = new THREE.Mesh(
    new THREE.BoxGeometry(1.18, 0.12, 0.2),
    mats.solidGold.clone()
  );
  addEdgeOverlay(guardBar, mats.wireBright, 18);
  guardGroup.add(guardBar);

  for (const dir of [-1, 1]) {
    const quillon = new THREE.Mesh(
      new THREE.ConeGeometry(0.1, 0.34, 6),
      mats.solidGold.clone()
    );
    quillon.rotation.z = -dir * (Math.PI / 2 - 0.18);
    quillon.position.set(dir * 0.68, 0.04, 0);
    addEdgeOverlay(quillon, mats.wireBright, 18);
    guardGroup.add(quillon);
  }
  const guardEmblem = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.14, 0),
    mats.accentAmber.clone()
  );
  guardEmblem.scale.set(1, 0.9, 0.85);
  guardGroup.add(guardEmblem);
  guardGroup.position.y = -0.45;
  tagPart(guardGroup, 'crossguard', 'Crossguard');
  root.add(guardGroup);

  // Wrapped grip (LatheGeometry)
  const gripPts = [
    new THREE.Vector2(0.085, 0),
    new THREE.Vector2(0.072, 0.25),
    new THREE.Vector2(0.082, 0.5),
    new THREE.Vector2(0.068, 0.78),
    new THREE.Vector2(0.09, 0.98),
  ];
  const grip = new THREE.Mesh(
    new THREE.LatheGeometry(gripPts, 16),
    mats.solidBronze.clone()
  );
  grip.position.y = -1.48;
  addEdgeOverlay(grip, mats.wire, 22);
  tagPart(grip, 'grip', 'Wrapped Grip');
  root.add(grip);

  // Counterweight pommel
  const pommel = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.17, 1),
    mats.solidGold.clone()
  );
  pommel.position.y = -1.63;
  addEdgeOverlay(pommel, mats.wireBright, 15);
  tagPart(pommel, 'pommel', 'Counterweight Pommel');
  root.add(pommel);

  root.rotation.z = 0.22;

  return {
    group: root,
    update: (elapsed, _delta, audioLevel) => {
      root.position.y = Math.sin(elapsed * 1.4) * 0.08;
      fuller.material.emissiveIntensity = 0.75 + audioLevel * 0.6;
    },
    setHighlightedPart: (partKey) => applyPartHighlight(root, partKey),
    dispose: () => mats.dispose(),
  };
}

/** Sculpted futuristic performance coupe (body, cabin, wheels, engine, lights) */
function buildCar(): BuiltHologramModel {
  const root = new THREE.Group();
  const mats = createHologramMaterialSet();

  // Side profile extruded for authentic sporty coupe silhouette
  const profile = new THREE.Shape();
  profile.moveTo(-2.15, 0.28);
  profile.lineTo(-2.05, 0.66);
  profile.lineTo(-1.35, 0.78);
  profile.lineTo(-0.52, 1.24);
  profile.lineTo(0.65, 1.22);
  profile.lineTo(1.52, 0.8);
  profile.lineTo(2.15, 0.56);
  profile.lineTo(2.2, 0.26);
  profile.lineTo(-2.15, 0.28);

  const bodyGeo = new THREE.ExtrudeGeometry(profile, {
    depth: 1.72,
    bevelEnabled: true,
    bevelThickness: 0.14,
    bevelSize: 0.08,
    bevelSegments: 3,
  });
  bodyGeo.center();
  bodyGeo.translate(0, 0.68, 0);
  const body = new THREE.Mesh(bodyGeo, mats.shell.clone());
  addEdgeOverlay(body, mats.wireBright, 16);
  tagPart(body, 'body', 'Sculpted Chassis');
  root.add(body);

  // Canopy glasshouse
  const cabinShape = new THREE.Shape();
  cabinShape.moveTo(-1.05, 0.82);
  cabinShape.lineTo(-0.46, 1.22);
  cabinShape.lineTo(0.62, 1.2);
  cabinShape.lineTo(1.22, 0.82);
  cabinShape.closePath();

  const cabinGeo = new THREE.ExtrudeGeometry(cabinShape, {
    depth: 1.38,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.04,
    bevelSegments: 2,
  });
  cabinGeo.center();
  cabinGeo.translate(-0.08, 1.03, 0);
  const cabin = new THREE.Mesh(cabinGeo, mats.glass.clone());
  addEdgeOverlay(cabin, mats.wire, 16);
  tagPart(cabin, 'cabin', 'Canopy & Glasshouse');
  root.add(cabin);

  // Exposed internal powertrain / engine bay block
  const engineBay = new THREE.Group();
  const engineCore = new THREE.Mesh(
    new THREE.BoxGeometry(0.92, 0.36, 0.86),
    mats.accentAmber.clone()
  );
  addEdgeOverlay(engineCore, mats.wireBright, 15);
  engineBay.add(engineCore);
  for (const zOff of [-0.26, 0.26]) {
    for (let i = 0; i < 4; i++) {
      const cyl = new THREE.Mesh(
        new THREE.CylinderGeometry(0.065, 0.065, 0.22, 12),
        mats.solidGold.clone()
      );
      cyl.position.set(-0.28 + i * 0.19, 0.24, zOff);
      engineBay.add(cyl);
    }
  }
  engineBay.position.set(1.05, 0.56, 0);
  tagPart(engineBay, 'engine', 'Powertrain Bay');
  root.add(engineBay);

  // 4 detailed wheels with rims
  const wheelsGroup = new THREE.Group();
  const wheelPositions: Array<[number, number]> = [
    [-1.36, -0.96],
    [-1.36, 0.96],
    [1.36, -0.96],
    [1.36, 0.96],
  ];
  const wheelRotables: THREE.Group[] = [];
  for (const [x, z] of wheelPositions) {
    const w = new THREE.Group();
    const tire = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.42, 0.28, 24),
      mats.solidBronze.clone()
    );
    tire.rotation.x = Math.PI / 2;
    addEdgeOverlay(tire, mats.wireBright, 20);
    w.add(tire);

    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(0.25, 0.04, 10, 20),
      mats.solidGold.clone()
    );
    w.add(rim);
    const hub = new THREE.Mesh(
      new THREE.CylinderGeometry(0.09, 0.09, 0.31, 12),
      mats.accentAmber.clone()
    );
    hub.rotation.x = Math.PI / 2;
    w.add(hub);

    w.position.set(x, 0.42, z);
    wheelsGroup.add(w);
    wheelRotables.push(w);
  }
  tagPart(wheelsGroup, 'wheels', 'Wheel & Brake Assemblies');
  root.add(wheelsGroup);

  // Rear wing + LED light bars
  const lightsGroup = new THREE.Group();
  const frontLight = new THREE.Mesh(
    new THREE.BoxGeometry(0.06, 0.08, 1.56),
    mats.accentAmber.clone()
  );
  frontLight.position.set(2.26, 0.52, 0);
  lightsGroup.add(frontLight);
  const rearLight = new THREE.Mesh(
    new THREE.BoxGeometry(0.06, 0.09, 1.62),
    mats.accentAmber.clone()
  );
  rearLight.position.set(-2.22, 0.62, 0);
  lightsGroup.add(rearLight);
  const spoiler = new THREE.Mesh(
    new THREE.BoxGeometry(0.36, 0.06, 1.88),
    mats.solidGold.clone()
  );
  spoiler.position.set(-1.92, 1.06, 0);
  addEdgeOverlay(spoiler, mats.wireBright, 15);
  lightsGroup.add(spoiler);
  tagPart(lightsGroup, 'lights', 'Lighting & Aero');
  root.add(lightsGroup);

  root.position.y = -0.3;

  return {
    group: root,
    update: (_elapsed, delta, audioLevel) => {
      for (const w of wheelRotables) {
        w.rotation.z -= delta * 0.7;
      }
      engineCore.material.emissiveIntensity = 0.7 + audioLevel * 0.8;
    },
    setHighlightedPart: (partKey) => applyPartHighlight(root, partKey),
    dispose: () => mats.dispose(),
  };
}

/** Sport motorcycle (wheels, frame, engine, tank, exhaust) */
function buildMotorcycle(): BuiltHologramModel {
  const root = new THREE.Group();
  const mats = createHologramMaterialSet();

  const wheelsGroup = new THREE.Group();
  const wheelMeshes: THREE.Group[] = [];
  for (const x of [-1.42, 1.42]) {
    const w = new THREE.Group();
    const tire = new THREE.Mesh(
      new THREE.TorusGeometry(0.56, 0.14, 14, 32),
      mats.solidBronze.clone()
    );
    addEdgeOverlay(tire, mats.wireBright, 22);
    w.add(tire);
    const disc = new THREE.Mesh(
      new THREE.RingGeometry(0.18, 0.34, 24),
      mats.solidGold.clone()
    );
    w.add(disc);
    for (let s = 0; s < 5; s++) {
      const spoke = new THREE.Mesh(
        new THREE.BoxGeometry(0.05, 0.88, 0.05),
        mats.solidGold.clone()
      );
      spoke.rotation.z = (s * Math.PI) / 5;
      w.add(spoke);
    }
    w.position.set(x, 0.7, 0);
    wheelsGroup.add(w);
    wheelMeshes.push(w);
  }
  tagPart(wheelsGroup, 'wheels', 'Front & Rear Wheels');
  root.add(wheelsGroup);

  // Trellis frame & fork
  const frameGroup = new THREE.Group();
  const spine = new THREE.Mesh(
    new THREE.BoxGeometry(1.75, 0.18, 0.36),
    mats.solidGold.clone()
  );
  spine.position.set(-0.08, 1.25, 0);
  spine.rotation.z = 0.12;
  addEdgeOverlay(spine, mats.wireBright, 15);
  frameGroup.add(spine);

  const fork = new THREE.Mesh(
    new THREE.CylinderGeometry(0.055, 0.045, 1.15, 10),
    mats.solidGold.clone()
  );
  fork.position.set(1.12, 1.18, 0.14);
  fork.rotation.z = 0.48;
  frameGroup.add(fork);
  const fork2 = fork.clone();
  fork2.position.z = -0.14;
  frameGroup.add(fork2);

  const handlebar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.032, 0.032, 0.92, 10),
    mats.solidGold.clone()
  );
  handlebar.rotation.x = Math.PI / 2;
  handlebar.position.set(0.84, 1.66, 0);
  frameGroup.add(handlebar);

  const swingarm = new THREE.Mesh(
    new THREE.BoxGeometry(1.1, 0.12, 0.42),
    mats.solidBronze.clone()
  );
  swingarm.position.set(-0.88, 0.72, 0);
  swingarm.rotation.z = -0.06;
  frameGroup.add(swingarm);
  tagPart(frameGroup, 'frame', 'Trellis Frame & Fork');
  root.add(frameGroup);

  // Sculpted tank & seat
  const tankGroup = new THREE.Group();
  const tank = new THREE.Mesh(
    new THREE.BoxGeometry(0.96, 0.42, 0.56),
    mats.shell.clone()
  );
  tank.position.set(0.32, 1.48, 0);
  tank.rotation.z = -0.12;
  addEdgeOverlay(tank, mats.wireBright, 15);
  tankGroup.add(tank);

  const seat = new THREE.Mesh(
    new THREE.BoxGeometry(0.82, 0.14, 0.38),
    mats.solidBronze.clone()
  );
  seat.position.set(-0.56, 1.38, 0);
  seat.rotation.z = 0.18;
  tankGroup.add(seat);
  tagPart(tankGroup, 'tank', 'Fuel Tank & Fairing');
  root.add(tankGroup);

  // Engine block
  const engine = new THREE.Group();
  const block = new THREE.Mesh(
    new THREE.BoxGeometry(0.76, 0.56, 0.46),
    mats.accentAmber.clone()
  );
  block.position.set(0.08, 0.9, 0);
  addEdgeOverlay(block, mats.wireBright, 15);
  engine.add(block);
  tagPart(engine, 'engine', 'Engine Block');
  root.add(engine);

  // Twin exhaust pipes
  const exhaustGroup = new THREE.Group();
  for (const z of [-0.28, 0.28]) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.3, 0.72, z),
      new THREE.Vector3(-0.2, 0.52, z),
      new THREE.Vector3(-1.15, 0.62, z * 1.15),
      new THREE.Vector3(-1.62, 0.88, z * 1.15),
    ]);
    const pipe = new THREE.Mesh(
      new THREE.TubeGeometry(curve, 24, 0.052, 8, false),
      mats.solidGold.clone()
    );
    exhaustGroup.add(pipe);
  }
  tagPart(exhaustGroup, 'exhaust', 'Exhaust System');
  root.add(exhaustGroup);

  root.position.y = -0.65;

  return {
    group: root,
    update: (_elapsed, delta, audioLevel) => {
      for (const w of wheelMeshes) {
        w.rotation.z -= delta * 1.1;
      }
      block.material.emissiveIntensity = 0.7 + audioLevel * 0.7;
    },
    setHighlightedPart: (partKey) => applyPartHighlight(root, partKey),
    dispose: () => mats.dispose(),
  };
}

/** Live animated cutaway V8 engine (block, pistons, crankshaft, cylinders, intake, exhaust) */
function buildEngine(): BuiltHologramModel {
  const root = new THREE.Group();
  const mats = createHologramMaterialSet();

  const block = new THREE.Mesh(
    new THREE.BoxGeometry(2.15, 0.95, 1.38),
    mats.shell.clone()
  );
  block.position.y = -0.15;
  addEdgeOverlay(block, mats.wireBright, 15);
  tagPart(block, 'block', 'Engine Block');
  root.add(block);

  // Spinning crankshaft
  const crankGroup = new THREE.Group();
  const mainShaft = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.11, 2.55, 16),
    mats.solidGold.clone()
  );
  mainShaft.rotation.z = Math.PI / 2;
  crankGroup.add(mainShaft);
  const flywheel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.56, 0.56, 0.12, 24),
    mats.solidBronze.clone()
  );
  flywheel.rotation.z = Math.PI / 2;
  flywheel.position.x = -1.28;
  addEdgeOverlay(flywheel, mats.wireBright, 18);
  crankGroup.add(flywheel);
  crankGroup.position.y = -0.35;
  tagPart(crankGroup, 'crankshaft', 'Crankshaft');
  root.add(crankGroup);

  // 8 animated pistons arranged in a V-bank
  const pistonsGroup = new THREE.Group();
  const cylindersGroup = new THREE.Group();
  const pistons: Array<{ mesh: THREE.Group; phase: number; side: number; x: number }> = [];

  for (let i = 0; i < 4; i++) {
    const x = -0.78 + i * 0.52;
    for (const side of [-1, 1]) {
      const angle = side * 0.55;
      const sleeve = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.18, 0.95, 16, 1, true),
        mats.glass.clone()
      );
      sleeve.position.set(x, 0.42, side * 0.36);
      sleeve.rotation.x = angle;
      addEdgeOverlay(sleeve, mats.wire, 28);
      cylindersGroup.add(sleeve);

      const piston = new THREE.Group();
      const head = new THREE.Mesh(
        new THREE.CylinderGeometry(0.155, 0.155, 0.18, 16),
        mats.accentAmber.clone()
      );
      piston.add(head);
      const rod = new THREE.Mesh(
        new THREE.CylinderGeometry(0.032, 0.032, 0.55, 8),
        mats.solidGold.clone()
      );
      rod.position.y = -0.32;
      piston.add(rod);
      piston.rotation.x = angle;
      pistonsGroup.add(piston);
      pistons.push({ mesh: piston, phase: i * 1.55 + (side === 1 ? Math.PI : 0), side, x });
    }
  }
  tagPart(pistonsGroup, 'pistons', 'Pistons & Connecting Rods');
  tagPart(cylindersGroup, 'cylinders', 'Cylinder Heads');
  root.add(cylindersGroup);
  root.add(pistonsGroup);

  // Intake manifold along the top V valley
  const intake = new THREE.Mesh(
    new THREE.BoxGeometry(1.92, 0.28, 0.52),
    mats.solidGold.clone()
  );
  intake.position.y = 0.96;
  addEdgeOverlay(intake, mats.wireBright, 15);
  tagPart(intake, 'intake', 'Intake Manifold');
  root.add(intake);

  // Exhaust headers on outer flanks
  const exhaustGroup = new THREE.Group();
  for (const side of [-1, 1]) {
    const collector = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.08, 2.05, 12),
      mats.solidBronze.clone()
    );
    collector.rotation.z = Math.PI / 2;
    collector.position.set(0, 0.28, side * 0.94);
    addEdgeOverlay(collector, mats.wireBright, 20);
    exhaustGroup.add(collector);
  }
  tagPart(exhaustGroup, 'exhaust', 'Exhaust Headers');
  root.add(exhaustGroup);

  return {
    group: root,
    update: (elapsed, delta, audioLevel) => {
      const speed = 3.2 + audioLevel * 4.5;
      crankGroup.rotation.x += delta * speed;
      for (const p of pistons) {
        const stroke = Math.sin(elapsed * speed + p.phase) * 0.22;
        const dirY = Math.cos(0.55) * stroke;
        const dirZ = Math.sin(0.55) * p.side * stroke;
        p.mesh.position.set(p.x, 0.44 + dirY, p.side * 0.36 + dirZ);
      }
    },
    setHighlightedPart: (partKey) => applyPartHighlight(root, partKey),
    dispose: () => mats.dispose(),
  };
}

/** Eiffel Tower landmark silhouette */
function buildEiffelTower(): BuiltHologramModel {
  const root = new THREE.Group();
  const mats = createHologramMaterialSet();

  const baseGroup = new THREE.Group();
  const legOffsets: Array<[number, number]> = [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ];
  for (const [sx, sz] of legOffsets) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(sx * 1.15, 0, sz * 1.15),
      new THREE.Vector3(sx * 0.72, 1.05, sz * 0.72),
      new THREE.Vector3(sx * 0.42, 2.05, sz * 0.42),
      new THREE.Vector3(sx * 0.16, 3.65, sz * 0.16),
    ]);
    const leg = new THREE.Mesh(
      new THREE.TubeGeometry(curve, 24, 0.085, 6, false),
      mats.solidGold.clone()
    );
    addEdgeOverlay(leg, mats.wireBright, 16);
    baseGroup.add(leg);
  }
  const arch = new THREE.Mesh(
    new THREE.TorusGeometry(0.68, 0.055, 8, 28, Math.PI),
    mats.solidBronze.clone()
  );
  arch.position.set(0, 0.08, 0.85);
  baseGroup.add(arch);
  const archBack = arch.clone();
  archBack.position.z = -0.85;
  baseGroup.add(archBack);
  tagPart(baseGroup, 'base', 'Base Pillars & Arches');
  root.add(baseGroup);

  const deck1 = new THREE.Mesh(
    new THREE.BoxGeometry(1.62, 0.16, 1.62),
    mats.accentAmber.clone()
  );
  deck1.position.y = 1.08;
  addEdgeOverlay(deck1, mats.wireBright, 15);
  tagPart(deck1, 'first_deck', 'First Observation Deck');
  root.add(deck1);

  const deck2 = new THREE.Mesh(
    new THREE.BoxGeometry(0.98, 0.14, 0.98),
    mats.accentAmber.clone()
  );
  deck2.position.y = 2.06;
  addEdgeOverlay(deck2, mats.wireBright, 15);
  tagPart(deck2, 'second_deck', 'Second Deck');
  root.add(deck2);

  const shaft = new THREE.Mesh(
    new THREE.CylinderGeometry(0.12, 0.34, 1.62, 4),
    mats.shell.clone()
  );
  shaft.position.y = 2.9;
  shaft.rotation.y = Math.PI / 4;
  addEdgeOverlay(shaft, mats.wireBright, 15);
  tagPart(shaft, 'upper_tower', 'Upper Lattice Shaft');
  root.add(shaft);

  const spireGroup = new THREE.Group();
  const lantern = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.14, 0.24, 12),
    mats.accentAmber.clone()
  );
  lantern.position.y = 3.82;
  spireGroup.add(lantern);
  const needle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.012, 0.045, 0.65, 8),
    mats.solidGold.clone()
  );
  needle.position.y = 4.24;
  spireGroup.add(needle);
  tagPart(spireGroup, 'spire', 'Summit & Spire');
  root.add(spireGroup);

  root.position.y = -2.05;

  return {
    group: root,
    update: (elapsed, _delta, audioLevel) => {
      lantern.material.emissiveIntensity = 0.9 + Math.sin(elapsed * 3) * 0.25 + audioLevel * 0.5;
    },
    setHighlightedPart: (partKey) => applyPartHighlight(root, partKey),
    dispose: () => mats.dispose(),
  };
}

/** Futuristic architectural skyscraper */
function buildBuilding(): BuiltHologramModel {
  const root = new THREE.Group();
  const mats = createHologramMaterialSet();

  const foundation = new THREE.Mesh(
    new THREE.BoxGeometry(2.1, 0.52, 1.55),
    mats.solidBronze.clone()
  );
  foundation.position.y = 0.26;
  addEdgeOverlay(foundation, mats.wireBright, 15);
  tagPart(foundation, 'foundation', 'Podium & Foundation');
  root.add(foundation);

  const core = new THREE.Mesh(
    new THREE.BoxGeometry(0.76, 3.55, 0.68),
    mats.solidGold.clone()
  );
  core.position.y = 2.15;
  addEdgeOverlay(core, mats.wireBright, 15);
  tagPart(core, 'core', 'Structural Core');
  root.add(core);

  const floorsGroup = new THREE.Group();
  for (let i = 0; i < 10; i++) {
    const t = i / 9;
    const w = THREE.MathUtils.lerp(1.55, 0.92, t);
    const d = THREE.MathUtils.lerp(1.18, 0.72, t);
    const plate = new THREE.Mesh(
      new THREE.BoxGeometry(w, 0.08, d),
      mats.shell.clone()
    );
    plate.position.y = 0.72 + i * 0.31;
    addEdgeOverlay(plate, mats.wire, 20);
    floorsGroup.add(plate);
  }
  tagPart(floorsGroup, 'floors', 'Floor Plates');
  root.add(floorsGroup);

  const skyDeck = new THREE.Mesh(
    new THREE.BoxGeometry(1.42, 0.16, 1.05),
    mats.accentAmber.clone()
  );
  skyDeck.position.set(0.18, 3.85, 0);
  addEdgeOverlay(skyDeck, mats.wireBright, 15);
  tagPart(skyDeck, 'sky_deck', 'Sky Deck');
  root.add(skyDeck);

  const spire = new THREE.Mesh(
    new THREE.CylinderGeometry(0.02, 0.09, 0.85, 8),
    mats.solidGold.clone()
  );
  spire.position.y = 4.35;
  tagPart(spire, 'spire', 'Crown & Spire');
  root.add(spire);

  root.position.y = -2.1;

  return {
    group: root,
    update: (_elapsed, _delta, audioLevel) => {
      skyDeck.material.emissiveIntensity = 0.75 + audioLevel * 0.65;
    },
    setHighlightedPart: (partKey) => applyPartHighlight(root, partKey),
    dispose: () => mats.dispose(),
  };
}

/** Educational stylized anatomical human heart with physiological heartbeat pulse */
function buildHeart(): BuiltHologramModel {
  const root = new THREE.Group();
  const mats = createHologramMaterialSet();

  const leftV = new THREE.Mesh(
    new THREE.SphereGeometry(0.76, 28, 24),
    mats.shell.clone()
  );
  leftV.scale.set(0.86, 1.28, 0.82);
  leftV.position.set(0.28, -0.34, 0.04);
  leftV.rotation.z = -0.22;
  addEdgeOverlay(leftV, mats.wireBright, 26);
  tagPart(leftV, 'left_ventricle', 'Left Ventricle');
  root.add(leftV);

  const rightV = new THREE.Mesh(
    new THREE.SphereGeometry(0.68, 24, 22),
    mats.shell.clone()
  );
  rightV.scale.set(0.84, 1.12, 0.78);
  rightV.position.set(-0.32, -0.25, 0.14);
  rightV.rotation.z = 0.28;
  addEdgeOverlay(rightV, mats.wire, 26);
  tagPart(rightV, 'right_ventricle', 'Right Ventricle');
  root.add(rightV);

  const atriaGroup = new THREE.Group();
  const leftA = new THREE.Mesh(
    new THREE.SphereGeometry(0.42, 20, 18),
    mats.solidBronze.clone()
  );
  leftA.position.set(0.48, 0.56, -0.05);
  atriaGroup.add(leftA);
  const rightA = new THREE.Mesh(
    new THREE.SphereGeometry(0.44, 20, 18),
    mats.solidBronze.clone()
  );
  rightA.position.set(-0.46, 0.52, 0.05);
  atriaGroup.add(rightA);
  tagPart(atriaGroup, 'atria', 'Left & Right Atria');
  root.add(atriaGroup);

  // Aortic arch
  const aortaCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.12, 0.5, 0),
    new THREE.Vector3(0.28, 1.25, 0.05),
    new THREE.Vector3(0.05, 1.48, -0.14),
    new THREE.Vector3(-0.18, 1.15, -0.35),
    new THREE.Vector3(-0.18, 0.4, -0.45),
  ]);
  const aorta = new THREE.Mesh(
    new THREE.TubeGeometry(aortaCurve, 28, 0.15, 14, false),
    mats.accentAmber.clone()
  );
  addEdgeOverlay(aorta, mats.wireBright, 26);
  tagPart(aorta, 'aorta', 'Aortic Arch');
  root.add(aorta);

  // Superior vena cava
  const vena = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.16, 0.92, 14),
    mats.solidGold.clone()
  );
  vena.position.set(-0.68, 0.95, -0.04);
  tagPart(vena, 'vena_cava', 'Vena Cava');
  root.add(vena);

  // Pulmonary artery
  const pulmCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.18, 0.35, 0.32),
    new THREE.Vector3(-0.08, 0.92, 0.34),
    new THREE.Vector3(0.55, 1.02, 0.18),
  ]);
  const pulm = new THREE.Mesh(
    new THREE.TubeGeometry(pulmCurve, 20, 0.11, 12, false),
    mats.solidGold.clone()
  );
  tagPart(pulm, 'pulmonary_artery', 'Pulmonary Artery');
  root.add(pulm);

  return {
    group: root,
    update: (elapsed, _delta, audioLevel) => {
      // Physiological lub-dub heartbeat waveform
      const phase = (elapsed * 1.15) % 1;
      const lub = Math.exp(-Math.pow((phase - 0.14) / 0.05, 2));
      const dub = Math.exp(-Math.pow((phase - 0.28) / 0.045, 2)) * 0.55;
      const beat = 1 + (lub + dub) * (0.065 + audioLevel * 0.05);
      root.scale.setScalar(beat);
    },
    setHighlightedPart: (partKey) => applyPartHighlight(root, partKey),
    dispose: () => mats.dispose(),
  };
}

/** Simplified animated turbofan jet engine cutaway for Teaching Mode */
function buildJetEngine(): BuiltHologramModel {
  const root = new THREE.Group();
  const mats = createHologramMaterialSet();

  // Translucent outer nacelle cutaway ring frame
  const nacelle = new THREE.Mesh(
    new THREE.CylinderGeometry(1.08, 0.94, 3.6, 28, 1, true, 0.25, Math.PI * 1.5),
    mats.glass.clone()
  );
  nacelle.rotation.z = Math.PI / 2;
  addEdgeOverlay(nacelle, mats.wire, 26);
  nacelle.userData.ignoreHighlight = true;
  root.add(nacelle);

  // 1. Intake Fan
  const fanGroup = new THREE.Group();
  fanGroup.position.x = -1.35;
  const fanHub = new THREE.Mesh(
    new THREE.ConeGeometry(0.28, 0.52, 16),
    mats.solidGold.clone()
  );
  fanHub.rotation.z = Math.PI / 2;
  fanHub.position.x = -0.18;
  fanGroup.add(fanHub);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const blade = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 0.72, 0.16),
      mats.solidBronze.clone()
    );
    blade.position.set(0, Math.sin(a) * 0.52, Math.cos(a) * 0.52);
    blade.rotation.x = -a;
    blade.rotation.y = 0.35;
    fanGroup.add(blade);
  }
  tagPart(fanGroup, 'intake_fan', 'Intake Fan');
  root.add(fanGroup);

  // 2. Multi-stage Compressor
  const compGroup = new THREE.Group();
  compGroup.position.x = -0.55;
  for (let s = 0; s < 3; s++) {
    const stage = new THREE.Mesh(
      new THREE.CylinderGeometry(0.58 - s * 0.06, 0.62 - s * 0.06, 0.16, 18),
      mats.solidGold.clone()
    );
    stage.rotation.z = Math.PI / 2;
    stage.position.x = (s - 1) * 0.28;
    addEdgeOverlay(stage, mats.wireBright, 22);
    compGroup.add(stage);
  }
  tagPart(compGroup, 'compressor', 'Compressor Stages');
  root.add(compGroup);

  // 3. Combustion Chamber
  const combustorMat = mats.accentAmber.clone();
  const combustor = new THREE.Mesh(
    new THREE.CylinderGeometry(0.46, 0.46, 0.66, 20, 1, false),
    combustorMat
  );
  combustor.rotation.z = Math.PI / 2;
  combustor.position.x = 0.28;
  addEdgeOverlay(combustor, mats.wireBright, 20);
  tagPart(combustor, 'combustor', 'Combustion Chamber');
  root.add(combustor);

  // 4. Turbine Wheel
  const turbineGroup = new THREE.Group();
  turbineGroup.position.x = 0.96;
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const blade = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.56, 0.12),
      mats.solidGold.clone()
    );
    blade.position.set(0, Math.sin(a) * 0.34, Math.cos(a) * 0.34);
    blade.rotation.x = -a;
    blade.rotation.y = -0.4;
    turbineGroup.add(blade);
  }
  const coreShaft = new THREE.Mesh(
    new THREE.CylinderGeometry(0.09, 0.09, 2.55, 12),
    mats.solidBronze.clone()
  );
  coreShaft.rotation.z = Math.PI / 2;
  coreShaft.position.x = -1.1;
  turbineGroup.add(coreShaft);
  tagPart(turbineGroup, 'turbine', 'Turbine Wheel');
  root.add(turbineGroup);

  // 5. Exhaust Nozzle
  const nozzle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.32, 0.56, 0.72, 22, 1, true),
    mats.shell.clone()
  );
  nozzle.rotation.z = Math.PI / 2;
  nozzle.position.x = 1.56;
  addEdgeOverlay(nozzle, mats.wireBright, 18);
  tagPart(nozzle, 'nozzle', 'Exhaust Nozzle');
  root.add(nozzle);

  // Subtle airflow stream beads
  const flowCount = 24;
  const flowPos = new Float32Array(flowCount * 3);
  for (let i = 0; i < flowCount; i++) {
    flowPos[i * 3] = -2.1 + Math.random() * 4.2;
    const a = Math.random() * Math.PI * 2;
    const r = 0.25 + Math.random() * 0.45;
    flowPos[i * 3 + 1] = Math.sin(a) * r;
    flowPos[i * 3 + 2] = Math.cos(a) * r;
  }
  const flowGeo = new THREE.BufferGeometry();
  flowGeo.setAttribute('position', new THREE.BufferAttribute(flowPos, 3));
  const flow = new THREE.Points(
    flowGeo,
    new THREE.PointsMaterial({
      color: 0xffdf99,
      size: 0.055,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  flow.userData.ignoreHighlight = true;
  root.add(flow);

  return {
    group: root,
    update: (elapsed, delta, audioLevel) => {
      fanGroup.rotation.x += delta * 4.5;
      compGroup.rotation.x -= delta * 6.0;
      turbineGroup.rotation.x += delta * 7.5;
      combustorMat.emissiveIntensity = 0.9 + Math.sin(elapsed * 9) * 0.2 + audioLevel * 0.5;

      const attr = flowGeo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < flowCount; i++) {
        let x = attr.getX(i) + delta * 2.8;
        if (x > 2.35) x = -2.1;
        attr.setX(i, x);
      }
      attr.needsUpdate = true;
    },
    setHighlightedPart: (partKey) => applyPartHighlight(root, partKey),
    dispose: () => {
      flowGeo.dispose();
      (flow.material as THREE.Material).dispose();
      mats.dispose();
    },
  };
}

/** Simplified animated DC electric circuit for Teaching Mode */
function buildCircuit(): BuiltHologramModel {
  const root = new THREE.Group();
  const mats = createHologramMaterialSet();

  // Closed rectangular copper/bronze wire loop
  const loopPts = [
    new THREE.Vector3(-1.8, -0.9, 0),
    new THREE.Vector3(-1.8, 0.9, 0),
    new THREE.Vector3(1.8, 0.9, 0),
    new THREE.Vector3(1.8, -0.9, 0),
    new THREE.Vector3(-1.8, -0.9, 0),
  ];
  const wireCurve = new THREE.CatmullRomCurve3(loopPts, false, 'catmullrom', 0.04);
  const wireMesh = new THREE.Mesh(
    new THREE.TubeGeometry(wireCurve, 96, 0.036, 8, false),
    mats.solidBronze.clone()
  );
  wireMesh.userData.ignoreHighlight = true;
  root.add(wireMesh);

  // 1. Battery (left vertical side)
  const batteryGroup = new THREE.Group();
  batteryGroup.position.set(-1.8, 0, 0);
  const cellBody = new THREE.Mesh(
    new THREE.CylinderGeometry(0.28, 0.28, 0.78, 18),
    mats.solidGold.clone()
  );
  addEdgeOverlay(cellBody, mats.wireBright, 20);
  batteryGroup.add(cellBody);
  const cap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.11, 0.14, 14),
    mats.accentAmber.clone()
  );
  cap.position.y = 0.44;
  batteryGroup.add(cap);
  tagPart(batteryGroup, 'battery', 'Power Source (Battery)');
  root.add(batteryGroup);

  // 2. Switch (top-left)
  const switchGroup = new THREE.Group();
  switchGroup.position.set(-0.6, 0.9, 0);
  const swBase = new THREE.Mesh(
    new THREE.BoxGeometry(0.68, 0.12, 0.26),
    mats.solidBronze.clone()
  );
  switchGroup.add(swBase);
  const swLever = new THREE.Mesh(
    new THREE.BoxGeometry(0.56, 0.06, 0.08),
    mats.accentAmber.clone()
  );
  swLever.position.set(0, 0.16, 0);
  swLever.rotation.z = 0.26;
  switchGroup.add(swLever);
  tagPart(switchGroup, 'switch', 'Switch');
  root.add(switchGroup);

  // 3. Resistor (top-right)
  const resistor = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.18, 0.74, 14),
    mats.solidGold.clone()
  );
  resistor.rotation.z = Math.PI / 2;
  resistor.position.set(0.85, 0.9, 0);
  addEdgeOverlay(resistor, mats.wireBright, 20);
  tagPart(resistor, 'resistor', 'Resistor');
  root.add(resistor);

  // 4. Capacitor (right vertical side)
  const capGroup = new THREE.Group();
  capGroup.position.set(1.8, 0, 0);
  const plateTop = new THREE.Mesh(
    new THREE.BoxGeometry(0.54, 0.07, 0.42),
    mats.solidGold.clone()
  );
  plateTop.position.y = 0.14;
  const plateBot = new THREE.Mesh(
    new THREE.BoxGeometry(0.54, 0.07, 0.42),
    mats.solidGold.clone()
  );
  plateBot.position.y = -0.14;
  capGroup.add(plateTop, plateBot);
  tagPart(capGroup, 'capacitor', 'Capacitor');
  root.add(capGroup);

  // 5. LED Load (bottom center)
  const ledGroup = new THREE.Group();
  ledGroup.position.set(0, -0.9, 0);
  const ledMat = mats.accentAmber.clone();
  const ledDome = new THREE.Mesh(new THREE.SphereGeometry(0.28, 18, 16), ledMat);
  ledDome.position.y = 0.14;
  ledGroup.add(ledDome);
  const ledRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.36, 0.025, 8, 28),
    mats.solidGold.clone()
  );
  ledRing.rotation.x = Math.PI / 2;
  ledGroup.add(ledRing);
  tagPart(ledGroup, 'led', 'LED Load');
  root.add(ledGroup);

  // Animated electron flow pulses traveling around the loop
  const chargeBeads: THREE.Mesh[] = [];
  const beadGeo = new THREE.SphereGeometry(0.065, 10, 10);
  const beadMat = new THREE.MeshBasicMaterial({
    color: 0xffe49c,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  for (let i = 0; i < 10; i++) {
    const m = new THREE.Mesh(beadGeo, beadMat);
    m.userData.ignoreHighlight = true;
    root.add(m);
    chargeBeads.push(m);
  }

  return {
    group: root,
    update: (elapsed, _delta, audioLevel) => {
      for (let i = 0; i < chargeBeads.length; i++) {
        const u = (elapsed * 0.22 + i / chargeBeads.length) % 1;
        chargeBeads[i].position.copy(wireCurve.getPointAt(u));
      }
      swLever.rotation.z = 0.04 + Math.sin(elapsed * 0.9) * 0.03;
      ledMat.emissiveIntensity = 0.85 + Math.sin(elapsed * 4) * 0.22 + audioLevel * 0.55;
    },
    setHighlightedPart: (partKey) => applyPartHighlight(root, partKey),
    dispose: () => {
      beadGeo.dispose();
      beadMat.dispose();
      mats.dispose();
    },
  };
}

export function buildHologramModel(subject: HologramSubject): BuiltHologramModel | null {
  switch (subject) {
    case 'solar_system':
      return buildSolarSystem();
    case 'sword':
      return buildSword();
    case 'car':
      return buildCar();
    case 'motorcycle':
      return buildMotorcycle();
    case 'engine':
      return buildEngine();
    case 'jet_engine':
      return buildJetEngine();
    case 'circuit':
      return buildCircuit();
    case 'eiffel_tower':
      return buildEiffelTower();
    case 'building':
      return buildBuilding();
    case 'heart':
      return buildHeart();
    default:
      return null;
  }
}
