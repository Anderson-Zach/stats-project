import type { RoadEdge, ScheduledSurgeEvent, SectorNode } from '../types/routing';

export const DEFAULT_START_ID = 'DEPOT';
export const DEFAULT_GOAL_ID = 'CLINIC_E';

/**
 * Deterministic PRNG (Mulberry32) so traffic randomization and surge schedules
 * are reproducible per seed and identical across all 3 algorithms in a run.
 */
export function createSeededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createSectorNodes(): SectorNode[] {
  return [
    // Col 0 - Supply Hub
    { id: 'DEPOT', label: 'Central Supply Depot', shortCode: 'DEPOT', role: 'depot', x: 78, y: 280, sector: 'Sector 0' },

    // Col 1
    { id: 'N1', label: 'North Gate Relay', shortCode: 'N1', role: 'junction', x: 215, y: 112, sector: 'North' },
    { id: 'M1', label: 'Checkpoint Alpha', shortCode: 'CP-A', role: 'checkpoint', x: 215, y: 280, sector: 'Central' },
    { id: 'S1', label: 'South Freight Gate', shortCode: 'S1', role: 'junction', x: 215, y: 448, sector: 'South' },

    // Col 2
    { id: 'N2', label: 'Ridge Arterial W', shortCode: 'N2', role: 'junction', x: 365, y: 92, sector: 'North' },
    { id: 'M2', label: 'Mid-North Hub', shortCode: 'MN-1', role: 'junction', x: 365, y: 196, sector: 'Mid-N' },
    { id: 'C2', label: 'Checkpoint Bravo', shortCode: 'CP-B', role: 'checkpoint', x: 365, y: 280, sector: 'Central' },
    { id: 'MS2', label: 'Mid-South Hub', shortCode: 'MS-1', role: 'junction', x: 365, y: 366, sector: 'Mid-S' },
    { id: 'S2', label: 'Outer South Loop', shortCode: 'S2', role: 'junction', x: 365, y: 468, sector: 'South' },

    // Col 3
    { id: 'N3', label: 'North Medway', shortCode: 'N3', role: 'junction', x: 520, y: 92, sector: 'North' },
    { id: 'M3', label: 'Triage Crossroad', shortCode: 'CP-T', role: 'checkpoint', x: 520, y: 196, sector: 'Mid-N' },
    { id: 'C3', label: 'Checkpoint Charlie', shortCode: 'CP-C', role: 'checkpoint', x: 520, y: 280, sector: 'Central' },
    { id: 'MS3', label: 'Logistics Underpass', shortCode: 'MS-2', role: 'junction', x: 520, y: 366, sector: 'Mid-S' },
    { id: 'S3', label: 'South Ring Road', shortCode: 'S3', role: 'junction', x: 520, y: 468, sector: 'South' },

    // Col 4
    { id: 'N4', label: 'North Approach', shortCode: 'N4', role: 'junction', x: 675, y: 112, sector: 'North' },
    { id: 'M4', label: 'Sector 4 Relay', shortCode: 'MN-2', role: 'junction', x: 675, y: 196, sector: 'Mid-N' },
    { id: 'C4', label: 'Checkpoint Delta', shortCode: 'CP-D', role: 'checkpoint', x: 675, y: 280, sector: 'Central' },
    { id: 'MS4', label: 'South Relay Hub', shortCode: 'MS-3', role: 'junction', x: 675, y: 366, sector: 'Mid-S' },
    { id: 'S4', label: 'Perimeter Bypass', shortCode: 'S4', role: 'junction', x: 675, y: 454, sector: 'South' },

    // Col 5
    { id: 'CLINIC_N', label: 'North Sector Clinic', shortCode: 'CL-N', role: 'clinic', x: 815, y: 112, sector: 'Clinic N' },
    { id: 'M5', label: 'East Express Merge', shortCode: 'E1', role: 'junction', x: 815, y: 205, sector: 'East' },
    { id: 'C5', label: 'Quarantine Gate', shortCode: 'CP-Q', role: 'checkpoint', x: 815, y: 280, sector: 'Central' },
    { id: 'CLINIC_S', label: 'South Sector Clinic', shortCode: 'CL-S', role: 'clinic', x: 815, y: 448, sector: 'Clinic S' },

    // Col 6
    { id: 'CLINIC_E', label: 'Central Sector Clinic', shortCode: 'CL-C', role: 'clinic', x: 930, y: 280, sector: 'Clinic C' },
  ];
}

interface EdgeSeed {
  id: string;
  from: string;
  to: string;
  baseMinutes: number;
  corridor: RoadEdge['corridor'];
  hasCheckpoint: boolean;
}

const BASE_EDGE_SEEDS: EdgeSeed[] = [
  // Central Spine (shortest static baseline: 4.3+4.4+4.5+4.5+4.5+4.3 = 26.5 min)
  { id: 'e-dep-m1', from: 'DEPOT', to: 'M1', baseMinutes: 4.3, corridor: 'central', hasCheckpoint: false },
  { id: 'e-m1-c2', from: 'M1', to: 'C2', baseMinutes: 4.4, corridor: 'central', hasCheckpoint: true },
  { id: 'e-c2-c3', from: 'C2', to: 'C3', baseMinutes: 4.5, corridor: 'central', hasCheckpoint: true },
  { id: 'e-c3-c4', from: 'C3', to: 'C4', baseMinutes: 4.5, corridor: 'central', hasCheckpoint: true },
  { id: 'e-c4-c5', from: 'C4', to: 'C5', baseMinutes: 4.5, corridor: 'central', hasCheckpoint: true },
  { id: 'e-c5-cle', from: 'C5', to: 'CLINIC_E', baseMinutes: 4.3, corridor: 'central', hasCheckpoint: false },

  // North Outer Arterial (~33.5 min total via N1-N2-N3-N4-M5-CLINIC_E)
  { id: 'e-dep-n1', from: 'DEPOT', to: 'N1', baseMinutes: 5.5, corridor: 'north', hasCheckpoint: false },
  { id: 'e-n1-n2', from: 'N1', to: 'N2', baseMinutes: 5.5, corridor: 'north', hasCheckpoint: false },
  { id: 'e-n2-n3', from: 'N2', to: 'N3', baseMinutes: 5.5, corridor: 'north', hasCheckpoint: false },
  { id: 'e-n3-n4', from: 'N3', to: 'N4', baseMinutes: 5.5, corridor: 'north', hasCheckpoint: false },
  { id: 'e-n4-cln', from: 'N4', to: 'CLINIC_N', baseMinutes: 4.8, corridor: 'north', hasCheckpoint: false },
  { id: 'e-n4-m5', from: 'N4', to: 'M5', baseMinutes: 5.8, corridor: 'north', hasCheckpoint: false },
  { id: 'e-cln-cle', from: 'CLINIC_N', to: 'CLINIC_E', baseMinutes: 6.7, corridor: 'north', hasCheckpoint: false },

  // Mid-North Corridor
  { id: 'e-m1-m2', from: 'M1', to: 'M2', baseMinutes: 5.6, corridor: 'north', hasCheckpoint: false },
  { id: 'e-n1-m2', from: 'N1', to: 'M2', baseMinutes: 5.6, corridor: 'cross', hasCheckpoint: false },
  { id: 'e-m2-m3', from: 'M2', to: 'M3', baseMinutes: 5.5, corridor: 'north', hasCheckpoint: true },
  { id: 'e-m3-m4', from: 'M3', to: 'M4', baseMinutes: 5.5, corridor: 'north', hasCheckpoint: true },
  { id: 'e-m4-m5', from: 'M4', to: 'M5', baseMinutes: 5.5, corridor: 'north', hasCheckpoint: false },
  { id: 'e-m5-cle', from: 'M5', to: 'CLINIC_E', baseMinutes: 5.7, corridor: 'north', hasCheckpoint: false },

  // Mid-South Corridor
  { id: 'e-m1-ms2', from: 'M1', to: 'MS2', baseMinutes: 5.7, corridor: 'south', hasCheckpoint: false },
  { id: 'e-s1-ms2', from: 'S1', to: 'MS2', baseMinutes: 5.6, corridor: 'cross', hasCheckpoint: false },
  { id: 'e-ms2-ms3', from: 'MS2', to: 'MS3', baseMinutes: 5.6, corridor: 'south', hasCheckpoint: true },
  { id: 'e-ms3-ms4', from: 'MS3', to: 'MS4', baseMinutes: 5.5, corridor: 'south', hasCheckpoint: false },
  { id: 'e-ms4-c5', from: 'MS4', to: 'C5', baseMinutes: 5.6, corridor: 'south', hasCheckpoint: false },
  { id: 'e-ms4-cls', from: 'MS4', to: 'CLINIC_S', baseMinutes: 5.4, corridor: 'south', hasCheckpoint: false },

  // South Outer Bypass (~33.4 min total)
  { id: 'e-dep-s1', from: 'DEPOT', to: 'S1', baseMinutes: 5.9, corridor: 'south', hasCheckpoint: false },
  { id: 'e-s1-s2', from: 'S1', to: 'S2', baseMinutes: 5.8, corridor: 'south', hasCheckpoint: false },
  { id: 'e-s2-s3', from: 'S2', to: 'S3', baseMinutes: 5.5, corridor: 'south', hasCheckpoint: false },
  { id: 'e-s3-s4', from: 'S3', to: 'S4', baseMinutes: 5.4, corridor: 'south', hasCheckpoint: false },
  { id: 'e-s4-cls', from: 'S4', to: 'CLINIC_S', baseMinutes: 5.2, corridor: 'south', hasCheckpoint: false },
  { id: 'e-cls-cle', from: 'CLINIC_S', to: 'CLINIC_E', baseMinutes: 5.6, corridor: 'south', hasCheckpoint: false },

  // Vertical / Cross Connectors
  { id: 'e-n1-m1', from: 'N1', to: 'M1', baseMinutes: 5.0, corridor: 'cross', hasCheckpoint: false },
  { id: 'e-m1-s1', from: 'M1', to: 'S1', baseMinutes: 5.1, corridor: 'cross', hasCheckpoint: false },
  { id: 'e-n2-m2', from: 'N2', to: 'M2', baseMinutes: 4.3, corridor: 'cross', hasCheckpoint: false },
  { id: 'e-m2-c2', from: 'M2', to: 'C2', baseMinutes: 4.4, corridor: 'cross', hasCheckpoint: false },
  { id: 'e-c2-ms2', from: 'C2', to: 'MS2', baseMinutes: 4.3, corridor: 'cross', hasCheckpoint: false },
  { id: 'e-ms2-s2', from: 'MS2', to: 'S2', baseMinutes: 4.3, corridor: 'cross', hasCheckpoint: false },
  { id: 'e-n3-m3', from: 'N3', to: 'M3', baseMinutes: 4.8, corridor: 'cross', hasCheckpoint: false },
  { id: 'e-m3-c3', from: 'M3', to: 'C3', baseMinutes: 4.6, corridor: 'cross', hasCheckpoint: true },
  { id: 'e-c3-ms3', from: 'C3', to: 'MS3', baseMinutes: 4.7, corridor: 'cross', hasCheckpoint: false },
  { id: 'e-ms3-s3', from: 'MS3', to: 'S3', baseMinutes: 4.8, corridor: 'cross', hasCheckpoint: false },
  { id: 'e-n4-m4', from: 'N4', to: 'M4', baseMinutes: 4.8, corridor: 'cross', hasCheckpoint: false },
  { id: 'e-m4-c4', from: 'M4', to: 'C4', baseMinutes: 4.6, corridor: 'cross', hasCheckpoint: false },
  { id: 'e-c4-ms4', from: 'C4', to: 'MS4', baseMinutes: 4.7, corridor: 'cross', hasCheckpoint: false },
  { id: 'e-ms4-s4', from: 'MS4', to: 'S4', baseMinutes: 4.6, corridor: 'cross', hasCheckpoint: false },
  { id: 'e-cln-m5', from: 'CLINIC_N', to: 'M5', baseMinutes: 4.3, corridor: 'cross', hasCheckpoint: false },
  { id: 'e-m5-c5', from: 'M5', to: 'C5', baseMinutes: 4.5, corridor: 'cross', hasCheckpoint: false },
  { id: 'e-c5-cls', from: 'C5', to: 'CLINIC_S', baseMinutes: 5.3, corridor: 'cross', hasCheckpoint: false },
];

export function createRoadEdges(seed: number, randomizeWeights: boolean): RoadEdge[] {
  const rng = createSeededRng(seed);
  return BASE_EDGE_SEEDS.map((s) => {
    // Keep slight variation while preserving corridor hierarchy
    const jitter = randomizeWeights ? 0.96 + rng() * 0.08 : 1.0;
    const baseMinutes = Math.round(s.baseMinutes * jitter * 10) / 10;
    return {
      ...s,
      baseMinutes,
      liveMultiplier: 1.0,
      liveDelayMinutes: 0,
      predictedSurgeSeverity: 0,
      predictedDelayMinutes: 0,
      surgePhase: 'clear',
    };
  });
}

/**
 * Builds the dynamic checkpoint bottleneck & traffic surge timeline for a run.
 * Using a deterministic seed guarantees all 3 algorithms face identical traffic conditions.
 */
export function createSurgeSchedule(seed: number, randomized: boolean): ScheduledSurgeEvent[] {
  if (!randomized) {
    return [
      {
        id: 'surge-cp-bravo',
        edgeId: 'e-m1-c2',
        warnAtMin: 0,
        startAtMin: 5.6,
        endAtMin: 38,
        peakMultiplier: 1.78,
        peakDelayMinutes: 1.6,
        label: 'Checkpoint Bravo Bottleneck',
      },
      {
        id: 'surge-cp-charlie',
        edgeId: 'e-c2-c3',
        warnAtMin: 0,
        startAtMin: 6.8,
        endAtMin: 42,
        peakMultiplier: 2.35,
        peakDelayMinutes: 3.5,
        label: 'Checkpoint Charlie Surge',
      },
      {
        id: 'surge-cp-delta',
        edgeId: 'e-c3-c4',
        warnAtMin: 1,
        startAtMin: 8.8,
        endAtMin: 46,
        peakMultiplier: 2.3,
        peakDelayMinutes: 3.4,
        label: 'Checkpoint Delta Gridlock',
      },
      {
        id: 'surge-cp-quarantine',
        edgeId: 'e-c4-c5',
        warnAtMin: 2,
        startAtMin: 11,
        endAtMin: 45,
        peakMultiplier: 2.15,
        peakDelayMinutes: 2.9,
        label: 'Quarantine Gate Queue',
      },
      {
        id: 'surge-midnorth-hub',
        edgeId: 'e-m2-m3',
        warnAtMin: 0,
        startAtMin: 13.5,
        endAtMin: 40,
        peakMultiplier: 1.9,
        peakDelayMinutes: 2.2,
        label: 'Mid-North Triage Queue',
      },
      {
        id: 'surge-midnorth-triage',
        edgeId: 'e-m3-m4',
        warnAtMin: 0,
        startAtMin: 15.5,
        endAtMin: 42,
        peakMultiplier: 1.8,
        peakDelayMinutes: 2.0,
        label: 'Sector 4 Checkpoint Surge',
      },
      {
        id: 'surge-midsouth-underpass',
        edgeId: 'e-ms2-ms3',
        warnAtMin: 0,
        startAtMin: 13.0,
        endAtMin: 40,
        peakMultiplier: 1.85,
        peakDelayMinutes: 2.2,
        label: 'Logistics Underpass Bottleneck',
      },
      {
        id: 'surge-midsouth-relay',
        edgeId: 'e-ms3-ms4',
        warnAtMin: 0,
        startAtMin: 16.0,
        endAtMin: 42,
        peakMultiplier: 1.7,
        peakDelayMinutes: 1.8,
        label: 'South Relay Congestion',
      },
    ];
  }

  const rng = createSeededRng(seed + 9173);
  const centralIds = ['e-m1-c2', 'e-c2-c3', 'e-c3-c4', 'e-c4-c5'];
  const midNorthIds = ['e-m2-m3', 'e-m3-m4'];
  const midSouthIds = ['e-ms2-ms3', 'e-ms3-ms4'];

  const events: ScheduledSurgeEvent[] = [];

  // Central corridor gets staggered surges starting right after couriers enter M1->C2
  centralIds.forEach((edgeId, idx) => {
    const isEntry = idx === 0;
    events.push({
      id: `surge-rand-c-${idx}`,
      edgeId,
      warnAtMin: 0,
      startAtMin: 5.4 + idx * 1.9 + rng() * 0.4,
      endAtMin: 40 + rng() * 10,
      peakMultiplier: isEntry ? 1.72 + rng() * 0.12 : 2.24 + rng() * 0.16,
      peakDelayMinutes: isEntry ? 1.45 + rng() * 0.3 : 3.05 + rng() * 0.55,
      label: `Central Checkpoint Surge #${idx + 1}`,
    });
  });

  // Mid-corridors get forming surges warned at t=0 so ATSFYYFD pre-routes around them
  // while CAAAAAAA encounters one mid-run and reroutes dynamically
  [...midNorthIds, ...midSouthIds].forEach((edgeId, idx) => {
    events.push({
      id: `surge-rand-m-${idx}`,
      edgeId,
      warnAtMin: 0,
      startAtMin: 11.0 + (idx % 2) * 2.5 + rng() * 0.8,
      endAtMin: 39 + rng() * 8,
      peakMultiplier: 1.75 + rng() * 0.25,
      peakDelayMinutes: 1.8 + rng() * 0.7,
      label: `Mid-Corridor Checkpoint Bottleneck`,
    });
  });

  return events;
}
