import type { DijkstraResult, ExplorationStep, RoadEdge, SectorNode } from '../types/routing';
import type { EdgeCostEvaluator } from './algorithms';

interface QueueItem {
  nodeId: string;
  cost: number;
}

class MinPriorityQueue {
  private heap: QueueItem[] = [];

  get size(): number {
    return this.heap.length;
  }

  push(item: QueueItem): void {
    this.heap.push(item);
    this.bubbleUp(this.heap.length - 1);
  }

  pop(): QueueItem | undefined {
    if (this.heap.length === 0) return undefined;
    const top = this.heap[0];
    const last = this.heap.pop()!;
    if (this.heap.length > 0) {
      this.heap[0] = last;
      this.sinkDown(0);
    }
    return top;
  }

  private bubbleUp(index: number): void {
    while (index > 0) {
      const parent = (index - 1) >> 1;
      if (this.compare(this.heap[index], this.heap[parent]) < 0) {
        [this.heap[index], this.heap[parent]] = [this.heap[parent], this.heap[index]];
        index = parent;
      } else {
        break;
      }
    }
  }

  private sinkDown(index: number): void {
    const length = this.heap.length;
    while (true) {
      let smallest = index;
      const left = index * 2 + 1;
      const right = index * 2 + 2;

      if (left < length && this.compare(this.heap[left], this.heap[smallest]) < 0) {
        smallest = left;
      }
      if (right < length && this.compare(this.heap[right], this.heap[smallest]) < 0) {
        smallest = right;
      }
      if (smallest !== index) {
        [this.heap[index], this.heap[smallest]] = [this.heap[smallest], this.heap[index]];
        index = smallest;
      } else {
        break;
      }
    }
  }

  private compare(a: QueueItem, b: QueueItem): number {
    if (a.cost !== b.cost) return a.cost - b.cost;
    return a.nodeId.localeCompare(b.nodeId);
  }
}

interface AdjacencyEntry {
  neighborId: string;
  edge: RoadEdge;
}

/**
 * Shared Dijkstra shortest-path solver used by SOMSPF, CAAAAAAA, and ATSFYYFD.
 * Records step-by-step exploration frontier order for animated visualization.
 */
export function runDijkstra(
  nodes: SectorNode[],
  edges: RoadEdge[],
  startId: string,
  goalId: string,
  evaluateEdgeCost: EdgeCostEvaluator
): DijkstraResult {
  const t0 = performance.now();

  const adjacency = new Map<string, AdjacencyEntry[]>();
  for (const node of nodes) {
    adjacency.set(node.id, []);
  }
  for (const edge of edges) {
    adjacency.get(edge.from)?.push({ neighborId: edge.to, edge });
    adjacency.get(edge.to)?.push({ neighborId: edge.from, edge });
  }

  const dist = new Map<string, number>();
  const prev = new Map<string, string | null>();
  const visited = new Set<string>();
  const exploredOrder: ExplorationStep[] = [];

  for (const node of nodes) {
    dist.set(node.id, Infinity);
    prev.set(node.id, null);
  }
  dist.set(startId, 0);

  const pq = new MinPriorityQueue();
  pq.push({ nodeId: startId, cost: 0 });

  let evaluations = 0;

  while (pq.size > 0) {
    const current = pq.pop()!;
    if (visited.has(current.nodeId)) continue;

    visited.add(current.nodeId);
    evaluations += 1;

    const neighbors = adjacency.get(current.nodeId) ?? [];
    let relaxedHere = 0;

    if (current.nodeId !== goalId) {
      for (const { neighborId, edge } of neighbors) {
        if (visited.has(neighborId)) continue;
        evaluations += 1;
        const edgeCost = Math.max(0.1, evaluateEdgeCost(edge));
        const candidateCost = current.cost + edgeCost;
        const knownCost = dist.get(neighborId) ?? Infinity;
        if (candidateCost < knownCost) {
          dist.set(neighborId, candidateCost);
          prev.set(neighborId, current.nodeId);
          pq.push({ nodeId: neighborId, cost: candidateCost });
          relaxedHere += 1;
        }
      }
    }

    exploredOrder.push({
      nodeId: current.nodeId,
      fromId: prev.get(current.nodeId) ?? null,
      cost: current.cost,
      relaxedEdges: relaxedHere,
    });

    if (current.nodeId === goalId) {
      break;
    }
  }

  const path: string[] = [];
  let cursor: string | null = goalId;
  const totalCost = dist.get(goalId) ?? Infinity;

  if (Number.isFinite(totalCost)) {
    while (cursor !== null) {
      path.unshift(cursor);
      cursor = prev.get(cursor) ?? null;
    }
  }

  const computeTimeMs = Math.max(0.02, performance.now() - t0);

  return {
    path,
    totalCost,
    exploredOrder,
    evaluations,
    computeTimeMs,
    found: path.length > 0 && path[0] === startId,
  };
}
