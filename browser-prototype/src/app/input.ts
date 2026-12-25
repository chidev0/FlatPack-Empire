/** Keys and mouse, reduced to what the game cares about. Typing in a field never moves your feet. */
import type { FloorInput } from '../render/camera.ts';

export interface Controls {
  /** A key was pressed. Return true when it did something, so the browser leaves it alone. */
  key(code: string, e: KeyboardEvent): boolean;
  keyUp(code: string): void;
  /** Looking around on foot, in radians. */
  look(dx: number, dy: number): void;
  /** Dragging the map, in pixels. */
  drag(dx: number, dy: number, turning: boolean): void;
  wheel(delta: number): void;
  click(): void;
  doubleClick(): void;
  /** On foot, a click on the world grabs the mouse. */
  wantsMouse(): boolean;
}

const MOVES: Record<string, [keyof typeof held, number]> = {};
const held = { up: 0, down: 0, left: 0, right: 0 };
for (const [codes, dir] of [[['KeyW', 'ArrowUp'], 'up'], [['KeyS', 'ArrowDown'], 'down'], [['KeyA', 'ArrowLeft'], 'left'], [['KeyD', 'ArrowRight'], 'right']] as const) codes.forEach((c, i) => (MOVES[c] = [dir, 1 << i]));

const typing = (e: Event): boolean => {
  const t = e.target as HTMLElement | null;
  return t !== null && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
};

export class Input {
  /** Pointer position in CSS pixels. */
  readonly pointer = { x: 0, y: 0, inside: false };
  sensitivity = 1;
  private run = false;
  private readonly canvas: HTMLElement;
  private down: { x: number; y: number; button: number; moved: number } | null = null;

  constructor(canvas: HTMLElement, controls: Controls) {
    this.canvas = canvas;
    window.addEventListener('keydown', (e) => {
      if (typing(e) || e.ctrlKey || e.metaKey || e.altKey) return;
      this.run = e.shiftKey;
      const move = MOVES[e.code];
      if (move) {
        held[move[0]] |= move[1];
        e.preventDefault();
        return;
      }
      if (e.repeat) {
        if (e.code === 'Tab' || e.code === 'Space') e.preventDefault();
        return;
      }
      // Buttons keep their own Enter and Space.
      const onButton = (e.target as HTMLElement | null)?.closest?.('button, [role="slider"], a, summary') !== null && (e.target as HTMLElement | null)?.closest !== undefined;
      if (onButton && (e.code === 'Enter' || e.code === 'Space')) return;
      if (controls.key(e.code, e)) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => {
      this.run = e.shiftKey;
      const move = MOVES[e.code];
      if (move) held[move[0]] &= ~move[1];
      controls.keyUp(e.code);
    });
    window.addEventListener('blur', () => this.letGo());
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('pointerdown', (e) => {
      (document.activeElement as HTMLElement | null)?.blur?.();
      if (this.locked) {
        if (e.button === 0) controls.click();
        return;
      }
      this.down = { x: e.clientX, y: e.clientY, button: e.button, moved: 0 };
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // The pointer is already gone; a drag that never started needs no capture.
      }
    });
    canvas.addEventListener('pointermove', (e) => {
      this.pointer.x = e.clientX;
      this.pointer.y = e.clientY;
      this.pointer.inside = true;
      if (this.locked) {
        // Some browsers report one wild jump right after the lock.
        if (Math.abs(e.movementX) < 260 && Math.abs(e.movementY) < 260) controls.look(e.movementX * 0.0021 * this.sensitivity, e.movementY * 0.0021 * this.sensitivity);
        return;
      }
      const d = this.down;
      if (!d) return;
      const [dx, dy] = [e.clientX - d.x, e.clientY - d.y];
      d.x = e.clientX;
      d.y = e.clientY;
      d.moved += Math.abs(dx) + Math.abs(dy);
      if (d.moved < 4) return;
      if (controls.wantsMouse()) controls.look(-dx * 0.0036, -dy * 0.0036);
      else controls.drag(dx, dy, d.button === 2);
    });
    canvas.addEventListener('pointerup', (e) => {
      const d = this.down;
      this.down = null;
      if (!d || d.moved >= 4) return;
      if (e.button === 0) {
        if (controls.wantsMouse()) this.lock();
        controls.click();
      }
    });
    canvas.addEventListener('pointerleave', () => (this.pointer.inside = false));
    canvas.addEventListener('dblclick', () => controls.doubleClick());
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      controls.wheel(e.deltaMode === 1 ? e.deltaY * 18 : e.deltaY);
    }, { passive: false });
  }

  get locked(): boolean {
    return document.pointerLockElement === this.canvas;
  }
  lock(): void {
    try {
      const asked = this.canvas.requestPointerLock() as unknown;
      // Refused (no gesture, no permission): dragging still works.
      if (asked instanceof Promise) asked.catch(() => undefined);
    } catch {
      // Same story in browsers that throw instead.
    }
  }
  unlock(): void {
    if (this.locked) document.exitPointerLock();
  }
  private letGo(): void {
    held.up = held.down = held.left = held.right = 0;
    this.run = false;
    this.down = null;
  }
  motion(): FloorInput {
    const on = (v: number): number => (v ? 1 : 0);
    return { forward: on(held.up) - on(held.down), right: on(held.right) - on(held.left), run: this.run };
  }
}
