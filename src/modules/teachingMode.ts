/**
 * Section 13 — Interactive Teaching Mode
 * Step-by-step animated labelled holograms that light up each part in turn
 * with one short spoken line per part. Clearly flags simplified illustrations
 * versus exact real-world models.
 */

import type { HologramSubject } from '../types';

export interface TeachingStep {
  partKey: string;
  label: string;
  line: string;
  isSimplified: boolean;
}

export interface TeachingLesson {
  id: string;
  subject: HologramSubject;
  title: string;
  disclosure: string;
  steps: TeachingStep[];
}

export interface TeachingSessionState {
  lesson: TeachingLesson;
  stepIndex: number;
  paused: boolean;
  waitingForQuestion: boolean;
}

export const TEACHING_LESSONS: Record<string, TeachingLesson> = {
  jet_engine: {
    id: 'jet_engine',
    subject: 'jet_engine',
    title: 'How a Jet Engine Works',
    disclosure: 'Simplified animated turbofan illustration — not an exact CAD blueprint.',
    steps: [
      {
        partKey: 'intake_fan',
        label: 'Intake Fan',
        line: 'First, the spinning front fan pulls in a massive stream of cold air.',
        isSimplified: true,
      },
      {
        partKey: 'compressor',
        label: 'Compressor Stages',
        line: 'Rotating compressor blades squeeze that air tightly, heating it under high pressure.',
        isSimplified: true,
      },
      {
        partKey: 'combustor',
        label: 'Combustion Chamber',
        line: 'Fuel mixes with the compressed air and ignites continuously, expanding rapidly.',
        isSimplified: true,
      },
      {
        partKey: 'turbine',
        label: 'Turbine Wheel',
        line: 'Hot exhaust spins the turbine blades, which drive the front fan and compressor.',
        isSimplified: true,
      },
      {
        partKey: 'nozzle',
        label: 'Exhaust Nozzle',
        line: 'Finally, the narrowed nozzle accelerates the hot gas rearward, pushing the aircraft forward.',
        isSimplified: true,
      },
    ],
  },
  circuit: {
    id: 'circuit',
    subject: 'circuit',
    title: 'How an Electric Circuit Works',
    disclosure: 'Simplified DC circuit illustration — not a real PCB schematic.',
    steps: [
      {
        partKey: 'battery',
        label: 'Power Source (Battery)',
        line: 'The battery creates voltage, pushing electric charge around the closed loop.',
        isSimplified: true,
      },
      {
        partKey: 'switch',
        label: 'Switch',
        line: 'The switch opens or closes the path, controlling whether current can flow.',
        isSimplified: true,
      },
      {
        partKey: 'resistor',
        label: 'Resistor',
        line: 'The resistor limits the current so delicate parts do not overheat.',
        isSimplified: true,
      },
      {
        partKey: 'capacitor',
        label: 'Capacitor',
        line: 'The capacitor stores a small charge briefly to smooth out voltage dips.',
        isSimplified: true,
      },
      {
        partKey: 'led',
        label: 'LED Load',
        line: 'At the LED, electrical energy turns into light before the current returns home.',
        isSimplified: true,
      },
    ],
  },
  engine: {
    id: 'engine',
    subject: 'engine',
    title: 'How a Car Engine Works',
    disclosure: 'Simplified V8 reference schematic — not a manufacturer-specific engine.',
    steps: [
      {
        partKey: 'intake',
        label: 'Intake Manifold',
        line: 'Air enters through the intake manifold and feeds into each cylinder.',
        isSimplified: true,
      },
      {
        partKey: 'pistons',
        label: 'Pistons & Rods',
        line: 'Each piston compresses the fuel-air mix and is driven down by combustion.',
        isSimplified: true,
      },
      {
        partKey: 'crankshaft',
        label: 'Crankshaft',
        line: 'The crankshaft turns that up-and-down motion into smooth spinning torque.',
        isSimplified: true,
      },
      {
        partKey: 'exhaust',
        label: 'Exhaust Headers',
        line: 'Spent gases escape through the exhaust headers to make room for the next cycle.',
        isSimplified: true,
      },
    ],
  },
  heart: {
    id: 'heart',
    subject: 'heart',
    title: 'How the Human Heart Works',
    disclosure: 'Simplified anatomical illustration — educational reference only.',
    steps: [
      {
        partKey: 'vena_cava',
        label: 'Vena Cava',
        line: 'Oxygen-poor blood returns from the body through the vena cava.',
        isSimplified: true,
      },
      {
        partKey: 'atria',
        label: 'Atria',
        line: 'Both upper atria collect incoming blood and guide it into the ventricles.',
        isSimplified: true,
      },
      {
        partKey: 'right_ventricle',
        label: 'Right Ventricle',
        line: 'The right ventricle pumps blood out to the lungs for fresh oxygen.',
        isSimplified: true,
      },
      {
        partKey: 'left_ventricle',
        label: 'Left Ventricle',
        line: 'The muscular left ventricle pushes oxygen-rich blood to the entire body.',
        isSimplified: true,
      },
      {
        partKey: 'aorta',
        label: 'Aortic Arch',
        line: 'That blood exits through the aorta, the body’s largest artery.',
        isSimplified: true,
      },
    ],
  },
  solar_system: {
    id: 'solar_system',
    subject: 'solar_system',
    title: 'How the Solar System Works',
    disclosure: 'Simplified orbital illustration — distances and sizes are not to scale.',
    steps: [
      {
        partKey: 'sun',
        label: 'Sol (Sun)',
        line: 'The Sun holds nearly all the system’s mass, keeping every planet in orbit.',
        isSimplified: true,
      },
      {
        partKey: 'inner_planets',
        label: 'Inner Rocky Planets',
        line: 'Mercury, Venus, Earth, and Mars orbit close in as dense, rocky worlds.',
        isSimplified: true,
      },
      {
        partKey: 'earth',
        label: 'Earth Orbit',
        line: 'Earth sits in the temperate zone where liquid water can survive.',
        isSimplified: true,
      },
      {
        partKey: 'saturn',
        label: 'Saturn & Rings',
        line: 'Saturn is circled by bright rings made mostly of ice and rocky debris.',
        isSimplified: true,
      },
      {
        partKey: 'outer_planets',
        label: 'Outer Giants',
        line: 'Farther out, Jupiter, Uranus, and Neptune form the gas and ice giants.',
        isSimplified: true,
      },
    ],
  },
};

export function resolveTeachingLesson(topic: string): TeachingLesson {
  const q = topic.trim().toLowerCase();
  if (/jet|turbine|turbofan|aircraft engine|plane engine/.test(q)) {
    return TEACHING_LESSONS.jet_engine;
  }
  if (/circuit|electric|resistor|capacitor|led|voltage|current/.test(q)) {
    return TEACHING_LESSONS.circuit;
  }
  if (/heart|blood|cardio|ventricle|aorta/.test(q)) {
    return TEACHING_LESSONS.heart;
  }
  if (/solar|planet|orbit|sun|saturn|galaxy/.test(q)) {
    return TEACHING_LESSONS.solar_system;
  }
  return TEACHING_LESSONS.engine;
}
