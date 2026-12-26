/** The store from straight above, one floor at a time, coloured the way the signs are. */
import type { Game } from '../app/game.ts';
import { DECKS, FURNITURE, footprint } from '../sim/furniture.ts';
import { flooding, POOL, poolRadius } from '../sim/incidents.ts';
import { DOORS, FLIGHTS, flightRect, LANE, LANE_COUNT, laneX, type Level, levelAt, LIFT, RACKS, rackRect, type Rect, STORE, UPPER_FLOORS, WALLS, WAREHOUSE_MAP_BLOCK, ZONES } from '../sim/layout.ts';
import { button, div, flag, span } from './dom.ts';

const PAD = 1.4;
const X0 = STORE.x0 - PAD;
const Z0 = STORE.z0 - PAD;
const W = STORE.x1 - STORE.x0 + PAD * 2;
const H = STORE.z1 - STORE.z0 + PAD * 2;

const INK = 'rgba(255,255,255,.42)';
const FLOOR_NAME: Record<Level, string> = { 1: 'Showroom', 0: 'Ground floor' };

export class Minimap {
  readonly el: HTMLElement;
  private readonly canvas = document.createElement('canvas');
  private readonly plans = [document.createElement('canvas'), document.createElement('canvas')] as const;
  private readonly tabs: readonly { level: Level; el: HTMLElement }[];
  private readonly labels: boolean;
  private width = 0;
  private readonly game: Game;

  /** `labels` for the big one in the corner; the small one on the tablet says which floor instead. */
  constructor(game: Game, go: (x: number, z: number, level: Level) => void, labels = true) {
    this.game = game;
    this.labels = labels;
    this.el = div('map', this.canvas);
    this.canvas.title = 'Click to look there';
    this.canvas.addEventListener('click', (e) => {
      const r = this.canvas.getBoundingClientRect();
      go(X0 + ((e.clientX - r.left) / r.width) * W, Z0 + ((e.clientY - r.top) / r.height) * H, game.rig.showing);
    });
    this.tabs = labels ? [] : ([1, 0] as const).map((level) => ({ level, el: button('', span('', FLOOR_NAME[level]), () => game.rig.show(level), `Show the ${FLOOR_NAME[level].toLowerCase()}`) }));
    if (this.tabs.length) this.el.appendChild(div('storeys', ...this.tabs.map((t) => t.el)));
  }

  private paint(px: number): void {
    const height = Math.round((px * H) / W);
    for (const c of [this.canvas, ...this.plans]) {
      c.width = px;
      c.height = height;
    }
    this.canvas.style.aspectRatio = `${px} / ${height}`;
    this.draw(0, px, height);
    this.draw(1, px, height);
  }

  private draw(level: Level, px: number, height: number): void {
    const g = this.plans[level].getContext('2d') as CanvasRenderingContext2D;
    const k = px / W;
    const box = (r: Rect, pad = 0): [number, number, number, number] => [(r.x0 - X0 + pad) * k, (r.z0 - Z0 + pad) * k, (r.x1 - r.x0 - pad * 2) * k, (r.z1 - r.z0 - pad * 2) * k];
    g.clearRect(0, 0, px, height);
    g.lineWidth = Math.max(0.7, k * 0.13);
    const racks = (): void => {
      g.strokeStyle = INK;
      g.fillStyle = 'rgba(255,255,255,.12)';
      for (const r of RACKS) {
        const [x, y, w, h] = box(rackRect(r), 0.06);
        g.fillRect(x, y, w, h);
        g.strokeRect(x, y, w, h);
        for (let i = 1; i < r.bays; i++) {
          const t = i / r.bays;
          g.beginPath();
          g.moveTo(r.along === 'x' ? x + w * t : x, r.along === 'x' ? y : y + h * t);
          g.lineTo(r.along === 'x' ? x + w * t : x + w, r.along === 'x' ? y + h : y + h * t);
          g.stroke();
        }
      }
    };
    const blocks: { rect: Rect; label: string; color: string }[] = [];
    for (const z of Object.values(ZONES)) if (z.map && z.level === level) blocks.push({ rect: z.rect, ...z.map });
    if (level === 0) {
      blocks.push(WAREHOUSE_MAP_BLOCK);
      g.fillStyle = '#4a5662';
      g.fillRect(...box(STORE));
    } else {
      // From up here the warehouse is a big dark room you can lean out over.
      g.fillStyle = '#222d38';
      g.fillRect(...box(STORE));
      g.globalAlpha = 0.34;
      racks();
      g.globalAlpha = 1;
      g.fillStyle = '#4a5662';
      for (const q of UPPER_FLOORS) g.fillRect(...box(q));
    }
    for (const b of blocks) {
      g.fillStyle = b.color;
      g.globalAlpha = 0.94;
      g.fillRect(...box(b.rect));
    }
    g.globalAlpha = 1;
    if (level === 1) {
      // The two holes in the floor, so the way down reads as a way down.
      g.fillStyle = '#222d38';
      for (const id of ['up', 'down'] as const) {
        const [a, b] = FLIGHTS.filter((f) => f.id.startsWith(id)).map(flightRect);
        g.fillRect(...box({ x0: Math.min(a.x0, b.x0), z0: Math.min(a.z0, b.z0), x1: Math.max(a.x1, b.x1), z1: Math.max(a.z1, b.z1) }));
      }
    } else racks();
    // Furniture in one white pen, like the plan by the entrance.
    g.strokeStyle = INK;
    for (const f of FURNITURE) if (f.level === level) g.strokeRect(...box(footprint(f)));
    g.globalAlpha = 0.5;
    for (const d of DECKS) if (d.level === level) g.strokeRect(...box(d));
    g.globalAlpha = 1;
    if (level === 0) for (let i = 1; i <= LANE_COUNT; i++) g.strokeRect(...box({ x0: laneX(i) + LANE.counterDx - LANE.counterW / 2, x1: laneX(i) + LANE.counterDx + LANE.counterW / 2, z0: LANE.counterZ0, z1: LANE.counterZ1 }));
    // Ways up and down, drawn as treads.
    g.strokeStyle = 'rgba(255,255,255,.8)';
    for (const f of FLIGHTS) {
      const [x, y, w, h] = box(flightRect(f));
      const across = Math.abs(f.head.x - f.foot.x) > Math.abs(f.head.z - f.foot.z);
      const n = 9;
      g.beginPath();
      for (let i = 0; i <= n; i++) {
        g.moveTo(across ? x + (w * i) / n : x, across ? y : y + (h * i) / n);
        g.lineTo(across ? x + (w * i) / n : x + w, across ? y + h : y + (h * i) / n);
      }
      g.stroke();
    }
    const [lx, ly, lw, lh] = box({ x0: LIFT.x0, x1: LIFT.x1, z0: LIFT.z0, z1: LIFT.z1 });
    g.strokeRect(lx, ly, lw, lh);
    g.beginPath();
    g.moveTo(lx, ly);
    g.lineTo(lx + lw, ly + lh);
    g.moveTo(lx + lw, ly);
    g.lineTo(lx, ly + lh);
    g.stroke();
    for (const w of WALLS) {
      if (w.level !== level && !(w.exterior && level === 1)) continue;
      const [x, y, ww, hh] = box(w);
      g.fillStyle = w.finish === 'rail' || w.finish === 'glass' ? 'rgba(190,220,232,.75)' : '#17212c';
      g.fillRect(x - 0.4, y - 0.4, Math.max(1.4, ww + 0.8), Math.max(1.4, hh + 0.8));
    }
    if (level === 0) {
      g.fillStyle = '#eaa92f';
      for (const d of DOORS.dock) g.fillRect((d.x - 1.8 - X0) * k, (STORE.z0 - 0.5 - Z0) * k, 3.6 * k, Math.max(2, 1 * k));
    }
    if (this.labels) this.write(g, blocks, px, k);
  }

  private write(g: CanvasRenderingContext2D, blocks: readonly { rect: Rect; label: string }[], px: number, k: number): void {
    const size = Math.max(8, px * 0.0325);
    g.font = `700 ${size}px 'Schibsted Grotesk Variable', sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (const b of blocks) {
      const words = b.label.split(' ');
      // A tall thin area gets its name written up the side, like the spine of a book.
      const spine = b.rect.z1 - b.rect.z0 > (b.rect.x1 - b.rect.x0) * 1.3 && g.measureText(b.label).width > (b.rect.x1 - b.rect.x0) * k;
      const wide = (spine ? b.rect.z1 - b.rect.z0 : b.rect.x1 - b.rect.x0) * k;
      const lines = !spine && g.measureText(b.label).width > wide - 4 && words.length > 1 ? words : [b.label];
      const [cx, cy] = [((b.rect.x0 + b.rect.x1) / 2 - X0) * k, ((b.rect.z0 + b.rect.z1) / 2 - Z0) * k];
      lines.forEach((line, i) => {
        const y = cy + (i - (lines.length - 1) / 2) * size * 1.08;
        const squeeze = Math.min(1, (wide - 3) / g.measureText(line).width);
        g.save();
        if (spine) {
          g.translate(cx, cy);
          g.rotate(-Math.PI / 2);
        } else g.translate(cx, y);
        g.scale(squeeze, Math.min(1, squeeze * 1.12));
        g.lineWidth = size * 0.3;
        g.lineJoin = 'round';
        g.strokeStyle = 'rgba(14,21,28,.55)';
        g.strokeText(line, 0, 0);
        g.fillStyle = '#fff';
        g.fillText(line, 0, 0);
        g.restore();
      });
    }
  }

  frame(time: number): void {
    const css = this.el.clientWidth;
    if (css === 0) return;
    const px = Math.round(css * Math.min(2, devicePixelRatio || 1));
    if (Math.abs(px - this.width) > 1) {
      this.width = px;
      this.paint(px);
    }
    const g = this.canvas.getContext('2d') as CanvasRenderingContext2D;
    const { session, world, rig } = this.game;
    const s = session.state;
    const level = rig.showing;
    for (const t of this.tabs) flag(t.el, 'on', t.level === level);
    const k = px / W;
    const dot = Math.max(1.5, px * 0.0062);
    g.clearRect(0, 0, px, this.canvas.height);
    g.drawImage(this.plans[level], 0, 0);

    if (level === 0 && s.flood && flooding(s)) {
      const r = poolRadius(s.flood.level) * k;
      g.fillStyle = 'rgba(120,200,255,.55)';
      g.beginPath();
      g.arc((POOL.x - X0) * k, (POOL.z - Z0) * k, r, 0, 7);
      g.fill();
    }
    for (const f of world.crowd.list) {
      if (f.companion || levelAt(f.y) !== level) continue;
      const [x, z] = [f.x + f.dx, f.z + f.dz];
      if (z > STORE.z1 + 1 || z < STORE.z0 - 1) continue;
      g.fillStyle = f.staff ? '#ffd166' : f.mood < 0.34 ? '#ff8f80' : '#ffffff';
      g.globalAlpha = f.staff ? 1 : 0.78;
      g.beginPath();
      g.arc((x - X0) * k, (z - Z0) * k, f.staff ? dot * 1.25 : dot, 0, 7);
      g.fill();
    }
    g.globalAlpha = 1;

    // Trouble, in the one colour nothing else on the map uses. On the other floor it is only a ring.
    const beat = 0.5 + 0.5 * Math.sin(time * 4.4);
    const mark = (x: number, z: number, on: Level): void => {
      const [cx, cy] = [(x - X0) * k, Math.min((z - Z0) * k, this.canvas.height - dot * 4)];
      g.strokeStyle = `rgba(255,84,64,${0.9 - beat * 0.7})`;
      g.lineWidth = dot * 0.7;
      g.beginPath();
      g.arc(cx, cy, dot * (2.2 + beat * 3), 0, 7);
      g.stroke();
      g.fillStyle = '#ff5440';
      g.strokeStyle = on === level ? '#fff' : '#ff5440';
      g.lineWidth = dot * 0.55;
      g.beginPath();
      g.arc(cx, cy, dot * 1.9, 0, 7);
      if (on === level) g.fill();
      g.stroke();
    };
    if (flooding(s)) mark(POOL.x, POOL.z, 0);
    for (const p of s.spills) if (!p.cleaned) mark(p.x, p.z, p.level);
    for (const lane of s.lanes) if (lane.open && lane.longQueue) mark(laneX(lane.id), LANE.headZ, 0);
    if (s.drones && level === 0) {
      const x = (DOORS.dock[s.drones.dock - 1].x - X0) * k;
      g.fillStyle = '#a899f7';
      g.beginPath();
      g.arc(x, dot * 2.4, dot * (1.7 + beat * 0.5), 0, 7);
      g.fill();
    }

    this.way(g, k, level, time);
    this.you(g, k, dot, level === rig.level);
  }

  /** The line you asked to follow. */
  private way(g: CanvasRenderingContext2D, k: number, level: Level, time: number): void {
    const path = this.game.guide?.path;
    if (!path || path.length < 8) return;
    g.strokeStyle = '#f2b43c';
    g.lineWidth = Math.max(1.4, k * 0.5);
    g.setLineDash([k * 1.5, k * 1.1]);
    g.lineDashOffset = -time * k * 2.4;
    g.beginPath();
    let down = false;
    for (let i = 0; i < path.length; i += 4) {
      const here = levelAt(path[i + 1]) === level;
      const [x, y] = [(path[i] - X0) * k, (path[i + 2] - Z0) * k];
      if (here && down) g.lineTo(x, y);
      else if (here) g.moveTo(x, y);
      down = here;
    }
    g.stroke();
    g.setLineDash([]);
  }

  /** You, and what you can see. */
  private you(g: CanvasRenderingContext2D, k: number, dot: number, here: boolean): void {
    const { rig } = this.game;
    g.save();
    g.translate((rig.x - X0) * k, (rig.z - Z0) * k);
    g.rotate(Math.PI - rig.yaw);
    if (here) {
      const cone = g.createRadialGradient(0, 0, 0, 0, 0, dot * 15);
      cone.addColorStop(0, 'rgba(255,226,150,.6)');
      cone.addColorStop(1, 'rgba(255,226,150,0)');
      g.fillStyle = cone;
      g.beginPath();
      g.moveTo(0, 0);
      g.arc(0, 0, dot * 15, -Math.PI / 2 - 0.56, -Math.PI / 2 + 0.56);
      g.fill();
    }
    const a = dot * 3.4;
    g.beginPath();
    g.moveTo(0, -a * 1.12);
    g.lineTo(a * 0.86, a * 0.86);
    g.lineTo(0, a * 0.44);
    g.lineTo(-a * 0.86, a * 0.86);
    g.closePath();
    g.lineJoin = 'round';
    g.globalAlpha = here ? 1 : 0.45;
    g.fillStyle = '#f2b43c';
    g.strokeStyle = '#20180a';
    g.lineWidth = dot * 0.8;
    g.stroke();
    g.fill();
    g.restore();
  }
}
