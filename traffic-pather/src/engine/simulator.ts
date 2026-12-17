import {
  ALGORITHM_ORDER,
  getActualEdgeTraversalMinutes,
  getEdgeCostEvaluator,
} from './algorithms';
import { runDijkstra } from './dijkstra';
import {
  createRoadEdges,
  createSectorNodes,
  createSeededRng,
  createSurgeSchedule,
  DEFAULT_GOAL_ID,
  DEFAULT_START_ID,
} from './network';
import type {
  AlgorithmId,
  AlgorithmRunState,
  RoadEdge,
  RunMode,
  ScheduledSurgeEvent,
  SectorNode,
  TelemetryLogEntry,
} from '../types/routing';

export interface SimulationWorld {
  nodes: SectorNode[];
  edges: RoadEdge[];
  surgeSchedule: ScheduledSurgeEvent[];
  startId: string;
  goalId: string;
  seed: number;
  randomizedTraffic: boolean;
  runMode: RunMode;
  selectedAlgorithm: AlgorithmId;
  simClockMinutes: number;
  isPlaying: boolean;
  speedMultiplier: number;
  algorithms: Record<AlgorithmId, AlgorithmRunState>;
  telemetryLog: TelemetryLogEntry[];
  manualSurgeCount: number;
}

function createInitialAlgorithmState(id: AlgorithmId): AlgorithmRunState {
  return {
    id,
    status: 'Ready',
    simulatedMinutes: 0,
    evaluations: 0,
    reroutes: 0,
    computeTimeMs: 0,
    plannedPath: [],
    traversedNodes: [],
    explorationSteps: [],
    revealedExplorationCount: 0,
    exploredNodeIds: [],
    currentSegmentIndex: 0,
    segmentProgress: 0,
    courier: null,
    lastRerouteAtSimMin: null,
    arrivalNote: '',
  };
}

export function createInitialWorld(options?: {
  seed?: number;
  randomizedTraffic?: boolean;
  startId?: string;
  goalId?: string;
  runMode?: RunMode;
  selectedAlgorithm?: AlgorithmId;
  speedMultiplier?: number;
}): SimulationWorld {
  const seed = options?.seed ?? 2119;
  const randomizedTraffic = options?.randomizedTraffic ?? false;
  const nodes = createSectorNodes();
  const edges = createRoadEdges(seed, randomizedTraffic);
  const surgeSchedule = createSurgeSchedule(seed, randomizedTraffic);

  const world: SimulationWorld = {
    nodes,
    edges,
    surgeSchedule,
    startId: options?.startId ?? DEFAULT_START_ID,
    goalId: options?.goalId ?? DEFAULT_GOAL_ID,
    seed,
    randomizedTraffic,
    runMode: options?.runMode ?? 'simultaneous',
    selectedAlgorithm: options?.selectedAlgorithm ?? 'ATSFYYFD',
    simClockMinutes: 0,
    isPlaying: false,
    speedMultiplier: options?.speedMultiplier ?? 1.0,
    algorithms: {
      SOMSPF: createInitialAlgorithmState('SOMSPF'),
      CAAAAAAA: createInitialAlgorithmState('CAAAAAAA'),
      ATSFYYFD: createInitialAlgorithmState('ATSFYYFD'),
    },
    telemetryLog: [],
    manualSurgeCount: 0,
  };

  syncEdgeConditionsAtTime(world, 0, false);
  return world;
}

export function getActiveAlgorithmIds(world: SimulationWorld): AlgorithmId[] {
  return world.runMode === 'simultaneous'
    ? ALGORITHM_ORDER
    : [world.selectedAlgorithm];
}

export function findEdgeBetween(
  edges: RoadEdge[],
  a: string,
  b: string
): RoadEdge | undefined {
  return edges.find(
    (e) => (e.from === a && e.to === b) || (e.from === b && e.to === a)
  );
}

function getNodeById(nodes: SectorNode[], id: string): SectorNode | undefined {
  return nodes.find((n) => n.id === id);
}

function appendLog(
  world: SimulationWorld,
  entry: Omit<TelemetryLogEntry, 'id'>
): void {
  world.telemetryLog.unshift({
    ...entry,
    id: `log-${world.telemetryLog.length + 1}-${Math.round(entry.simMinute * 10)}`,
  });
  if (world.telemetryLog.length > 24) {
    world.telemetryLog.length = 24;
  }
}

/**
 * Updates live multipliers, checkpoint queue delays, and predictive surge telemetry
 * for every edge based on the current simulation clock.
 */
export function syncEdgeConditionsAtTime(
  world: SimulationWorld,
  simMinutes: number,
  emitLogs = true
): boolean {
  let activeConditionsChanged = false;

  for (const edge of world.edges) {
    const prevMult = edge.liveMultiplier;
    const prevPhase = edge.surgePhase;

    let liveMult = 1.0;
    let liveDelay = 0;
    let predSeverity = 0;
    let predDelay = 0;
    let phase: RoadEdge['surgePhase'] = 'clear';

    for (const ev of world.surgeSchedule) {
      if (ev.edgeId !== edge.id) continue;

      if (simMinutes >= ev.startAtMin && simMinutes < ev.endAtMin) {
        // Ramp smoothly into peak and taper slightly near clearing
        const duration = Math.max(1, ev.endAtMin - ev.startAtMin);
        const progress = (simMinutes - ev.startAtMin) / duration;
        const ramp =
          progress < 0.18
            ? 0.55 + (progress / 0.18) * 0.45
            : progress > 0.8
              ? 1 - ((progress - 0.8) / 0.2) * 0.35
              : 1.0;

        const evMult = 1 + (ev.peakMultiplier - 1) * ramp;
        const evDelay = ev.peakDelayMinutes * ramp;
        if (evMult > liveMult) liveMult = evMult;
        if (evDelay > liveDelay) liveDelay = evDelay;
        phase = progress > 0.8 ? 'clearing' : 'active';

        if (emitLogs && !ev.triggered) {
          ev.triggered = true;
          appendLog(world, {
            simMinute: simMinutes,
            type: 'surge-active',
            message: `${ev.label} active (${liveMult.toFixed(1)}x travel time)`,
          });
        }
      } else if (simMinutes >= ev.warnAtMin && simMinutes < ev.startAtMin) {
        const lead = Math.max(0.5, ev.startAtMin - ev.warnAtMin);
        const urgency = Math.min(1, 0.45 + 0.55 * ((simMinutes - ev.warnAtMin) / lead));
        predSeverity = Math.max(predSeverity, urgency);
        predDelay = Math.max(predDelay, ev.peakDelayMinutes * urgency);
        if (phase === 'clear') {
          phase = 'forming';
        }
      }
    }

    edge.liveMultiplier = Math.round(liveMult * 100) / 100;
    edge.liveDelayMinutes = Math.round(liveDelay * 100) / 100;
    edge.predictedSurgeSeverity = Math.round(predSeverity * 100) / 100;
    edge.predictedDelayMinutes = Math.round(predDelay * 100) / 100;
    edge.surgePhase = phase;

    if (
      Math.abs(edge.liveMultiplier - prevMult) >= 0.15 ||
      (prevPhase !== phase && (phase === 'active' || phase === 'clear'))
    ) {
      activeConditionsChanged = true;
    }
  }

  return activeConditionsChanged;
}

/**
 * Starts the routing run from Ready state: runs initial Dijkstra search for all active algorithms
 * and prepares step-by-step node exploration animation.
 */
export function startSimulationRun(world: SimulationWorld): void {
  world.simClockMinutes = 0;
  world.telemetryLog = [];
  for (const ev of world.surgeSchedule) {
    ev.triggered = false;
  }
  syncEdgeConditionsAtTime(world, 0, false);

  const activeIds = getActiveAlgorithmIds(world);

  for (const id of ALGORITHM_ORDER) {
    const state = createInitialAlgorithmState(id);
    world.algorithms[id] = state;

    if (!activeIds.includes(id)) {
      continue;
    }

    const result = runDijkstra(
      world.nodes,
      world.edges,
      world.startId,
      world.goalId,
      getEdgeCostEvaluator(id)
    );

    state.status = 'Searching';
    state.evaluations = result.evaluations;
    state.computeTimeMs = result.computeTimeMs;
    state.plannedPath = result.path;
    state.traversedNodes = result.path.length > 0 ? [result.path[0]] : [];
    state.explorationSteps = result.exploredOrder;
    state.revealedExplorationCount = 0;
    state.exploredNodeIds = [];
    state.currentSegmentIndex = 0;
    state.segmentProgress = 0;

    const startNode = getNodeById(world.nodes, world.startId);
    if (startNode && result.path.length > 1) {
      const nextNodeId = result.path[1];
      const edge = findEdgeBetween(world.edges, startNode.id, nextNodeId);
      state.courier = {
        x: startNode.x,
        y: startNode.y,
        fromNodeId: startNode.id,
        toNodeId: nextNodeId,
        edgeId: edge?.id ?? '',
        edgeProgress: 0,
      };
    }
  }

  appendLog(world, {
    simMinute: 0,
    type: 'surge-warn',
    message: `Telemetry online: ${
      world.edges.filter((e) => e.surgePhase === 'forming').length
    } corridors flagged for forming surges.`,
  });

  world.isPlaying = true;
}

/**
 * Checks whether an algorithm should dynamically reroute from a given junction node
 * and updates its planned path using the shared Dijkstra solver.
 */
function maybeDynamicReroute(
  world: SimulationWorld,
  state: AlgorithmRunState,
  currentNodeId: string,
  reasonLabel: string
): void {
  if (state.id === 'SOMSPF') return;
  if (currentNodeId === world.goalId) return;

  const remainingOld = state.plannedPath.slice(state.currentSegmentIndex);
  if (remainingOld.length <= 1) return;

  const rerouteResult = runDijkstra(
    world.nodes,
    world.edges,
    currentNodeId,
    world.goalId,
    getEdgeCostEvaluator(state.id)
  );

  state.evaluations += rerouteResult.evaluations;
  state.computeTimeMs += rerouteResult.computeTimeMs;

  if (!rerouteResult.found || rerouteResult.path.length < 2) return;

  const oldNext = remainingOld[1];
  const newNext = rerouteResult.path[1];

  // Check if path meaningfully diverges
  const pathChanged =
    rerouteResult.path.length !== remainingOld.length ||
    rerouteResult.path.some((n, idx) => remainingOld[idx] !== n);

  if (pathChanged && (newNext !== oldNext || rerouteResult.path.join(',') !== remainingOld.join(','))) {
    const prefix = state.plannedPath.slice(0, state.currentSegmentIndex);
    state.plannedPath = [...prefix, ...rerouteResult.path];
    state.reroutes += 1;
    state.lastRerouteAtSimMin = state.simulatedMinutes;

    const toNode = getNodeById(world.nodes, newNext);
    appendLog(world, {
      simMinute: state.simulatedMinutes,
      type: 'reroute',
      algorithmId: state.id,
      message: `${state.id} rerouted via ${toNode?.shortCode ?? newNext} (${reasonLabel})`,
    });
  }
}

/**
 * Advances the simulation by realDeltaSeconds * speedMultiplier.
 * Returns true when all active algorithms have arrived at Destination.
 */
export function stepSimulation(
  world: SimulationWorld,
  realDeltaSeconds: number
): boolean {
  if (!world.isPlaying) return false;

  const clampedRealDt = Math.min(realDeltaSeconds, 0.1);
  const activeIds = getActiveAlgorithmIds(world);

  // Phase 1: Advance step-by-step search exploration for any algorithm still Searching
  let anyStillSearching = false;
  const searchStepsToReveal = Math.max(
    1,
    Math.round(clampedRealDt * 13 * world.speedMultiplier)
  );

  for (const id of activeIds) {
    const state = world.algorithms[id];
    if (state.status !== 'Searching') continue;

    anyStillSearching = true;
    const nextCount = Math.min(
      state.explorationSteps.length,
      state.revealedExplorationCount + searchStepsToReveal
    );
    state.revealedExplorationCount = nextCount;
    state.exploredNodeIds = state.explorationSteps
      .slice(0, nextCount)
      .map((s) => s.nodeId);

    if (nextCount >= state.explorationSteps.length) {
      if (state.plannedPath.length <= 1) {
        state.status = 'Arrived';
        state.arrivalNote = 'Already at destination';
      } else {
        state.status = 'En Route';
      }
    }
  }

  // Wait until all active search waves finish so couriers depart synchronously at t=0
  if (anyStillSearching) {
    return false;
  }

  // Phase 2: Advance simulated transit clock (1x = 5.5 sim minutes per real second)
  const simDt = clampedRealDt * 5.5 * world.speedMultiplier;
  world.simClockMinutes += simDt;

  const conditionsChanged = syncEdgeConditionsAtTime(
    world,
    world.simClockMinutes,
    true
  );

  let allArrived = true;

  for (const id of activeIds) {
    const state = world.algorithms[id];
    if (state.status !== 'En Route') {
      if (state.status !== 'Arrived') allArrived = false;
      continue;
    }

    allArrived = false;
    let remainingDt = simDt;

    // If a new surge just activated mid-edge, check at next node arrival (or proactively if ATSFYYFD)
    while (remainingDt > 0 && state.status === 'En Route') {
      const fromId = state.plannedPath[state.currentSegmentIndex];
      const toId = state.plannedPath[state.currentSegmentIndex + 1];

      if (!fromId || !toId) {
        state.status = 'Arrived';
        break;
      }

      const edge = findEdgeBetween(world.edges, fromId, toId);
      if (!edge) {
        state.status = 'Arrived';
        break;
      }

      const edgeDurationMin = Math.max(0.5, getActualEdgeTraversalMinutes(edge));
      const remainingProgress = 1 - state.segmentProgress;
      const timeNeededToFinishEdge = remainingProgress * edgeDurationMin;

      if (remainingDt >= timeNeededToFinishEdge) {
        // Complete current edge and arrive at `toId`
        remainingDt -= timeNeededToFinishEdge;
        state.simulatedMinutes += timeNeededToFinishEdge;
        state.currentSegmentIndex += 1;
        state.segmentProgress = 0;

        if (!state.traversedNodes.includes(toId)) {
          state.traversedNodes.push(toId);
        }

        if (toId === world.goalId || state.currentSegmentIndex >= state.plannedPath.length - 1) {
          state.status = 'Arrived';
          const goalNode = getNodeById(world.nodes, world.goalId);
          if (goalNode) {
            state.courier = {
              x: goalNode.x,
              y: goalNode.y,
              fromNodeId: fromId,
              toNodeId: toId,
              edgeId: edge.id,
              edgeProgress: 1,
            };
          }
          appendLog(world, {
            simMinute: state.simulatedMinutes,
            type: 'arrived',
            algorithmId: state.id,
            message: `${state.id} arrived in ${state.simulatedMinutes.toFixed(1)} min (${state.reroutes} reroutes)`,
          });
          break;
        }

        // At intermediate node: check dynamic rerouting for CAAAAAAA / ATSFYYFD
        if (state.id === 'CAAAAAAA') {
          const upcomingPath = state.plannedPath.slice(state.currentSegmentIndex);
          const hasLiveBottleneckAhead = upcomingPath.some((nodeId, idx) => {
            if (idx === upcomingPath.length - 1) return false;
            const nextEdge = findEdgeBetween(world.edges, nodeId, upcomingPath[idx + 1]);
            return nextEdge ? nextEdge.liveMultiplier > 1.25 : false;
          });
          if (hasLiveBottleneckAhead || conditionsChanged) {
            maybeDynamicReroute(world, state, toId, 'active checkpoint surge');
          }
        } else if (state.id === 'ATSFYYFD') {
          const upcomingPath = state.plannedPath.slice(state.currentSegmentIndex);
          const hasPredictedOrLiveAhead = upcomingPath.some((nodeId, idx) => {
            if (idx === upcomingPath.length - 1) return false;
            const nextEdge = findEdgeBetween(world.edges, nodeId, upcomingPath[idx + 1]);
            return nextEdge
              ? nextEdge.liveMultiplier > 1.15 || nextEdge.predictedSurgeSeverity > 0.35
              : false;
          });
          if (hasPredictedOrLiveAhead || conditionsChanged) {
            maybeDynamicReroute(world, state, toId, 'predictive telemetry');
          }
        }
      } else {
        // Advance smoothly partway along current edge
        const progressDelta = remainingDt / edgeDurationMin;
        state.segmentProgress = Math.min(1, state.segmentProgress + progressDelta);
        state.simulatedMinutes += remainingDt;
        remainingDt = 0;
      }

      // Update courier coordinates
      if (state.status === 'En Route') {
        const curFrom = state.plannedPath[state.currentSegmentIndex];
        const curTo = state.plannedPath[state.currentSegmentIndex + 1];
        const nFrom = getNodeById(world.nodes, curFrom);
        const nTo = getNodeById(world.nodes, curTo);
        const curEdge = findEdgeBetween(world.edges, curFrom, curTo);
        if (nFrom && nTo) {
          state.courier = {
            x: nFrom.x + (nTo.x - nFrom.x) * state.segmentProgress,
            y: nFrom.y + (nTo.y - nFrom.y) * state.segmentProgress,
            fromNodeId: curFrom,
            toNodeId: curTo,
            edgeId: curEdge?.id ?? '',
            edgeProgress: state.segmentProgress,
          };
        }
      }
    }

    if (state.status !== 'Arrived') {
      allArrived = false;
    }
  }

  if (allArrived) {
    world.isPlaying = false;
  }

  return allArrived;
}

/**
 * Injects an immediate dynamic checkpoint bottleneck surge onto 2 active/upcoming corridors
 * (preferring edges currently ahead of couriers so the user sees immediate reroute reactions).
 */
export function triggerManualCheckpointSurge(world: SimulationWorld): string {
  world.manualSurgeCount += 1;
  const rng = createSeededRng(world.seed + world.manualSurgeCount * 3571);

  const candidateEdges: RoadEdge[] = [];

  // Prioritize upcoming edges along active algorithms' remaining paths
  for (const id of getActiveAlgorithmIds(world)) {
    const state = world.algorithms[id];
    if (state.status === 'En Route' && state.plannedPath.length > 1) {
      const upcoming = state.plannedPath.slice(state.currentSegmentIndex + 1);
      for (let i = 0; i < upcoming.length - 1; i += 1) {
        const e = findEdgeBetween(world.edges, upcoming[i], upcoming[i + 1]);
        if (e && e.surgePhase !== 'active' && !candidateEdges.includes(e)) {
          candidateEdges.push(e);
        }
      }
    }
  }

  // Fallback to checkpoint or central/mid edges if idle
  if (candidateEdges.length < 2) {
    const pool = world.edges.filter(
      (e) =>
        e.surgePhase !== 'active' &&
        (e.hasCheckpoint || e.corridor === 'central' || e.corridor === 'north' || e.corridor === 'south')
    );
    pool.sort(() => rng() - 0.5);
    for (const e of pool) {
      if (!candidateEdges.includes(e)) candidateEdges.push(e);
      if (candidateEdges.length >= 3) break;
    }
  }

  const chosen = candidateEdges.slice(0, 2);
  const now = world.simClockMinutes;

  for (const edge of chosen) {
    world.surgeSchedule.push({
      id: `manual-surge-${world.manualSurgeCount}-${edge.id}`,
      edgeId: edge.id,
      warnAtMin: Math.max(0, now - 1),
      startAtMin: now,
      endAtMin: now + 26,
      peakMultiplier: 2.05,
      peakDelayMinutes: 2.6,
      label: `Manual Checkpoint Surge (${edge.from}↔${edge.to})`,
      triggered: false,
    });
  }

  syncEdgeConditionsAtTime(world, now, true);

  // Immediately evaluate dynamic reroute at next node or proactively if stationary
  for (const id of getActiveAlgorithmIds(world)) {
    const state = world.algorithms[id];
    if (state.status === 'En Route' && id !== 'SOMSPF') {
      const nextNodeId = state.plannedPath[state.currentSegmentIndex + 1];
      if (nextNodeId && nextNodeId !== world.goalId) {
        // Check if current edge wasn't hit yet or if remaining path after nextNodeId is hit
        const remainingFromNext = state.plannedPath.slice(state.currentSegmentIndex + 1);
        const impacted = remainingFromNext.some((n, i) => {
          if (i === remainingFromNext.length - 1) return false;
          const e = findEdgeBetween(world.edges, n, remainingFromNext[i + 1]);
          return e ? chosen.some((c) => c.id === e.id) : false;
        });
        if (impacted) {
          // Reroute smoothly from the next node the courier reaches
          const res = runDijkstra(
            world.nodes,
            world.edges,
            nextNodeId,
            world.goalId,
            getEdgeCostEvaluator(id)
          );
          state.evaluations += res.evaluations;
          state.computeTimeMs += res.computeTimeMs;
          if (res.found && res.path.length > 1) {
            const oldRest = state.plannedPath.slice(state.currentSegmentIndex + 1);
            if (res.path.join(',') !== oldRest.join(',')) {
              state.plannedPath = [
                ...state.plannedPath.slice(0, state.currentSegmentIndex + 1),
                ...res.path,
              ];
              state.reroutes += 1;
              state.lastRerouteAtSimMin = state.simulatedMinutes;
              appendLog(world, {
                simMinute: state.simulatedMinutes,
                type: 'reroute',
                algorithmId: id,
                message: `${id} bypassed manual checkpoint surge via ${res.path[1]}`,
              });
            }
          }
        }
      }
    }
  }

  return chosen.map((e) => `${e.from}↔${e.to}`).join(', ');
}
