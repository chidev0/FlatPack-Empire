/** The paint shelf. Linen, birch, pine and a few colours that have been outdoors. */
import { finish } from './build.ts';

export const WOOD = {
  birch: finish(0xddc198, 'wood', 0.62),
  oak: finish(0xb98d60, 'wood', 0.64),
  walnut: finish(0x6c4b37, 'wood', 0.6),
  ply: finish(0xe5cfa9, 'wood', 0.68),
};
export const CLOTH = {
  linen: finish(0xd8cbb3, 'fabric', 0.97),
  sage: finish(0x869a86, 'fabric', 0.97),
  grey: finish(0x8c8a84, 'fabric', 0.97),
  charcoal: finish(0x454a50, 'fabric', 0.97),
  amber: finish(0xcc9438, 'fabric', 0.97),
  clay: finish(0xb7674a, 'fabric', 0.97),
  spruce: finish(0x2d5648, 'fabric', 0.97),
  steel: finish(0x3f618f, 'fabric', 0.97),
  cream: finish(0xeee4d2, 'boucle', 0.98),
};
export const PAINT = {
  onyx: finish(0x272a2e, 'metal', 0.66),
  graphite: finish(0x363c42, 'metal', 0.64),
  white: finish(0xefe8db, 'plain', 0.7),
  cream: finish(0xe8dcc6, 'plain', 0.72),
  steel: finish(0x9ea4a5, 'metal', 0.46, { metal: true }),
  brass: finish(0xc49a50, 'metal', 0.42, { metal: true }),
  blue: finish(0x35588c, 'metal', 0.62),
  deep: finish(0x24456b, 'metal', 0.64),
  amber: finish(0xd49c36, 'metal', 0.62),
  spruce: finish(0x285043, 'metal', 0.66),
  sage: finish(0x8ea18c, 'plain', 0.78),
  rubber: finish(0x1e2023, 'leather', 0.85),
  stone: finish(0xd5cfc2, 'plaster', 0.6),
  terracotta: finish(0xbb6a48, 'plaster', 0.88),
  pot: finish(0xe4dccd, 'plaster', 0.8),
  potDark: finish(0x3d4348, 'plaster', 0.75),
  soil: finish(0x3a2d22, 'rug', 1),
  mirror: finish(0xf4f8fa, 'plain', 0.04, { metal: true }),
  red: finish(0xb0432f, 'metal', 0.6),
};

/** Somebody is home. */
export const WINDOWS_WARM = finish(0xffc98a, 'plain', 0.6, { glow: 2.4 });
