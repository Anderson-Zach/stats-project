export type AlgorithmId = 'SOMSPF' | 'CAAAAAAA' | 'ATSFYYFD';

export type AlgorithmStatus = 'Ready' | 'Searching' | 'En Route' | 'Arrived';

export type RunMode = 'simultaneous' | 'single';

export type NodeClickMode = 'destination' | 'start';

export type NodeRole = 'depot' | 'clinic' | 'checkpoint' | 'junction';

export type SurgePhase = 'clear' | 'forming' | 'active' | 'clearing';

export interface SectorNode {
  id: string;
  label: string;
  shortCode: string;
  role: NodeRole;
  x: number;
  y: number;
  sector: string;
}

export interface RoadEdge {
  id: string;
  from: string;
  to: string;
  baseMinutes: number;
  corridor: 'central' | 'north' | 'south' | 'cross';
  hasCheckpoint: boolean;
  /** Current live congestion multiplier (1.0 = free flow) */
  liveMultiplier: number;
  /** Extra live checkpoint queue delay in minutes */
  liveDelayMinutes: number;
  /** Predictive telemetry: expected upcoming surge severity (0..1) */
  predictedSurgeSeverity: number;
  /** Predicted additional minutes if traversed during upcoming surge window */
  predictedDelayMinutes: number;
  /** Current dynamic surge lifecycle phase */
  surgePhase: SurgePhase;
}

export interface ScheduledSurgeEvent {
  id: string;
  edgeId: string;
  /** Simulated minute when predictive telemetry warns of forming surge */
  warnAtMin: number;
  /** Simulated minute when surge becomes actively congested */
  startAtMin: number;
  /** Simulated minute when surge clears */
  endAtMin: number;
  peakMultiplier: number;
  peakDelayMinutes: number;
  label: string;
  triggered?: boolean;
}

export interface ExplorationStep {
  nodeId: string;
  fromId: string | null;
  cost: number;
  relaxedEdges: number;
}

export interface DijkstraResult {
  path: string[];
  totalCost: number;
  exploredOrder: ExplorationStep[];
  evaluations: number;
  computeTimeMs: number;
  found: boolean;
}

export interface AlgorithmMetadata {
  id: AlgorithmId;
  acronym: string;
  fullName: string;
  shortSummary: string;
  color: string;
  colorSoft: string;
  badgeText: string;
}

export interface CourierPosition {
  x: number;
  y: number;
  fromNodeId: string;
  toNodeId: string;
  edgeId: string;
  edgeProgress: number;
}

export interface AlgorithmRunState {
  id: AlgorithmId;
  status: AlgorithmStatus;
  /** Simulated delivery time elapsed (in minutes) */
  simulatedMinutes: number;
  /** Cumulative search evaluations across initial search + reroutes */
  evaluations: number;
  /** Number of dynamic reroutes performed during transit */
  reroutes: number;
  /** Cumulative Dijkstra compute time in ms */
  computeTimeMs: number;
  /** Planned path node IDs from current/start to destination */
  plannedPath: string[];
  /** Full path segments already traversed (node IDs in order) */
  traversedNodes: string[];
  /** Exploration animation steps for initial search */
  explorationSteps: ExplorationStep[];
  /** How many exploration steps have been revealed so far */
  revealedExplorationCount: number;
  /** Node IDs explored (for quick canvas lookup) */
  exploredNodeIds: string[];
  /** Current edge index within plannedPath */
  currentSegmentIndex: number;
  /** Progress along current edge [0..1] */
  segmentProgress: number;
  /** Live courier coordinates & edge info */
  courier: CourierPosition | null;
  /** Timestamp/flash counter for reroute visual indicator */
  lastRerouteAtSimMin: number | null;
  /** Nodes visited during last search for display */
  arrivalNote: string;
}

export interface TelemetryLogEntry {
  id: string;
  simMinute: number;
  type: 'surge-warn' | 'surge-active' | 'surge-clear' | 'reroute' | 'arrived';
  algorithmId?: AlgorithmId;
  message: string;
}
