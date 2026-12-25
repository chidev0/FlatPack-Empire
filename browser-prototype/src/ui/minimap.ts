/** The store from straight above, coloured the way the signs are. */
import type { Game } from '../app/game.ts';
import { flooding, POOL, poolRadius } from '../sim/incidents.ts';
import { DECKS, DOORS, FURNITURE, LANE, LANE_COUNT, laneX, RACKS, rackRect, type Rect, STORE, WALLS, WAREHOUSE_MAP_BLOCK, ZONES } from '../sim/layout.ts';
import { div } from './dom.ts';

const PAD = 1.4;
const X0 = STORE.x0 - PAD;
const Z0 = STORE.z0 - PAD;
const W = STORE.x1 - STORE.x0 + PAD * 2;
const H = STORE.z1 - STORE.z0 + PAD * 2;

export class Minimap {
  readonly el: HTMLElement;
  private readonly canvas = document.createElement('canvas');
  private readonly plan = document.createElement('canvas');
  private readonly labels: boolean;
  private width = 0;
  private readonly game: Game;

  constructor(game: Game, go: (x: number, z: number) => void, labels = true) {
    this.game = game;
    this.labels = labels;
    this.el = div('map', this.canvas);
    this.el.title = 'Click to look there';
    this.el.addEventListener('click', (e) => {
      const r = this.canvas.getBoundingClientRect();
      go(X0 + ((e.clientX - r.left) / r.width) * W, Z0 + ((e.clientY - r.top) / r.height) * H);
    });
  }

  private paint(px: number): void {
    const height = Math.round((px * H) / W);
    for (const c of [this.canvas, this.plan]) {
      c.width = px;
      c.height = height;
    }
    this.canvas.style.aspectRatio = `${px} / ${height}`;
    const g = this.plan.getContext('2d') as CanvasRenderingContext2D;
    const k = px / W;
    const box = (r: Rect, pad = 0): [number, number, number, number] => [(r.x0 - X0 + pad) * k, (r.z0 - Z0 + pad) * k, (r.x1 - r.x0 - pad * 2) * k, (r.z1 - r.z0 - pad * 2) * k];
    g.fillStyle = '#4a5662';
    g.fillRect(0, 0, px, height);
    const blocks: { rect: Rect; label: string; color: string }[] = [];
    for (const z of Object.values(ZONES)) if (z.map) blocks.push({ rect: z.rect, ...z.map });
    blocks.push(WAREHOUSE_MAP_BLOCK);
    for (const b of blocks) {
      g.fillStyle = b.color;
      g.globalAlpha = 0.94;
      g.fillRect(...box(b.rect));
    }
    g.globalAlpha = 1;
    // Furniture in one white pen, like the plan by the entrance.
    g.strokeStyle = 'rgba(255,255,255,.42)';
    g.fillStyle = 'rgba(255,255,255,.12)';
    g.lineWidth = Math.max(0.7, k * 0.13);
    for (const r of RACKS) {
      const [x, y, w, h] = box(rackRect(r), 0.06);
      g.fillRect(x, y, w, h);
      g.strokeRect(x, y, w, h);
      for (let i = 1; i < r.bays; i++) {
        g.beginPath();
        g.moveTo(x, y + (h * i) / r.bays);
        g.lineTo(x + w, y + (h * i) / r.bays);
        g.stroke();
      }
    }
    for (const f of FURNITURE) {
      const [w, d] = f.rot % 2 === 0 ? [f.w, f.d] : [f.d, f.w];
      g.strokeRect(...box({ x0: f.x - w / 2, x1: f.x + w / 2, z0: f.z - d / 2, z1: f.z + d / 2 }));
    }
    g.globalAlpha = 0.5;
    for (const d of DECKS) g.strokeRect(...box(d));
    g.globalAlpha = 1;
    for (let i = 1; i <= LANE_COUNT; i++) g.strokeRect(...box({ x0: laneX(i) + LANE.counterDx - LANE.counterW / 2, x1: laneX(i) + LANE.counterDx + LANE.counterW / 2, z0: LANE.counterZ0, z1: LANE.counterZ1 }));
    g.fillStyle = '#17212c';
    for (const w of WALLS) {
      const [x, y, ww, hh] = box(w);
      g.fillRect(x - 0.4, y - 0.4, Math.max(1.4, ww + 0.8), Math.max(1.4, hh + 0.8));
    }
    g.fillStyle = '#eaa92f';
    for (const d of DOORS.dock) g.fillRect((d.x - 1.8 - X0) * k, (STORE.z1 - 0.5 - Z0) * k, 3.6 * k, Math.max(2, 1 * k));
    if (!this.labels) return;
    const size = Math.max(8, px * 0.0345);
    g.font = `700 ${size}px 'Schibsted Grotesk Variable', sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (const b of blocks) {
      const words = b.label.split(' ');
      // A tall thin area gets its name written up the side, like the spine of a book.
      const spine = (b.rect.z1 - b.rect.z0) > (b.rect.x1 - b.rect.x0) * 1.8 && g.measureText(b.label).width > (b.rect.x1 - b.rect.x0) * k;
      const wide = (spine ? b.rect.z1 - b.rect.z0 : b.rect.x1 - b.rect.x0) * k;
      const lines = g.measureText(b.label).width > wide - 4 && words.length > 1 ? words : [b.label];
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
    const k = px / W;
    const dot = Math.max(1.5, px * 0.0062);
    g.clearRect(0, 0, px, this.canvas.height);
    g.drawImage(this.plan, 0, 0);

    if (s.flood && flooding(s)) {
      const r = poolRadius(s.flood.level) * k;
      g.fillStyle = 'rgba(120,200,255,.55)';
      g.beginPath();
      g.arc((POOL.x - X0) * k, (POOL.z - Z0) * k, r, 0, 7);
      g.fill();
    }
    for (const f of world.crowd.list) {
      const [x, z] = [f.x + f.dx, f.z + f.dz];
      if (z > STORE.z1 + 1) continue;
      g.fillStyle = f.staff ? '#ffd166' : f.mood < 0.34 ? '#ff8f80' : '#ffffff';
      g.globalAlpha = f.staff ? 1 : 0.78;
      g.beginPath();
      g.arc((x - X0) * k, (z - Z0) * k, f.staff ? dot * 1.25 : dot, 0, 7);
      g.fill();
    }
    g.globalAlpha = 1;

    // Trouble, in the one colour nothing else on the map uses.
    const beat = 0.5 + 0.5 * Math.sin(time * 4.4);
    const mark = (x: number, z: number): void => {
      const [cx, cy] = [(x - X0) * k, Math.min((z - Z0) * k, this.canvas.height - dot * 4)];
      g.strokeStyle = `rgba(255,84,64,${0.9 - beat * 0.7})`;
      g.lineWidth = dot * 0.7;
      g.beginPath();
      g.arc(cx, cy, dot * (2.2 + beat * 3), 0, 7);
      g.stroke();
      g.fillStyle = '#ff5440';
      g.strokeStyle = '#fff';
      g.lineWidth = dot * 0.55;
      g.beginPath();
      g.arc(cx, cy, dot * 1.9, 0, 7);
      g.fill();
      g.stroke();
    };
    if (flooding(s)) mark(POOL.x, POOL.z);
    for (const p of s.spills) if (!p.cleaned) mark(p.x, p.z);
    for (const lane of s.lanes) if (lane.open && lane.longQueue) mark(laneX(lane.id), LANE.headZ);
    if (s.drones) {
      const x = (DOORS.dock[s.drones.dock - 1].x - X0) * k;
      const y = this.canvas.height - dot * 2.4;
      g.fillStyle = '#a899f7';
      g.beginPath();
      g.arc(x, y, dot * (1.7 + beat * 0.5), 0, 7);
      g.fill();
    }

    // You, and what you can see.
    const [x, y] = [(rig.x - X0) * k, (rig.z - Z0) * k];
    g.save();
    g.translate(x, y);
    g.rotate(Math.PI - rig.yaw);
    const cone = g.createRadialGradient(0, 0, 0, 0, 0, dot * 15);
    cone.addColorStop(0, 'rgba(255,226,150,.6)');
    cone.addColorStop(1, 'rgba(255,226,150,0)');
    g.fillStyle = cone;
    g.beginPath();
    g.moveTo(0, 0);
    g.arc(0, 0, dot * 15, -Math.PI / 2 - 0.56, -Math.PI / 2 + 0.56);
    g.fill();
    const a = dot * 3.4;
    g.beginPath();
    g.moveTo(0, -a * 1.12);
    g.lineTo(a * 0.86, a * 0.86);
    g.lineTo(0, a * 0.44);
    g.lineTo(-a * 0.86, a * 0.86);
    g.closePath();
    g.lineJoin = 'round';
    g.fillStyle = '#f2b43c';
    g.strokeStyle = '#20180a';
    g.lineWidth = dot * 0.8;
    g.stroke();
    g.fill();
    g.restore();
  }
}
