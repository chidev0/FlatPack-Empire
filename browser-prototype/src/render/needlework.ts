/**
 * What is drawn on people rather than modelled: faces, knitting, zips, pockets,
 * tape, laces. All of it is measured in metres on the tailor's dummy, so it
 * stays put on a moving body and stays a line however close you stand.
 */
import { EYES, PART, SHOULDER } from './anatomy.ts';

/** Patterns, by the piece of clothing they belong to. */
export const KNIT = { plain: 0, breton: 1, yoke: 2, band: 3, rib: 4, raglan: 5 } as const;
export const WEAVE = { plain: 0, flannel: 1, pinstripe: 2, tee: 3, crew: 4 } as const;
export const SHELL = { plain: 0, yoke: 1, check: 2, butcher: 3 } as const;
export const LEGWEAR = { plain: 0, denim: 1, cord: 2, check: 3, work: 4 } as const;
export const WARM = { plain: 0, stripes: 1, motif: 2 } as const;

const f = (n: number): string => (Number.isInteger(n) ? `${n}.` : `${n}`);

export const NEEDLEWORK = /* glsl */ `
flat in int vPart, vSlot; flat in vec4 vMood, vGaze, vWear; flat in vec3 vTone, vTrim, vHair;
uniform sampler2D uPrint;
float gPx;
const vec3 INKED = vec3(.020, .024, .034);
// A stroke of half-width w around d = 0. Never thinner than the screen can show, but fainter when it ought to be.
float pen(float d, float w) { float a = gPx * .7; return clamp((max(w, a * .5) + a * .5 - abs(d)) / a, 0., 1.) * min(1., w * 2.4 / gPx + .12); }
float inkd(float d) { return clamp(.5 - d / gPx, 0., 1.); }
float seg(vec2 p, vec2 a, vec2 b) { vec2 q = p - a, e = b - a; return length(q - e * clamp(dot(q, e) / dot(e, e), 0., 1.)); }
float slab2(vec2 p, vec2 h, float r) { vec2 q = abs(p) - h + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
void draw(inout Sf s, float k) { s.alb = mix(s.alb, s.alb * .24 + INKED * .3, k); }
void dye(inout Sf s, vec3 c, float m, float k) { s.alb = mix(s.alb, c * m, k); }
float printed(vec2 uv, float cell, float metres) {
  if (any(lessThan(uv, vec2(0.))) || any(greaterThan(uv, vec2(1.)))) return 0.;
  vec2 at = vec2((clamp(uv.x, .01, .99) + cell) / 4., clamp(uv.y, .01, .99)); float lod = log2(max(gPx * 256. / metres, 1.)); float a = textureLod(uPrint, at, lod).r; float w = clamp(.5 / max(1., 2.2 / (gPx * 256. / metres)), .08, .5);
  return smoothstep(.5 - w, .5 + w, a);
}

void mouth(inout Sf s, vec3 p, vec3 skin, float front, float big) {
  float smile = vMood.x, open = vMood.w, half1 = .0195 + .004 * max(smile, 0.), m = p.x / half1, curve = 1.5945 + smile * (.0082 * m * m - .0036);
  float lip = pen(p.y - curve, .00105 * big) * smoothstep(1.06, .92, abs(m));
  float gape = (length(vec2(p.x / (.0125 + .004 * smile), (p.y - curve + .0045 * open) / max(.0095 * open, .0004))) - 1.) * max(.0095 * open, .0004) * .8;
  s.alb = mix(s.alb, mix(vec3(.10, .024, .022), skin * .3, .25), max(lip * .92, open > .08 ? inkd(gape) : 0.) * front);
  if (gPx < .0013) s.alb = mix(s.alb, skin * vec3(.86, .66, .60), exp(-pow((p.y - curve + .0065) / .0042, 2.)) * smoothstep(1., .5, abs(m)) * front * .35 * (1. - open));
}
void face(inout Sf s, vec3 p, float seed, float dist) {
  float side = p.x < 0. ? -1. : 1., ax = abs(p.x), front = smoothstep(.030, .058, p.z), big = clamp(gPx / .0021, 1., 1.85);
  vec3 rosy = s.alb * vec3(1.10, .74, .68), skin = s.alb;
  // January does this to people.
  float flush = vGaze.z; vec2 c = (p.xy - vec2(side * .045, 1.622)) / vec2(.019, .015);
  s.alb = mix(s.alb, rosy, front * exp(-dot(c, c)) * (.22 + .62 * flush)); vec3 n = (p - vec3(0., 1.627, .108)) / .0165; s.alb = mix(s.alb, rosy, exp(-dot(n, n)) * (.22 + .6 * flush)); s.alb = mix(s.alb, rosy, smoothstep(.076, .088, ax) * (.2 + .5 * flush));
  s.alb *= 1. - .22 * smoothstep(1.562, 1.535, p.y) * smoothstep(1.44, 1.52, p.y);
  float jaw = front * smoothstep(1.624, 1.604, p.y) * smoothstep(1.535, 1.56, p.y);
  if (vWear.w > .5 && vWear.w < 1.5) s.alb = mix(s.alb, vHair * .7 + skin * .25, jaw * (.24 + .16 * vnoise(p.xy * 900.)));
  if (vWear.w > 1.5 && gPx < .0016) { vec2 g = p.xy * 190.; float d = length(fract(g) - .5 - (h22(floor(g)) - .5) * .6); s.alb = mix(s.alb, s.alb * vec3(.72, .52, .42), smoothstep(.2, .1, d) * step(.55, h21(floor(g) + seed * 9.)) * exp(-pow(length((p.xy - vec2(0., 1.632)) / vec2(.05, .02)), 2.)) * front); }

  float lids = vMood.z, smile = vMood.x, brow = vMood.y;
  vec2 e = vec2(ax - .0315 - vGaze.x * side * .0052, p.y - ${f(EYES)} - vGaze.y * .0042);
  vec2 r = vec2(.0060 + .0004 * smile, mix(.0089 - .0012 * abs(smile), .0013, lids)) * big; e.y -= lids * -.002;
  float eye = (length(e / r) - 1.) * min(r.x, r.y), dot1 = inkd(eye) * front;
  s.alb = mix(s.alb, vec3(.0035, .0035, .005), dot1); s.rough = mix(s.rough, .95, dot1);
  if (gPx < .0011) { s.alb = mix(s.alb, vec3(.9), inkd(length(e - vec2(side * -.0018, .0030)) - .0016) * dot1 * (1. - lids)); float lid = pen(length(vec2(e.x / 1.35, e.y + .0055)) - .0165, .0007) * step(.004, e.y) * smoothstep(.0135, .009, abs(e.x)); s.alb = mix(s.alb, skin * .42, lid * front * .75); float bag = pen(length(vec2(e.x / 1.25, e.y - .004)) - .0170, .0006) * step(e.y, -.006) * smoothstep(.011, .006, abs(e.x)); s.alb = mix(s.alb, skin * .6, bag * front * (.18 + .6 * vGaze.w)); }
  // Brows do most of the talking.
  float t = clamp((ax - .0165) / .0315, 0., 1.), lift = max(-brow, 0.) * .0045 + smile * .0012;
  float by = 1.6735 + lift + mix(-.0065 * brow, .0015 * brow - .0035, t) + .0042 * sin(t * 3.0), bd = length(vec2(max(max(.0165 - ax, ax - .048), 0.), p.y - by));
  s.alb = mix(s.alb, mix(vHair * .62, INKED, .25), inkd(bd - mix(.0026, .0011, t) * big) * front);
  // Nose: one stroke underneath is enough.
  s.alb = mix(s.alb, skin * .40, pen(p.y - 1.6135 - ax * .30, .0008) * smoothstep(.0105, .0075, ax) * step(.08, p.z) * .8);
  mouth(s, p, skin, front, big);
  if (gPx < .0013) {
    float years = vGaze.w, fold = pen(seg(vec2(ax, p.y), vec2(.0185, 1.621), vec2(.0290, 1.599)), .0006); fold += pen(p.y - 1.703 - .004 * cos(p.x * 60.), .0006) * smoothstep(.034, .022, ax) + pen(p.y - 1.711 - .004 * cos(p.x * 60. + .4), .0006) * smoothstep(.028, .016, ax) + pen(seg(vec2(ax, p.y), vec2(.0465, 1.654), vec2(.0550, 1.659)), .0005) + pen(seg(vec2(ax, p.y), vec2(.0465, 1.650), vec2(.0555, 1.648)), .0005);
    s.alb = mix(s.alb, skin * .55, min(fold, 1.) * front * smoothstep(.35, .9, years) * .8);
    vec2 g = vec2(p.z + .004, p.y - 1.640) / vec2(.80, 1.15); s.alb = mix(s.alb, skin * .5, pen(length(g) - .0125, .0008) * step(.0815, ax) * step(-.2, g.y / .02) * .7);
  }
}

void hair(inout Sf s, vec3 p, float seed) {
  float a = atan(p.x, p.z + .02), lock = vnoise(vec2(a * 9. + seed * 40., p.y * 9.)), strand = vnoise(vec2(a * 46., p.y * 14. + a * 3.));
  s.alb *= .80 + .26 * lock + .18 * (strand - .5) * clamp(.004 / gPx, 0., 1.); s.alb = mix(s.alb, s.alb * 1.32 + .004, exp(-pow((p.y - 1.715 - .012 * sin(a * 5. + seed * 9.)) / .013, 2.)) * .5);
  draw(s, smoothstep(.80, .90, vnoise(vec2(a * 17. + seed * 11., p.y * 5.))) * .34 * clamp(.006 / gPx, 0., 1.));
}

// Bands of something round something: v runs across them, u along.
float zigzag(float u) { return abs(fract(u) - .5) * 2.; }
void nordic(inout Sf s, float u, float v, float m) {
  float z = zigzag(u), q = gPx * 9.;
  float a = max(pen((v - .05) * .15, .0026), pen((v - .93) * .15, .0026)), b = smoothstep(-q, q, (v - .13) / .20 - z) * step(v, .33);
  float d = smoothstep(-q, q, 1. - abs(v - .53) / .135 - (1. - z)), e = smoothstep(q, -q, length(vec2((1. - zigzag(u * 2.)) * .8, (v - .80) / .05)) - .75);
  dye(s, vTone, m, max(a, max(b, e))); dye(s, vTrim, m, d);
}

void dressed(inout Sf s, vec3 ln, float m, float seed, float dist) {
  vec3 p = vFace; gPx = max(max(length(dFdx(p)), length(dFdy(p))), 1e-5);
  float ax = abs(p.x), side = p.x < 0. ? -1. : 1., back = step(p.z, -.01), front = 1. - back;
  float t = (ax - ${f(SHOULDER.x)}) * .5 - (p.y - ${f(SHOULDER.y)}) * .8660254, off = -(ax - ${f(SHOULDER.x)}) * .8660254 - (p.y - ${f(SHOULDER.y)}) * .5;
  float sleeve = smoothstep(.045, .075, t) * smoothstep(.13, .10, length(vec2(off, p.z + .012))), body = 1. - sleeve; float a = atan(p.x, p.z), r = atan(off, p.z + .012);
  int part = vPart; float w = vWear.x;
  if (vSlot == 0 || vSlot == 13 && part == ${PART.hands}) s.alb *= .86;
  if (part == ${PART.head}) { face(s, p, seed, dist); return; }
  if (vSlot == 1) {
    hair(s, p, seed); if (part != ${PART.beard}) return;
    // Whatever they say about beards, you can still see what they think of the queue.
    float f1 = smoothstep(.03, .058, p.z), smile = vMood.x; vec2 q = vec2(p.x / (.0255 + .004 * max(smile, 0.)), (p.y - 1.5935 - smile * .004 * (p.x * p.x / .0004 - .5)) / (.0068 + .004 * vMood.w)); vec3 skin = vTone;
    dye(s, skin, .9, inkd((length(q) - 1.) * .006) * f1); mouth(s, p, skin, f1, clamp(gPx / .0021, 1., 1.85)); return;
  }
  if (part == ${PART.sweater}) {
    float hem = smoothstep(.934, .930, p.y) * body, cuffs = smoothstep(.472, .476, t) * sleeve, neck = smoothstep(1.450, 1.456, p.y) * step(ax, .09), rib = max(max(hem, cuffs), neck);
    float D = length(vec3(p.x, p.y - 1.475, p.z + .014));
    if (w > .5 && w < 1.5) { float v = mix(p.y, 1.36 - t, sleeve); dye(s, vTone, m, inkd((zigzag(v / .042) - .42) * .021) * step(v, 1.36) * (1. - rib)); }
    else if (w < 2.5 && w > 1.5) nordic(s, a * 28. / 6.2831853, (D - .082) / .15, m * (1. - rib) + m * rib);
    else if (w < 3.5 && w > 2.5) { float v = mix(p.y - 1.13, .24 - t, sleeve); dye(s, vTone, m, inkd(abs(v - .05) - .046)); dye(s, vTrim, m, inkd(abs(v - .05) - .012)); dye(s, vTrim, m, max(pen(v + .012, .0035), pen(v - .112, .0035))); }
    else if (w < 4.5 && w > 3.5) { float q = cos(mix(a * 34., r * 9., sleeve)); s.alb *= 1. - .22 * smoothstep(.5, 1., q) * clamp(.012 / gPx, 0., 1.); }
    else if (w > 4.5) dye(s, vTone, m, smoothstep(.03, .034, t + off * .55) * step(.0, t));
    float lines = cos(mix(a * 74., r * 22., sleeve)); s.alb *= 1. - .30 * rib * smoothstep(.0, 1., lines) * clamp(.0045 / gPx, 0., 1.);
    draw(s, max(pen(p.y - .932, .0009) * body, max(pen(t - .474, .0009) * sleeve, pen(p.y - 1.452 - .02 * p.z, .0008) * step(ax, .085) * body)) * .6);
    return;
  }
  if (part == ${PART.shirt}) {
    vec2 g = mix(vec2(a * .165, p.y), vec2(r * .062, t), sleeve);
    if (w > .5 && w < 1.5) { vec2 q = abs(fract(g / .064) - .5) * 2.; float x1 = inkd((q.x - .46) * .032), y1 = inkd((q.y - .46) * .032); s.alb = mix(s.alb, vTone * m, .5 * x1); s.alb = mix(s.alb, vTone * m, .5 * y1); dye(s, vTrim, m, max(pen((q.x - .9) * .032, .0012), pen((q.y - .9) * .032, .0012)) * .8); }
    else if (w < 2.5 && w > 1.5) dye(s, vTone, m, pen((fract(g.x / .021) - .5) * .021, .0014) * .8);
    if (w > 2.5 && w < 3.5) { dye(s, vTone, m, printed(vec2(p.x, p.y - 1.13) / .2 + vec2(.5, 0.), 0., .2) * front * body); }
    else { draw(s, max(pen(p.x - .016, .0008), pen(p.x + .016, .0008)) * front * step(p.y, 1.44) * .7); vec2 b = vec2(p.x, (fract((p.y - .02) / .088) - .5) * .088); dye(s, mix(s.alb * .4, vec3(.8), .5), 1., inkd(length(b) - .0052) * front * step(p.y, 1.42)); }
    if (w < 2.5) draw(s, pen(slab2(vec2(p.x - .078, p.y - 1.262), vec2(.036, .043), .008), .0008) * front * .6);
    if (w > 3.5) { dye(s, vTone, m, max(pen(t - .272, .0045) * sleeve, 0.)); dye(s, vTone, 1., printed(vec2(p.x + .124, p.y - 1.235) / .078, 0., .078) * front * body); dye(s, vTone, 1., printed(vec2(-p.x + .115, p.y - 1.215) / vec2(.23, .115), 1., .23) * back * body); }
    draw(s, max(pen(p.y - .856, .0008) * body, pen(t - .283, .0008) * sleeve) * .5); return;
  }
  if (part == ${PART.parka} || part == ${PART.puffer}) {
    bool puff = part == ${PART.puffer};
    if (w > .5 && w < 1.5) { float cut = puff ? p.y - 1.19 : p.y - 1.275 + .02 * cos(a * 2.); dye(s, vTone, m, puff ? inkd(-cut) * body * (1. - sleeve) + inkd(-(.24 - t)) * sleeve : inkd(-cut) * (1. - smoothstep(.17, .18, t))); }
    float zip = step(p.y, 1.485) * front * body; draw(s, max(pen(p.x, .0022), puff ? 0. : max(pen(p.x - .032, .0010), pen(p.x + .004, .0008)) * .7) * zip);
    if (puff) { float q = abs(cos(3.14159265 * mix(p.y, t, sleeve) / .092)); draw(s, smoothstep(.93, 1., q) * .42); draw(s, pen(seg(vec2(ax, p.y), vec2(.092, 1.02), vec2(.128, .93)), .0014) * front * body); }
    else {
      vec2 q = vec2(ax - .104, p.y - .905); draw(s, max(pen(slab2(q, vec2(.056, .066), .014), .0011), pen(seg(q, vec2(-.052, .034), vec2(.052, .034)), .0009)) * front * body); dye(s, s.alb * .3, 1., inkd(length(q - vec2(0., .022)) - .006) * front * body);
      draw(s, (pen(p.y - 1.275 + .02 * cos(a * 2.), .0009) * body + pen(t - .452, .0010) * sleeve + pen(p.y - .727, .0009) * body) * .75); draw(s, pen(p.y - 1.055, .0011) * body * .5);
    }
    return;
  }
  if (part == ${PART.coat}) {
    if (w > 1.5 && w < 2.5) { vec2 g = mix(vec2(a * .19, p.y), vec2(r * .066, t), sleeve); vec2 q = abs(fract(g / .115) - .5) * 2.; s.alb = mix(s.alb, vTone * m, .34 * inkd((q.x - .30) * .057)); s.alb = mix(s.alb, vTone * m, .34 * inkd((q.y - .30) * .057)); dye(s, vTrim, m, max(pen((q.x - .82) * .057, .0012), pen((q.y - .82) * .057, .0012)) * .5); }
    // Lapels, two rows of buttons, and flaps nobody has ever put anything in.
    draw(s, max(max(pen(seg(vec2(ax, p.y), vec2(.070, 1.448), vec2(.012, 1.285)), .0013), pen(seg(vec2(ax, p.y), vec2(.098, 1.372), vec2(.012, 1.285)), .0011)), max(pen(seg(vec2(ax, p.y), vec2(.070, 1.395), vec2(.098, 1.372)), .0010), pen(p.x - .012, .0012) * step(p.y, 1.285))) * front * body);
    vec2 b = vec2(ax - .043, (fract((p.y - .055) / .112) - .5) * .112); float row = step(.86, p.y) * step(p.y, 1.27) * front * body; dye(s, INKED * 2., 1., inkd(length(b) - .0088) * row); s.alb = mix(s.alb, vec3(.35), pen(length(b) - .0058, .0006) * row * .6);
    vec2 q = vec2(ax - .118, p.y - .925); draw(s, max(pen(slab2(q, vec2(.050, .017), .004), .0010), 0.) * front * body); draw(s, max(pen(p.x, .0011) * step(p.y, .80) * back, max(pen(p.x, .0008) * step(p.y, 1.42) * back, max(pen(t - .440, .0010) * sleeve, pen(p.y - 1.055, .0010) * back * body))) * .7); return;
  }
  if (part == ${PART.vest}) {
    float tape = max(inkd(abs(p.y - 1.045) - .024), max(inkd(abs(p.y - .885) - .024), inkd(abs(ax - .098) - .021) * step(1.045, p.y))); vec3 hem = vec3(.62, .66, .64);
    s.alb = mix(s.alb, hem * (.86 + .14 * m), tape); s.rough = mix(s.rough, .38, tape); s.alb = mix(s.alb, s.alb * 1.25, tape * back * .3);
    draw(s, max(pen(p.x, .0020) * front, max(pen(abs(p.y - 1.045) - .026, .0009), max(pen(abs(p.y - .885) - .026, .0009), pen(abs(ax - .098) - .023, .0009) * step(1.07, p.y))) * .6)); draw(s, pen(p.y - .803, .0010) * .6);
    dye(s, vHair, 1., printed(vec2(-p.x + .068, p.y - 1.175) / .136, 0., .136) * back); return;
  }
  if (part == ${PART.apron}) {
    if (w > 2.5) dye(s, vTone, m, inkd((zigzag(p.x / .052) - .44) * .026) * .85);
    vec2 q = vec2(p.x, p.y - .855); draw(s, max(max(pen(slab2(q, vec2(.092, .060), .010), .0010), pen(p.x, .0008) * step(abs(q.y), .06)), max(pen(p.y - .568, .0009), pen(p.y - 1.288, .0009))) * front * .75);
    dye(s, vTone, 1., printed(vec2(p.x + .060, p.y - 1.10) / .12, 0., .12) * front); return;
  }
  if (part == ${PART.trousers} || part == ${PART.wide}) {
    if (vSlot == ${6}) { draw(s, max(pen(p.y - .176, .0010), 0.) * .6); float lace = step(.055, p.z) * step(p.z, .125); vec2 l = vec2(ax - .1035, p.z); dye(s, vTrim, .9, max(pen(seg(vec2(abs(l.x), fract((l.y - .055) / .0175) * .0175), vec2(0., .004), vec2(.017, .0125)), .0016) * lace, pen(abs(p.y - .125) - .010, .0015) * step(.02, p.z) * smoothstep(.03, .02, abs(l.x))) * step(.03, p.y)); draw(s, pen(p.z - .118 + l.x * l.x * 9., .0010) * step(.03, p.y) * .6); return; }
    if (vSlot != ${4}) return;
    vec2 l = vec2(ax - .096, p.z); float an = atan(l.x, l.y), seam = pen(l.y + .004, .0010) * step(.02, l.x);
    if (w > .5 && w < 1.5) { s.alb *= 1. + .34 * smoothstep(.055, .0, length(vec2(l.x, p.y - .52) * vec2(1., .34))) * step(0., p.z) + .30 * exp(-pow((p.y - .70) / .09, 2.)) * smoothstep(.06, .01, abs(l.x)); s.alb *= .92 + .16 * vnoise(vec2(an * 5., p.y * 13.)); vec3 thread = vec3(.42, .25, .09); dye(s, thread, 1., max(seam * .8, pen(p.y - .098, .0009) * .8)); vec2 q = vec2(ax - .074, p.y - .895); float pk = pen(max(abs(q.x) - .044, -q.y - .046 - .010 * (1. - abs(q.x) / .044)), .0009) * step(q.y, .038); dye(s, thread, 1., pk * back * .85); }
    else if (w < 2.5 && w > 1.5) s.alb *= 1. - .30 * smoothstep(.1, 1., cos(an * 34.)) * clamp(.0045 / gPx, 0., 1.);
    else if (w > 3.5) { vec2 q = vec2(l.x, p.y - .50); dye(s, s.alb * .62, 1., inkd(slab2(q, vec2(.050, .085), .012)) * step(0., p.z)); vec2 c = vec2(ax - .150, p.y - .70); draw(s, pen(slab2(vec2(p.z, c.y), vec2(.060, .070), .010), .0010) * step(.10, ax)); s.alb = mix(s.alb, vec3(.60, .63, .62), inkd(abs(p.y - .24) - .018)); s.rough = mix(s.rough, .4, inkd(abs(p.y - .24) - .018)); }
    draw(s, max(seam * .6, max(pen(seg(vec2(ax, p.y), vec2(.075, .985), vec2(.142, .905)), .0010) * step(.02, p.z), pen(p.x, .0010) * step(.86, p.y) * step(0., p.z)))); return;
  }
  if (part == ${PART.skirt}) { if (vSlot == ${4}) { if (w > 2.5) { vec2 q = abs(fract(vec2(a * .2, p.y) / .085) - .5) * 2.; s.alb = mix(s.alb, vTone * m, .45 * inkd((q.x - .4) * .042)); s.alb = mix(s.alb, vTone * m, .45 * inkd((q.y - .4) * .042)); dye(s, vTrim, m, max(pen((q.x - .9) * .042, .0011), pen((q.y - .9) * .042, .0011)) * .7); } draw(s, max(pen(p.y - .366, .0010) * .7, smoothstep(.86, 1., sin(a * 8. + .7)) * smoothstep(.88, .55, p.y) * .26)); } return; }
  if (part == ${PART.beanie}) {
    float fold = smoothstep(1.712, 1.716, p.y - .16 * p.z), u = a * 24. / 6.2831853; s.alb *= 1. - .26 * smoothstep(.0, 1., cos(a * 40.)) * clamp(.0055 / gPx, 0., 1.);
    if (vWear.z > .5 && vWear.z < 1.5) dye(s, vTone, m, inkd((zigzag((p.y - .16 * p.z) / .032) - .45) * .016) * fold); else if (vWear.z > 1.5) dye(s, vTone, m, inkd(-(zigzag(u) - .5 - abs(p.y - .16 * p.z - 1.735) / .030) * .012) * step(abs(p.y - .16 * p.z - 1.735), .018)); return;
  }
  if (part == ${PART.cap}) { draw(s, max(pen(p.x, .0008) * step(p.z, .07), pen(abs(p.x) - .05, .0008) * step(p.z, .06)) * .5); return; }
  if (part == ${PART.scarf}) {
    float hang2 = smoothstep(1.44, 1.42, p.y), v = mix(a * .075, p.y, hang2);
    if (vWear.z > .5) dye(s, vTone, m, inkd((zigzag(v / .062) - .42) * .031) * .92); if (vWear.z > 1.5) dye(s, vTrim, m, pen((zigzag(v / .062) - .9) * .031, .0016));
    s.alb *= .86 + .2 * smoothstep(-.6, .8, sin(p.y * 95. + a * 4.)); float fringe = smoothstep(1.150, 1.146, p.y); s.alb *= 1. - .55 * fringe * smoothstep(.2, .9, cos(p.x * 620.)) * clamp(.003 / gPx, 0., 1.); return;
  }
  if (part == ${PART.hijab}) { s.alb *= .84 + .22 * smoothstep(-.8, .9, sin(p.y * 70. + a * 3.)); return; }
  if (part == ${PART.tote}) { if (vSlot == 11) dye(s, vTrim, 1., printed(vec2(p.z + .10, p.y - .80) / .19, 0., .19) * step(p.x, -.262)); return; }
  if (part == ${PART.backpack}) { if (vSlot == 11) draw(s, max(pen(slab2(vec2(p.x, p.y - 1.115), vec2(.086, .062), .02), .0012), max(pen(length(vec2(p.x, p.y - 1.27) / vec2(1., .72)) - .108, .0012) * step(1.25, p.y), pen(seg(vec2(p.x, p.y), vec2(-.012, 1.335), vec2(.012, 1.335)), .006))) * step(p.z, -.2)); return; }
  if (part == ${PART.crossbody}) { draw(s, pen(p.y - .925 + abs(p.z - .045) * .25, .0012) * .8); return; }
  if (part == ${PART.phone} || part == ${PART.tablet} || part == ${PART.scanner}) {
    bool tab = part == ${PART.tablet}; float at = t - ${f(0.27 + 0.245 + 0.088)}; vec2 q = tab ? vec2(p.z + .002, at - .030) : vec2(p.z + .012, at + .004); vec2 h = tab ? vec2(.118, .083) : vec2(.033, .068);
    if (part != ${PART.scanner}) { float glass2 = inkd(slab2(q, h, .004)) * step(.01, dot(ln, vec3(-side * .866, -.5, 0.))); vec2 g = q / h; vec3 ui = mix(vec3(.55, .68, .72), vec3(.92, .86, .72), step(.62, g.y)); ui = mix(ui, vec3(.85, .55, .18), step(abs(g.y - .15), .10) * step(abs(g.x), .75)); ui = mix(ui, vec3(.30, .42, .44), step(abs(fract(g.y * 3.) - .5), .12) * step(abs(g.x + .15), .55) * step(g.y, -.05)); s.emit += ui * glass2 * .55; s.alb = mix(s.alb, vec3(.02), glass2); s.rough = mix(s.rough, .15, glass2); }
    else s.emit += vec3(1.6, .08, .04) * inkd(length(vec2(p.z - .058 + .012, at + .012)) - .006); return;
  }
  if (part == ${PART.list}) { float at = t - .603; draw(s, max(pen((fract(at / .019) - .5) * .019, .0010) * step(abs(at - .04), .070) * step(abs(p.z + .008), .046), pen(at - .118, .0022) * step(abs(p.z + .02), .03)) * .7); return; }
  if (part == ${PART.badge}) { dye(s, vHair, 1., max(inkd(abs(p.y - 1.2745) - .0045), pen(p.y - 1.262, .0016) * step(abs(p.x - .072), .022))); draw(s, pen(p.y - 1.254, .0009) * step(abs(p.x - .070), .018)); return; }
  if (part == ${PART.radio}) { s.emit += vec3(.1, 1.2, .35) * inkd(length(p.xy - vec2(-.088, 1.338)) - .0035); draw(s, pen((fract(p.y / .008) - .5) * .008, .0012) * step(p.y, 1.31) * step(1.275, p.y) * .8); return; }
  if (part == ${PART.cup}) { float at = p.z + .012; dye(s, vTone, m, inkd(abs(at - .006) - .020)); draw(s, pen(at - .044, .0010)); return; }
}
`;
