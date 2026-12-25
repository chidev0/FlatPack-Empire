/** Badge photos: everyone with a name stands in front of the same wall for a thirtieth of a second. */
import { U } from '../render/materials.ts';
import type { SimState, Staff } from '../sim/types.ts';
import type { Game } from './game.ts';

export interface Studio {
  x: number;
  z: number;
  /** Which way the sitter faces. */
  yaw: number;
  exposure: number;
}
const STUDIO: Studio = { x: -8.2, z: -5.1, yaw: Math.PI, exposure: 2.9 };
const SIZE = 168;

export function takePortraits(game: Game, put: (id: string, url: string) => void, at: Studio = STUDIO): void {
  const { stage, world, session } = game;
  const { camera, renderer, post } = stage;
  const { state } = session;
  const film = document.createElement('canvas');
  film.width = film.height = SIZE;
  const g = film.getContext('2d') as CanvasRenderingContext2D;
  const canvas = renderer.domElement;
  const exposure = post.exposure.value;
  post.exposure.value = at.exposure;
  // The same fill light the tablet view uses on people.
  U.uCut.value = 1;
  camera.clearViewOffset();
  camera.aspect = canvas.width / canvas.height;
  camera.fov = 15;
  camera.near = 0.08;
  camera.far = 60;
  camera.updateProjectionMatrix();
  // Three-quarter view, from the sitter's left.
  const [turn, away] = [at.yaw + 0.42, 2.5];
  const lens = { x: at.x + Math.sin(turn) * away, z: at.z + Math.cos(turn) * away };

  for (const p of state.staff) {
    if (!p.named) continue;
    const sitter: Staff = { ...p, onDuty: true, x: at.x, z: at.z, px: at.x, pz: at.z, yaw: at.yaw + 0.16, act: 'walk', task: 0, lane: 0, vehicle: 'none', load: null };
    const room: SimState = { ...state, staff: [sitter], shoppers: [] };
    world.crowd.reset();
    for (let i = 0; i < 12; i++) world.crowd.update(room, 1, 0.1, true, camera.position, camera, lens);
    const eyes = (world.crowd.figures.get(p.id)?.look.scale ?? 1) * 1.57;
    camera.position.set(lens.x, eyes + 0.02, lens.z);
    camera.lookAt(at.x, eyes - 0.035, at.z);
    camera.updateMatrixWorld();
    stage.focus = { x: at.x, z: at.z, radius: 8 };
    stage.render(0);
    const side = canvas.height * 0.62;
    g.drawImage(canvas, (canvas.width - side) / 2, canvas.height * 0.14, side, side, 0, 0, SIZE, SIZE);
    put(p.id, film.toDataURL('image/webp', 0.9));
  }
  world.crowd.reset();
  post.exposure.value = exposure;
  U.uCut.value = 0;
}
