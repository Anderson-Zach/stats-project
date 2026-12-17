import { Application, Container, Graphics, Rectangle, Text, TextStyle } from 'pixi.js';
import {
  ALGORITHM_METADATA,
  ALGORITHM_ORDER,
  getActualEdgeTraversalMinutes,
} from './algorithms';
import type {
  AlgorithmId,
  AlgorithmRunState,
  RoadEdge,
  RunMode,
  SectorNode,
} from '../types/routing';

export const LOGICAL_WIDTH = 1000;
export const LOGICAL_HEIGHT = 545;

export interface MapRenderState {
  nodes: SectorNode[];
  edges: RoadEdge[];
  startId: string;
  goalId: string;
  runMode: RunMode;
  selectedAlgorithm: AlgorithmId;
  algorithms: Record<AlgorithmId, AlgorithmRunState>;
}

export interface PixiMapCallbacks {
  onSelectNode: (nodeId: string) => void;
  onHoverNode: (nodeId: string | null) => void;
  onHoverEdge: (edgeId: string | null) => void;
}

interface ExploreWave {
  x: number;
  y: number;
  color: number;
  radiusStart: number;
  age: number;
  duration: number;
}

interface RerouteBurst {
  x: number;
  y: number;
  color: number;
  age: number;
  duration: number;
}

interface EdgeBadgeItem {
  container: Container;
  bg: Graphics;
  label: Text;
  lastKey: string;
}

interface NodeVisualItem {
  container: Container;
  beacon: Graphics;
  body: Graphics;
  codeText: Text;
  subLabel: Text;
}

interface CourierVisualItem {
  container: Container;
  glow: Graphics;
  arrow: Graphics;
  badgeText: Text;
  rerouteGroup: Container;
  rerouteBg: Graphics;
  rerouteText: Text;
}

function hexToNum(hex: string): number {
  return parseInt(hex.replace('#', ''), 16);
}

function pointToSegmentDist(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function drawDashedPolyline(
  g: Graphics,
  pts: Array<{ x: number; y: number }>,
  dashLen: number,
  gapLen: number,
  phase: number
): void {
  if (pts.length < 2) return;
  const pattern = dashLen + gapLen;
  let accum = ((-phase % pattern) + pattern) % pattern;

  for (let i = 0; i < pts.length - 1; i += 1) {
    const a = pts[i];
    const b = pts[i + 1];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const segLen = Math.hypot(dx, dy);
    if (segLen < 0.001) continue;

    const ux = dx / segLen;
    const uy = dy / segLen;
    let dist = 0;

    while (dist < segLen) {
      const mod = (accum + dist) % pattern;
      if (mod < dashLen) {
        const take = Math.min(dashLen - mod, segLen - dist);
        if (take > 0.4) {
          g.moveTo(a.x + ux * dist, a.y + uy * dist);
          g.lineTo(a.x + ux * (dist + take), a.y + uy * (dist + take));
        }
        dist += take;
      } else {
        const skip = Math.min(pattern - mod, segLen - dist);
        dist += skip;
      }
    }
    accum = (accum + segLen) % pattern;
  }
}

export class PixiMapRenderer {
  private app: Application | null = null;
  private hostEl: HTMLElement;
  private callbacks: PixiMapCallbacks;
  private resizeObserver: ResizeObserver | null = null;
  private destroyed = false;

  private world = new Container();
  private gridLayer = new Container();
  private roadLayer = new Container();
  private routeLayer = new Container();
  private particleLayer = new Container();
  private edgeBadgeLayer = new Container();
  private nodeLayer = new Container();
  private courierLayer = new Container();

  private gridGraphics = new Graphics();
  private roadGraphics = new Graphics();
  private surgeGraphics = new Graphics();
  private routeGraphics = new Graphics();
  private frontierGraphics = new Graphics();
  private fxGraphics = new Graphics();

  private edgeBadges = new Map<string, EdgeBadgeItem>();
  private nodeVisuals = new Map<string, NodeVisualItem>();
  private courierVisuals = new Map<AlgorithmId, CourierVisualItem>();

  private state: MapRenderState | null = null;
  private nodeMap = new Map<string, SectorNode>();
  private hoveredNodeId: string | null = null;
  private hoveredEdgeId: string | null = null;

  private elapsed = 0;
  private prevExploredCounts: Record<AlgorithmId, number> = {
    SOMSPF: 0,
    CAAAAAAA: 0,
    ATSFYYFD: 0,
  };
  private prevRerouteCounts: Record<AlgorithmId, number> = {
    SOMSPF: 0,
    CAAAAAAA: 0,
    ATSFYYFD: 0,
  };
  private exploreWaves: ExploreWave[] = [];
  private rerouteBursts: RerouteBurst[] = [];

  constructor(hostEl: HTMLElement, callbacks: PixiMapCallbacks) {
    this.hostEl = hostEl;
    this.callbacks = callbacks;
  }

  async init(initialState: MapRenderState): Promise<void> {
    this.state = initialState;
    this.rebuildNodeLookup();

    const width = Math.max(320, this.hostEl.clientWidth || LOGICAL_WIDTH);
    const height = Math.round((width * LOGICAL_HEIGHT) / LOGICAL_WIDTH);

    const app = new Application();
    await app.init({
      width,
      height,
      background: 0x0b1220,
      antialias: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      autoDensity: true,
    });

    if (this.destroyed) {
      app.destroy(true, { children: true });
      return;
    }

    this.app = app;
    app.canvas.style.display = 'block';
    app.canvas.style.width = '100%';
    app.canvas.style.height = 'auto';
    this.hostEl.appendChild(app.canvas);

    this.world.scale.set(width / LOGICAL_WIDTH);
    this.world.eventMode = 'static';
    this.world.hitArea = new Rectangle(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    this.world.addChild(
      this.gridLayer,
      this.roadLayer,
      this.routeLayer,
      this.particleLayer,
      this.edgeBadgeLayer,
      this.nodeLayer,
      this.courierLayer
    );

    this.gridLayer.addChild(this.gridGraphics);
    this.roadLayer.addChild(this.roadGraphics, this.surgeGraphics);
    this.routeLayer.addChild(this.routeGraphics);
    this.particleLayer.addChild(this.frontierGraphics, this.fxGraphics);

    this.drawStaticGrid();
    this.initEdgeBadges();
    this.initNodeVisuals();
    this.initCourierVisuals();

    this.world.on('pointermove', (e) => {
      const pos = e.getLocalPosition(this.world);
      this.updateHoverFromPoint(pos.x, pos.y);
    });
    this.world.on('pointerleave', () => {
      this.setHoveredNode(null);
      this.setHoveredEdge(null);
    });
    this.world.on('pointertap', (e) => {
      const pos = e.getLocalPosition(this.world);
      const hitNode = this.findNodeAt(pos.x, pos.y);
      if (hitNode) {
        this.callbacks.onSelectNode(hitNode.id);
      }
    });

    app.stage.addChild(this.world);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.hostEl);

    app.ticker.add((ticker) => {
      const dt = Math.min(ticker.deltaMS / 1000, 0.05);
      this.renderFrame(dt);
    });

    this.renderFrame(0);
  }

  updateState(nextState: MapRenderState): void {
    const prevState = this.state;
    this.state = nextState;
    if (!prevState || prevState.nodes !== nextState.nodes) {
      this.rebuildNodeLookup();
    }

    // Spawn transient wave effects when exploration steps or reroutes increment
    for (const id of ALGORITHM_ORDER) {
      const st = nextState.algorithms[id];
      const color = hexToNum(ALGORITHM_METADATA[id].color);

      if (st.exploredNodeIds.length < this.prevExploredCounts[id]) {
        this.prevExploredCounts[id] = st.exploredNodeIds.length;
      } else if (st.exploredNodeIds.length > this.prevExploredCounts[id]) {
        for (let i = this.prevExploredCounts[id]; i < st.exploredNodeIds.length; i += 1) {
          const n = this.nodeMap.get(st.exploredNodeIds[i]);
          if (n) {
            this.exploreWaves.push({
              x: n.x,
              y: n.y,
              color,
              radiusStart: this.getExplorationRingRadius(id, nextState.runMode),
              age: 0,
              duration: 0.55,
            });
          }
        }
        this.prevExploredCounts[id] = st.exploredNodeIds.length;
      }

      if (st.reroutes < this.prevRerouteCounts[id]) {
        this.prevRerouteCounts[id] = st.reroutes;
      } else if (st.reroutes > this.prevRerouteCounts[id] && st.courier) {
        this.rerouteBursts.push({
          x: st.courier.x,
          y: st.courier.y,
          color,
          age: 0,
          duration: 0.85,
        });
        this.prevRerouteCounts[id] = st.reroutes;
      }
    }
  }

  destroy(): void {
    this.destroyed = true;
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    if (this.app) {
      this.app.destroy(true, { children: true });
      this.app = null;
    }
    this.edgeBadges.clear();
    this.nodeVisuals.clear();
    this.courierVisuals.clear();
  }

  private handleResize(): void {
    if (!this.app) return;
    const width = Math.max(320, this.hostEl.clientWidth || LOGICAL_WIDTH);
    const height = Math.round((width * LOGICAL_HEIGHT) / LOGICAL_WIDTH);
    this.app.renderer.resize(width, height);
    this.world.scale.set(width / LOGICAL_WIDTH);
  }

  private rebuildNodeLookup(): void {
    this.nodeMap.clear();
    if (!this.state) return;
    for (const n of this.state.nodes) {
      this.nodeMap.set(n.id, n);
    }
  }

  private findNodeAt(x: number, y: number): SectorNode | null {
    if (!this.state) return null;
    let best: SectorNode | null = null;
    let bestDist = 22;
    for (const n of this.state.nodes) {
      const d = Math.hypot(x - n.x, y - n.y);
      if (d <= bestDist) {
        bestDist = d;
        best = n;
      }
    }
    return best;
  }

  private findEdgeAt(x: number, y: number): RoadEdge | null {
    if (!this.state) return null;
    let best: RoadEdge | null = null;
    let bestDist = 11;
    for (const edge of this.state.edges) {
      const a = this.nodeMap.get(edge.from);
      const b = this.nodeMap.get(edge.to);
      if (!a || !b) continue;
      const d = pointToSegmentDist(x, y, a.x, a.y, b.x, b.y);
      if (d <= bestDist) {
        bestDist = d;
        best = edge;
      }
    }
    return best;
  }

  private updateHoverFromPoint(x: number, y: number): void {
    const node = this.findNodeAt(x, y);
    if (node) {
      this.setHoveredNode(node.id);
      this.setHoveredEdge(null);
      this.world.cursor = 'pointer';
      return;
    }
    this.setHoveredNode(null);
    const edge = this.findEdgeAt(x, y);
    this.setHoveredEdge(edge?.id ?? null);
    this.world.cursor = edge ? 'crosshair' : 'default';
  }

  private setHoveredNode(id: string | null): void {
    if (this.hoveredNodeId !== id) {
      this.hoveredNodeId = id;
      this.callbacks.onHoverNode(id);
    }
  }

  private setHoveredEdge(id: string | null): void {
    if (this.hoveredEdgeId !== id) {
      this.hoveredEdgeId = id;
      this.callbacks.onHoverEdge(id);
    }
  }

  private drawStaticGrid(): void {
    const g = this.gridGraphics;
    g.clear();

    // Minor 40px sector grid
    for (let x = 0; x <= LOGICAL_WIDTH; x += 40) {
      g.moveTo(x, 0).lineTo(x, LOGICAL_HEIGHT);
    }
    for (let y = 0; y <= LOGICAL_HEIGHT; y += 40) {
      g.moveTo(0, y).lineTo(LOGICAL_WIDTH, y);
    }
    g.stroke({ width: 1, color: 0x131e33, alpha: 0.75 });

    // Major 120px gridlines + crosshair ticks
    for (let x = 120; x < LOGICAL_WIDTH; x += 120) {
      g.moveTo(x, 0).lineTo(x, LOGICAL_HEIGHT);
    }
    for (let y = 120; y < LOGICAL_HEIGHT; y += 120) {
      g.moveTo(0, y).lineTo(LOGICAL_WIDTH, y);
    }
    g.stroke({ width: 1, color: 0x1a2842, alpha: 0.75 });

    for (let x = 120; x < LOGICAL_WIDTH; x += 120) {
      for (let y = 120; y < LOGICAL_HEIGHT; y += 120) {
        g.moveTo(x - 4, y).lineTo(x + 4, y);
        g.moveTo(x, y - 4).lineTo(x, y + 4);
      }
    }
    g.stroke({ width: 1, color: 0x263859, alpha: 0.9 });

    // Corridor labels
    const labelStyle = new TextStyle({
      fontFamily: 'Inter, -apple-system, sans-serif',
      fontSize: 10,
      fontWeight: '700',
      fill: 0x475569,
      letterSpacing: 1.5,
    });
    const centralStyle = new TextStyle({
      fontFamily: 'Inter, -apple-system, sans-serif',
      fontSize: 10,
      fontWeight: '700',
      fill: 0x64748b,
      letterSpacing: 1.5,
    });

    const northText = new Text({
      text: 'NORTH OUTER ARTERIAL (PREDICTIVE BYPASS)',
      style: labelStyle,
    });
    northText.anchor.set(0.5, 0.5);
    northText.position.set(520, 26);

    const centralText = new Text({
      text: 'CENTRAL CHECKPOINT EXPRESSWAY',
      style: centralStyle,
    });
    centralText.anchor.set(0.5, 0.5);
    centralText.position.set(520, 246);

    const southText = new Text({
      text: 'SOUTH PERIMETER BYPASS',
      style: labelStyle,
    });
    southText.anchor.set(0.5, 0.5);
    southText.position.set(520, 526);

    this.gridLayer.addChild(northText, centralText, southText);

    // Subtle column telemetry ticks
    const tickStyle = new TextStyle({
      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
      fontSize: 8.5,
      fontWeight: '600',
      fill: 0x334155,
    });
    const cols = [
      { x: 78, code: 'S-00' },
      { x: 215, code: 'S-01' },
      { x: 365, code: 'S-02' },
      { x: 520, code: 'S-03' },
      { x: 675, code: 'S-04' },
      { x: 815, code: 'S-05' },
      { x: 930, code: 'S-06' },
    ];
    for (const c of cols) {
      const t = new Text({ text: c.code, style: tickStyle });
      t.anchor.set(0.5, 0);
      t.position.set(c.x, 8);
      this.gridLayer.addChild(t);
    }
  }

  private initEdgeBadges(): void {
    if (!this.state) return;
    const textStyle = new TextStyle({
      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
      fontSize: 9.5,
      fontWeight: '700',
      fill: 0xcbd5e1,
    });

    for (const edge of this.state.edges) {
      const container = new Container();
      const bg = new Graphics();
      const label = new Text({ text: edge.baseMinutes.toFixed(1), style: textStyle.clone() });
      label.anchor.set(0.5, 0.5);
      container.addChild(bg, label);
      this.edgeBadgeLayer.addChild(container);
      this.edgeBadges.set(edge.id, { container, bg, label, lastKey: '' });
    }
  }

  private initNodeVisuals(): void {
    if (!this.state) return;
    const codeStyle = new TextStyle({
      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
      fontSize: 7.5,
      fontWeight: '700',
      fill: 0xf8fafc,
    });
    const subStyle = new TextStyle({
      fontFamily: 'Inter, -apple-system, sans-serif',
      fontSize: 9.5,
      fontWeight: '700',
      fill: 0xcbd5e1,
      letterSpacing: 0.4,
    });

    for (const node of this.state.nodes) {
      const container = new Container();
      container.position.set(node.x, node.y);
      const beacon = new Graphics();
      const body = new Graphics();
      const codeText = new Text({ text: node.shortCode, style: codeStyle });
      codeText.anchor.set(0.5, 0.5);
      const subLabel = new Text({ text: '', style: subStyle.clone() });
      subLabel.anchor.set(0.5, 0);
      subLabel.position.set(0, 20);

      container.addChild(beacon, body, codeText, subLabel);
      this.nodeLayer.addChild(container);
      this.nodeVisuals.set(node.id, { container, beacon, body, codeText, subLabel });
    }
  }

  private initCourierVisuals(): void {
    const letterStyle = new TextStyle({
      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
      fontSize: 9.5,
      fontWeight: '800',
      fill: 0x0b1220,
    });
    const rerouteStyle = new TextStyle({
      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
      fontSize: 7.5,
      fontWeight: '700',
      fill: 0xf8fafc,
      letterSpacing: 0.5,
    });

    for (const id of ALGORITHM_ORDER) {
      const meta = ALGORITHM_METADATA[id];
      const container = new Container();
      const glow = new Graphics();
      const arrow = new Graphics();
      const badgeText = new Text({ text: meta.badgeText, style: letterStyle });
      badgeText.anchor.set(0.5, 0.5);

      const rerouteGroup = new Container();
      rerouteGroup.position.set(0, -21);
      const rerouteBg = new Graphics();
      const rerouteText = new Text({
        text: 'REROUTE',
        style: new TextStyle({
          ...rerouteStyle,
          fill: hexToNum(meta.color),
        }),
      });
      rerouteText.anchor.set(0.5, 0.5);
      rerouteBg
        .roundRect(-27, -7, 54, 14, 2)
        .fill({ color: 0x0f172a, alpha: 0.96 })
        .stroke({ width: 1, color: hexToNum(meta.color) });
      rerouteGroup.addChild(rerouteBg, rerouteText);
      rerouteGroup.visible = false;

      container.addChild(glow, arrow, badgeText, rerouteGroup);
      container.visible = false;
      this.courierLayer.addChild(container);

      this.courierVisuals.set(id, {
        container,
        glow,
        arrow,
        badgeText,
        rerouteGroup,
        rerouteBg,
        rerouteText,
      });
    }
  }

  private getActiveIds(): AlgorithmId[] {
    if (!this.state) return ALGORITHM_ORDER;
    return this.state.runMode === 'simultaneous'
      ? ALGORITHM_ORDER
      : [this.state.selectedAlgorithm];
  }

  private getAlgoOffsetPx(id: AlgorithmId): number {
    if (!this.state || this.state.runMode === 'single') return 0;
    if (id === 'SOMSPF') return -5.5;
    if (id === 'CAAAAAAA') return 0;
    return 5.5;
  }

  private getExplorationRingRadius(id: AlgorithmId, runMode: RunMode): number {
    if (runMode === 'single') return 21;
    if (id === 'SOMSPF') return 19;
    if (id === 'CAAAAAAA') return 24;
    return 29;
  }

  private buildOffsetPathPoints(
    path: string[],
    offsetPx: number
  ): Array<{ x: number; y: number }> {
    const pts: Array<{ x: number; y: number }> = [];
    for (let i = 0; i < path.length; i += 1) {
      const cur = this.nodeMap.get(path[i]);
      if (!cur) continue;
      if (offsetPx === 0) {
        pts.push({ x: cur.x, y: cur.y });
        continue;
      }
      const prev = i > 0 ? this.nodeMap.get(path[i - 1]) : null;
      const next = i < path.length - 1 ? this.nodeMap.get(path[i + 1]) : null;
      let nx = 0;
      let ny = 0;
      if (prev && next) {
        const dx = next.x - prev.x;
        const dy = next.y - prev.y;
        const len = Math.hypot(dx, dy) || 1;
        nx = -dy / len;
        ny = dx / len;
      } else if (next) {
        const dx = next.x - cur.x;
        const dy = next.y - cur.y;
        const len = Math.hypot(dx, dy) || 1;
        nx = -dy / len;
        ny = dx / len;
      } else if (prev) {
        const dx = cur.x - prev.x;
        const dy = cur.y - prev.y;
        const len = Math.hypot(dx, dy) || 1;
        nx = -dy / len;
        ny = dx / len;
      }
      pts.push({ x: cur.x + nx * offsetPx, y: cur.y + ny * offsetPx });
    }
    return pts;
  }

  private renderFrame(dt: number): void {
    this.elapsed += dt;
    if (!this.state) return;

    this.drawRoadsAndSurges();
    this.drawRoutesAndParticles();
    this.drawFrontiersAndWaves(dt);
    this.updateEdgeBadges();
    this.updateNodes();
    this.updateCouriers();
  }

  private drawRoadsAndSurges(): void {
    const state = this.state!;
    const rg = this.roadGraphics;
    const sg = this.surgeGraphics;
    rg.clear();
    sg.clear();

    const pulse = 0.5 + 0.5 * Math.sin(this.elapsed * 4.2);

    // Road casings first
    for (const edge of state.edges) {
      const a = this.nodeMap.get(edge.from);
      const b = this.nodeMap.get(edge.to);
      if (!a || !b) continue;
      const isHovered = this.hoveredEdgeId === edge.id;
      rg.moveTo(a.x, a.y).lineTo(b.x, b.y);
      rg.stroke({
        width: isHovered ? 8.5 : 6.2,
        color: isHovered ? 0x475569 : 0x060a13,
        alpha: isHovered ? 0.65 : 0.9,
        cap: 'round',
      });
    }

    // Roadbed & dynamic surge glow bands
    for (const edge of state.edges) {
      const a = this.nodeMap.get(edge.from);
      const b = this.nodeMap.get(edge.to);
      if (!a || !b) continue;

      let roadColor = 0x2a3950;
      let roadWidth = 2.6;

      if (edge.surgePhase === 'forming') {
        roadColor = 0xd97706;
        roadWidth = 3.0;
        sg.moveTo(a.x, a.y).lineTo(b.x, b.y);
        sg.stroke({
          width: 10 + pulse * 3,
          color: 0xfbbf24,
          alpha: 0.14 + pulse * 0.12,
          cap: 'round',
        });
      } else if (edge.surgePhase === 'active' || edge.surgePhase === 'clearing') {
        const isActive = edge.surgePhase === 'active';
        roadColor = isActive ? 0xef4444 : 0xf97316;
        roadWidth = isActive ? 3.8 : 3.2;

        // Multi-band thermal surge glow
        sg.moveTo(a.x, a.y).lineTo(b.x, b.y);
        sg.stroke({
          width: (isActive ? 15 : 11) + pulse * 4,
          color: roadColor,
          alpha: (isActive ? 0.16 : 0.1) + pulse * 0.1,
          cap: 'round',
        });
        sg.moveTo(a.x, a.y).lineTo(b.x, b.y);
        sg.stroke({
          width: 7.5,
          color: roadColor,
          alpha: 0.25 + pulse * 0.14,
          cap: 'round',
        });
      }

      if (this.hoveredEdgeId === edge.id && edge.surgePhase === 'clear') {
        roadColor = 0x64748b;
      }

      rg.moveTo(a.x, a.y).lineTo(b.x, b.y);
      rg.stroke({
        width: roadWidth,
        color: roadColor,
        alpha: 1,
        cap: 'round',
      });
    }
  }

  private drawRoutesAndParticles(): void {
    const state = this.state!;
    const g = this.routeGraphics;
    g.clear();

    const activeIds = this.getActiveIds();
    const dashPhase = this.elapsed * 34;

    for (const id of activeIds) {
      const alg = state.algorithms[id];
      const color = hexToNum(ALGORITHM_METADATA[id].color);
      const offset = this.getAlgoOffsetPx(id);

      // Remaining planned path (animated marching dashes)
      if (alg.plannedPath.length >= 2) {
        const remainingNodes = alg.plannedPath.slice(alg.currentSegmentIndex);
        if (remainingNodes.length >= 2) {
          const pts = this.buildOffsetPathPoints(remainingNodes, offset);
          drawDashedPolyline(g, pts, 7, 5, dashPhase);
          g.stroke({
            width: 2.5,
            color,
            alpha: 0.48,
            cap: 'round',
            join: 'round',
          });
        }
      }

      // Already traversed path + live active segment
      const traversedNodes =
        alg.plannedPath.length > 0
          ? alg.plannedPath.slice(0, alg.currentSegmentIndex + 1)
          : [];
      const traversedPts =
        traversedNodes.length >= 2 ? this.buildOffsetPathPoints(traversedNodes, offset) : [];

      if (alg.status === 'En Route' && alg.courier) {
        const fromN = this.nodeMap.get(alg.courier.fromNodeId);
        const toN = this.nodeMap.get(alg.courier.toNodeId);
        if (fromN && toN) {
          const dx = toN.x - fromN.x;
          const dy = toN.y - fromN.y;
          const len = Math.hypot(dx, dy) || 1;
          const nx = (-dy / len) * offset;
          const ny = (dx / len) * offset;
          const curPt = { x: alg.courier.x + nx, y: alg.courier.y + ny };
          if (traversedPts.length === 0) {
            traversedPts.push({ x: fromN.x + nx, y: fromN.y + ny });
          }
          traversedPts.push(curPt);
        }
      }

      if (traversedPts.length >= 2) {
        // Outer glow ribbon
        g.moveTo(traversedPts[0].x, traversedPts[0].y);
        for (let i = 1; i < traversedPts.length; i += 1) {
          g.lineTo(traversedPts[i].x, traversedPts[i].y);
        }
        g.stroke({
          width: 8,
          color,
          alpha: 0.18,
          cap: 'round',
          join: 'round',
        });

        // Crisp core line
        g.moveTo(traversedPts[0].x, traversedPts[0].y);
        for (let i = 1; i < traversedPts.length; i += 1) {
          g.lineTo(traversedPts[i].x, traversedPts[i].y);
        }
        g.stroke({
          width: 3.4,
          color,
          alpha: 0.95,
          cap: 'round',
          join: 'round',
        });
      }
    }
  }

  private drawFrontiersAndWaves(dt: number): void {
    const state = this.state!;
    const fg = this.frontierGraphics;
    const fx = this.fxGraphics;
    fg.clear();
    fx.clear();

    const activeIds = this.getActiveIds();

    for (const id of activeIds) {
      const alg = state.algorithms[id];
      const color = hexToNum(ALGORITHM_METADATA[id].color);
      const r = this.getExplorationRingRadius(id, state.runMode);
      const latestId =
        alg.status === 'Searching' && alg.exploredNodeIds.length > 0
          ? alg.exploredNodeIds[alg.exploredNodeIds.length - 1]
          : null;

      // Dim static rings substantially once arrived so completed map stays uncluttered
      const baseAlpha =
        alg.status === 'Arrived' ? 0.12 : alg.status === 'En Route' ? 0.22 : 0.4;

      for (const nodeId of alg.exploredNodeIds) {
        const node = this.nodeMap.get(nodeId);
        if (!node) continue;
        const isHead = latestId === nodeId;
        if (isHead) {
          fg.circle(node.x, node.y, r).stroke({ width: 2.2, color, alpha: 0.92 });
        } else {
          // Draw segmented tactical brackets/dashed ring
          const segments = 12;
          const step = (Math.PI * 2) / segments;
          for (let s = 0; s < segments; s += 2) {
            const a0 = s * step;
            const a1 = a0 + step * 0.9;
            fg.moveTo(node.x + Math.cos(a0) * r, node.y + Math.sin(a0) * r);
            fg.arc(node.x, node.y, r, a0, a1);
          }
          fg.stroke({ width: 1.2, color, alpha: baseAlpha });
        }
      }
    }

    // Transient exploration wave ripples
    for (let i = this.exploreWaves.length - 1; i >= 0; i -= 1) {
      const w = this.exploreWaves[i];
      w.age += dt;
      if (w.age >= w.duration) {
        this.exploreWaves.splice(i, 1);
        continue;
      }
      const p = w.age / w.duration;
      const radius = w.radiusStart + p * 14;
      const alpha = (1 - p) * 0.55;
      fx.circle(w.x, w.y, radius).stroke({ width: 1.8, color: w.color, alpha });
    }

    // Dynamic reroute pulse bursts
    for (let i = this.rerouteBursts.length - 1; i >= 0; i -= 1) {
      const b = this.rerouteBursts[i];
      b.age += dt;
      if (b.age >= b.duration) {
        this.rerouteBursts.splice(i, 1);
        continue;
      }
      const p = b.age / b.duration;
      const radius = 10 + p * 28;
      const alpha = (1 - p) * 0.85;
      fx.circle(b.x, b.y, radius).stroke({ width: 2.4, color: b.color, alpha });
    }
  }

  private updateEdgeBadges(): void {
    const state = this.state!;
    for (const edge of state.edges) {
      const item = this.edgeBadges.get(edge.id);
      const a = this.nodeMap.get(edge.from);
      const b = this.nodeMap.get(edge.to);
      if (!item || !a || !b) continue;

      item.container.position.set((a.x + b.x) / 2, (a.y + b.y) / 2);

      const isActive = edge.surgePhase === 'active';
      const isForming = edge.surgePhase === 'forming';
      const isHovered = this.hoveredEdgeId === edge.id;
      const textStr = isActive
        ? `${getActualEdgeTraversalMinutes(edge).toFixed(1)}m`
        : isForming
          ? `!${edge.baseMinutes.toFixed(1)}`
          : edge.baseMinutes.toFixed(1);

      const key = `${edge.surgePhase}|${isHovered ? 1 : 0}|${textStr}`;
      if (key === item.lastKey) continue;
      item.lastKey = key;

      const w = isActive ? 42 : 30;
      const h = 17;
      const fill = isActive ? 0x7f1d1d : isForming ? 0x451a03 : 0x0f172a;
      const stroke = isActive
        ? 0xf87171
        : isForming
          ? 0xfbbf24
          : isHovered
            ? 0x64748b
            : 0x263449;
      const textColor = isActive ? 0xfecaca : isForming ? 0xfde68a : 0xcbd5e1;

      item.bg.clear();
      item.bg
        .roundRect(-w / 2, -h / 2, w, h, 2)
        .fill({ color: fill, alpha: 0.96 })
        .stroke({ width: 1, color: stroke });

      item.label.text = textStr;
      item.label.style.fill = textColor;
    }
  }

  private updateNodes(): void {
    const state = this.state!;
    const pulse = 0.5 + 0.5 * Math.sin(this.elapsed * 3.0);

    for (const node of state.nodes) {
      const item = this.nodeVisuals.get(node.id);
      if (!item) continue;

      const isStart = node.id === state.startId;
      const isGoal = node.id === state.goalId;
      const isHovered = this.hoveredNodeId === node.id;

      item.beacon.clear();
      if (isStart || isGoal) {
        const beaconColor = isStart ? 0x34d399 : 0xfb7185;
        item.beacon
          .circle(0, 0, 21 + pulse * 2.5)
          .fill({ color: beaconColor, alpha: 0.1 + pulse * 0.06 })
          .stroke({ width: 1.5, color: beaconColor, alpha: 0.75 });
      }

      item.body.clear();
      const fill = isStart
        ? 0x065f46
        : isGoal
          ? 0x881337
          : node.role === 'checkpoint'
            ? 0x172338
            : 0x0f172a;
      const stroke = isStart
        ? 0x34d399
        : isGoal
          ? 0xfb7185
          : isHovered
            ? 0xf8fafc
            : node.role === 'checkpoint'
              ? 0x94a3b8
              : 0x526580;
      const strokeW = isStart || isGoal || isHovered ? 2.2 : 1.6;

      if (node.role === 'depot') {
        item.body
          .roundRect(-15, -15, 30, 30, 4)
          .fill({ color: fill })
          .stroke({ width: strokeW, color: stroke });
      } else if (node.role === 'checkpoint') {
        // Tactical diamond for checkpoint nodes
        const r = 15.5;
        item.body
          .poly([0, -r, r, 0, 0, r, -r, 0])
          .fill({ color: fill })
          .stroke({ width: strokeW, color: stroke });
      } else {
        const r = node.role === 'clinic' ? 15 : 12.5;
        item.body
          .circle(0, 0, r)
          .fill({ color: fill })
          .stroke({ width: strokeW, color: stroke });
      }

      if (isStart) {
        item.subLabel.text = 'START';
        item.subLabel.style.fill = 0x6ee7b7;
      } else if (isGoal) {
        item.subLabel.text = 'DESTINATION';
        item.subLabel.style.fill = 0xfda4af;
      } else if (node.role === 'clinic') {
        item.subLabel.text = node.label;
        item.subLabel.style.fill = 0x94a3b8;
      } else {
        item.subLabel.text = '';
      }
    }
  }

  private updateCouriers(): void {
    const state = this.state!;
    const activeIds = new Set(this.getActiveIds());
    const pulse = 0.5 + 0.5 * Math.sin(this.elapsed * 6.0);

    for (const id of ALGORITHM_ORDER) {
      const item = this.courierVisuals.get(id);
      if (!item) continue;

      const alg = state.algorithms[id];
      const show =
        activeIds.has(id) &&
        (alg.status === 'En Route' || alg.status === 'Arrived') &&
        alg.courier !== null;

      if (!show || !alg.courier) {
        item.container.visible = false;
        continue;
      }

      item.container.visible = true;
      const color = hexToNum(ALGORITHM_METADATA[id].color);
      const offset = this.getAlgoOffsetPx(id);
      const fromNode = this.nodeMap.get(alg.courier.fromNodeId);
      const toNode = this.nodeMap.get(alg.courier.toNodeId);

      let cx = alg.courier.x;
      let cy = alg.courier.y;
      let angle = 0;

      if (fromNode && toNode) {
        const dx = toNode.x - fromNode.x;
        const dy = toNode.y - fromNode.y;
        const len = Math.hypot(dx, dy) || 1;
        angle = Math.atan2(dy, dx);
        if (offset !== 0) {
          cx += (-dy / len) * offset;
          cy += (dx / len) * offset;
        }
      }

      item.container.position.set(cx, cy);

      // Soft outer aura + directional chevron pointer + crisp badge
      item.glow.clear();
      item.glow.circle(0, 0, 14 + pulse * 2).fill({ color, alpha: 0.16 });

      item.arrow.clear();
      if (alg.status === 'En Route') {
        const tipDist = 14.5;
        const baseDist = 9;
        const spread = 0.42;
        item.arrow
          .poly([
            Math.cos(angle) * tipDist,
            Math.sin(angle) * tipDist,
            Math.cos(angle + spread) * baseDist,
            Math.sin(angle + spread) * baseDist,
            Math.cos(angle - spread) * baseDist,
            Math.sin(angle - spread) * baseDist,
          ])
          .fill({ color });
      }

      item.arrow
        .circle(0, 0, 9.5)
        .fill({ color })
        .stroke({ width: 2, color: 0x0b1220 });

      const flashReroute =
        alg.lastRerouteAtSimMin !== null &&
        alg.simulatedMinutes - alg.lastRerouteAtSimMin < 4.5;
      item.rerouteGroup.visible = flashReroute;
    }
  }
}
