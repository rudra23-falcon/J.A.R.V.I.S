import type { GlobeArc, GlobeTarget } from '../../types';

export interface ModelPartMeta {
  key: string;
  label: string;
}

export interface HologramSubjectSpec {
  title: string;
  subtitle: string;
  defaultCameraDist: number;
  parts: ModelPartMeta[];
}

export const HOLOGRAM_SUBJECT_SPECS: Record<string, HologramSubjectSpec> = {
  core: {
    title: 'JARVIS Neural Core',
    subtitle: 'Primary Holographic Matrix',
    defaultCameraDist: 4.8,
    parts: [],
  },
  earth: {
    title: 'Planet Earth',
    subtitle: 'Global Geospatial Projection',
    defaultCameraDist: 4.6,
    parts: [
      { key: 'globe', label: 'Surface Terrain & Borders' },
      { key: 'atmosphere', label: 'Orbital Grid & Atmosphere' },
      { key: 'beacon', label: 'Target Coordinates' },
    ],
  },
  solar_system: {
    title: 'Solar System',
    subtitle: 'Heliocentric Orbital Simulation',
    defaultCameraDist: 9.2,
    parts: [
      { key: 'sun', label: 'Sol (Sun)' },
      { key: 'inner_planets', label: 'Inner Rocky Planets' },
      { key: 'earth', label: 'Earth Orbit' },
      { key: 'saturn', label: 'Saturn & Rings' },
      { key: 'outer_planets', label: 'Outer Gas Giants' },
    ],
  },
  sword: {
    title: 'Longsword Schematic',
    subtitle: 'Forged Blade Assembly',
    defaultCameraDist: 5.4,
    parts: [
      { key: 'blade', label: 'Double-Edged Blade' },
      { key: 'fuller', label: 'Central Fuller' },
      { key: 'crossguard', label: 'Crossguard' },
      { key: 'grip', label: 'Wrapped Grip' },
      { key: 'pommel', label: 'Counterweight Pommel' },
    ],
  },
  car: {
    title: 'Performance Coupe',
    subtitle: 'Aerodynamic Vehicle Chassis',
    defaultCameraDist: 5.6,
    parts: [
      { key: 'body', label: 'Sculpted Chassis' },
      { key: 'cabin', label: 'Canopy & Glasshouse' },
      { key: 'wheels', label: 'Wheel & Brake Assemblies' },
      { key: 'engine', label: 'Powertrain Bay' },
      { key: 'lights', label: 'Lighting & Aero' },
    ],
  },
  motorcycle: {
    title: 'Sport Motorcycle',
    subtitle: 'Twin-Wheel Chassis Schematic',
    defaultCameraDist: 5.0,
    parts: [
      { key: 'frame', label: 'Trellis Frame & Fork' },
      { key: 'engine', label: 'Engine Block' },
      { key: 'wheels', label: 'Front & Rear Wheels' },
      { key: 'tank', label: 'Fuel Tank & Fairing' },
      { key: 'exhaust', label: 'Exhaust System' },
    ],
  },
  engine: {
    title: 'V8 Internal Combustion Engine',
    subtitle: 'Live Reciprocating Assembly',
    defaultCameraDist: 4.8,
    parts: [
      { key: 'block', label: 'Engine Block' },
      { key: 'pistons', label: 'Pistons & Connecting Rods' },
      { key: 'crankshaft', label: 'Crankshaft' },
      { key: 'cylinders', label: 'Cylinder Heads' },
      { key: 'intake', label: 'Intake Manifold' },
      { key: 'exhaust', label: 'Exhaust Headers' },
    ],
  },
  jet_engine: {
    title: 'Turbofan Jet Engine',
    subtitle: 'Simplified Animated Illustration',
    defaultCameraDist: 5.2,
    parts: [
      { key: 'intake_fan', label: 'Intake Fan' },
      { key: 'compressor', label: 'Compressor Stages' },
      { key: 'combustor', label: 'Combustion Chamber' },
      { key: 'turbine', label: 'Turbine Wheel' },
      { key: 'nozzle', label: 'Exhaust Nozzle' },
    ],
  },
  circuit: {
    title: 'Electric DC Circuit',
    subtitle: 'Simplified Animated Illustration',
    defaultCameraDist: 5.2,
    parts: [
      { key: 'battery', label: 'Power Source (Battery)' },
      { key: 'switch', label: 'Switch' },
      { key: 'resistor', label: 'Resistor' },
      { key: 'capacitor', label: 'Capacitor' },
      { key: 'led', label: 'LED Load' },
    ],
  },
  eiffel_tower: {
    title: 'Eiffel Tower',
    subtitle: 'Champ de Mars, Paris',
    defaultCameraDist: 6.2,
    parts: [
      { key: 'base', label: 'Base Pillars & Arches' },
      { key: 'first_deck', label: 'First Observation Deck' },
      { key: 'second_deck', label: 'Second Deck' },
      { key: 'upper_tower', label: 'Upper Lattice Shaft' },
      { key: 'spire', label: 'Summit & Spire' },
    ],
  },
  building: {
    title: 'Architectural Tower',
    subtitle: 'Structural Elevation Model',
    defaultCameraDist: 6.4,
    parts: [
      { key: 'foundation', label: 'Podium & Foundation' },
      { key: 'core', label: 'Structural Core' },
      { key: 'floors', label: 'Floor Plates' },
      { key: 'sky_deck', label: 'Sky Deck' },
      { key: 'spire', label: 'Crown & Spire' },
    ],
  },
  heart: {
    title: 'Human Heart',
    subtitle: 'Anatomical Cardiovascular Model',
    defaultCameraDist: 4.7,
    parts: [
      { key: 'left_ventricle', label: 'Left Ventricle' },
      { key: 'right_ventricle', label: 'Right Ventricle' },
      { key: 'atria', label: 'Left & Right Atria' },
      { key: 'aorta', label: 'Aortic Arch' },
      { key: 'vena_cava', label: 'Vena Cava' },
      { key: 'pulmonary_artery', label: 'Pulmonary Artery' },
    ],
  },
};

export interface GlobeController {
  focusTarget: (target: GlobeTarget | null) => void;
  setArc: (arc: GlobeArc | null) => void;
  setHighlightedPart: (partKey: string | null) => void;
  update: (elapsed: number, delta: number, audioLevel: number) => void;
}
