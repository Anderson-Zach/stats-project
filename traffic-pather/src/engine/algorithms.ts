import type { AlgorithmId, AlgorithmMetadata, RoadEdge } from '../types/routing';

export const ALGORITHM_ORDER: AlgorithmId[] = ['SOMSPF', 'CAAAAAAA', 'ATSFYYFD'];

export const ALGORITHM_METADATA: Record<AlgorithmId, AlgorithmMetadata> = {
  SOMSPF: {
    id: 'SOMSPF',
    acronym: 'SOMSPF',
    fullName: 'Static-O-Matic Short Path Finder',
    shortSummary: 'Static baseline Dijkstra; ignores live checkpoints and upcoming traffic surges.',
    color: '#f59e0b',
    colorSoft: 'rgba(245, 158, 11, 0.16)',
    badgeText: 'S',
  },
  CAAAAAAA: {
    id: 'CAAAAAAA',
    acronym: 'CAAAAAAA',
    fullName: 'Congestion Aware Avoid And Alleviate Any Awful Arrivals',
    shortSummary: 'Live-aware Dijkstra; detects active checkpoint bottlenecks and dynamically reroutes.',
    color: '#60a5fa',
    colorSoft: 'rgba(96, 165, 250, 0.16)',
    badgeText: 'C',
  },
  ATSFYYFD: {
    id: 'ATSFYYFD',
    acronym: 'ATSFYYFD',
    fullName: 'Avoid the Traffic Surge For You and Your Fellow Drivers',
    shortSummary: 'Predictive + live telemetry Dijkstra; pre-routes around forming surges before impact.',
    color: '#10b981',
    colorSoft: 'rgba(16, 185, 129, 0.16)',
    badgeText: 'A',
  },
};

export type EdgeCostEvaluator = (edge: RoadEdge) => number;

/**
 * All three routing algorithms share the exact same Dijkstra shortest-path solver
 * and differ strictly in their edge-cost awareness function.
 */
export function getEdgeCostEvaluator(algorithmId: AlgorithmId): EdgeCostEvaluator {
  switch (algorithmId) {
    case 'SOMSPF':
      // Static baseline only: blind to live congestion and predictive surges
      return (edge: RoadEdge) => edge.baseMinutes;

    case 'CAAAAAAA':
      // Live congestion + checkpoint queue aware; blind to forming/predicted surges
      return (edge: RoadEdge) =>
        edge.baseMinutes * edge.liveMultiplier + edge.liveDelayMinutes;

    case 'ATSFYYFD':
      // Live congestion + predictive surge telemetry aware
      return (edge: RoadEdge) => {
        const liveCost = edge.baseMinutes * edge.liveMultiplier + edge.liveDelayMinutes;
        const predictiveMultiplier = 1 + edge.predictedSurgeSeverity * 1.45;
        return liveCost * predictiveMultiplier + edge.predictedDelayMinutes * 1.1;
      };
  }
}

/**
 * Computes actual physical traversal time (in simulated minutes) when a courier
 * drives across an edge under its current live road conditions.
 */
export function getActualEdgeTraversalMinutes(edge: RoadEdge): number {
  return edge.baseMinutes * edge.liveMultiplier + edge.liveDelayMinutes;
}
