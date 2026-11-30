/**
 * Blue Ink, Washington Square: the light-mode Living Sign for barneyjsmith.com.
 *
 * Two exports fill the hero frame edge to edge: desktop 1092 x 546 (2:1) and mobile 684 x 513 (4:3).
 * The artwork is shown untouched as an <img>; this engine draws only on a transparent canvas laid exactly
 * over it, at the export's own pixel size, so both scale together.
 *
 * Quiet snowfall, taken from the approved phone clip. A few tiny muted-blue squares drift slowly down
 * and to the right around the arch and the upper branches, in two flurries with a lull between them.
 * The camera, fountain, windows, and lamps stay still. prefers-reduced-motion: nothing is drawn, the still PNG shows.
 */
export const PERIOD = 12; // seconds

export type Cue = {
  name: string;
  /** where the patch goes, in export pixels: x, y, width, height */
  area: [number, number, number, number] | number[];
  /** x of the patch inside the atlas */
  atlasX: number;
  start: number; rise: number; hold: number; fall: number; peak: number;
};
export type Variant = { width: number; height: number; atlas: string; cues: Cue[] };

export interface BlueInk {
  /** pause while the light hero is hidden (dark mode); resumes where it left off */
  setActive(on: boolean): void;
  /** switch export (desktop <-> mobile) without losing the loop's place */
  setVariant(v: Variant): void;
  /** jump the loop clock (seconds), for previews */
  seek(seconds: number): void;
  /** current loop time in seconds */
  time(): number;
  destroy(): void;
}

const FADE = 1.1;
const INK = "rgb(62,78,168)";
const SRC_W = 684;
const SRC_H = 513;

type Flake = { t: number; life: number; x: number; y: number; s: number };
type Field = { flakes: Flake[]; vx: number; vy: number; pitch: number; sway: number };

/** Copied from blue-ink-quiet-snow.html. */
const SOURCE_FLAKES: Flake[] = [
  { t: -1.0, life: 4.8, x: 300, y: 70,  s: 3 },
  { t: -0.3, life: 5.0, x: 420, y: 40,  s: 4 },
  { t: 0.5,  life: 4.6, x: 210, y: 120, s: 3 },
  { t: 1.3,  life: 4.4, x: 360, y: 150, s: 3 },
  { t: 7.2,  life: 4.8, x: 270, y: 30,  s: 4 },
  { t: 7.9,  life: 4.6, x: 390, y: 110, s: 3 },
  { t: 8.6,  life: 4.6, x: 160, y: 60,  s: 3 },
  { t: 9.4,  life: 4.8, x: 480, y: 95,  s: 4 },
];

/** Same flurry. On the wider export the squares keep the same share of the picture. */
function fieldFor(width: number, height: number): Field {
  const sx = width / SRC_W;
  const sy = height / SRC_H;
  return {
    flakes: SOURCE_FLAKES.map((f) => ({
      t: f.t, life: f.life, x: f.x * sx, y: f.y * sy, s: f.s * sx,
    })),
    vx: 9 * sx,
    vy: 20 * sy,
    pitch: 2.63 * sx,
    sway: 2.5 * sx,
  };
}

const smooth = (u: number) => { u = u < 0 ? 0 : u > 1 ? 1 : u; return u * u * (3 - 2 * u); };

function ageOf(f: Flake, t: number) {
  return ((t - f.t) % PERIOD + PERIOD) % PERIOD;
}

export function makeBlueInk(canvas: HTMLCanvasElement, variant: Variant, watch: Element = canvas): BlueInk {
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  const reduce = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  let v = variant, field = fieldFor(variant.width, variant.height);
  let ready = false, dead = false, active = true, visible = !document.hidden, onScreen = true;
  let clock = 0, last = 0, raf = 0, timer = 0, sleptAt = 0, drawn = false;

  function load(next: Variant) {
    v = next;
    field = fieldFor(next.width, next.height);
    canvas.width = v.width;
    canvas.height = v.height;
    ready = true;
    draw(clock);
    sync();
  }
  function draw(t: number) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawn = false;
    if (!ready || (reduce && reduce.matches)) return;
    const flakes = field.flakes;
    for (let i = 0; i < flakes.length; i++) {
      const f = flakes[i];
      const a = ageOf(f, t);
      if (a >= f.life) continue;
      const e = smooth(Math.min(a / FADE, (f.life - a) / FADE, 1));
      const x = f.x + field.vx * a + Math.sin(a * 0.9 + i) * field.sway;
      const y = f.y + field.vy * a;
      const gx = Math.round(x / field.pitch) * field.pitch;
      const gy = Math.round(y / field.pitch) * field.pitch;
      ctx.globalAlpha = 0.5 * e;
      ctx.fillStyle = INK;
      ctx.fillRect(Math.round(gx - f.s / 2), Math.round(gy - f.s / 2), f.s, f.s);
      drawn = true;
    }
    ctx.globalAlpha = 1;
  }
  const running = () => ready && !dead && active && visible && onScreen && !(reduce && reduce.matches);
  function untilNext(t: number) {
    let best = Infinity;
    for (const f of field.flakes) {
      if (ageOf(f, t) < f.life) return 0;
      const d = ((f.t - t) % PERIOD + PERIOD) % PERIOD;
      if (d < best) best = d;
    }
    return best;
  }
  function frame(now: number) {
    raf = 0;
    if (!running()) return;
    clock = (clock + Math.min(0.1, (now - last) / 1000)) % PERIOD;
    last = now;
    draw(clock);
    schedule();
  }
  function schedule() {
    if (raf || timer || !running()) return;
    const wait = untilNext(clock);
    if (wait <= 0) { raf = requestAnimationFrame(frame); return; }
    if (drawn) draw(clock);
    sleptAt = performance.now();
    timer = window.setTimeout(() => {
      timer = 0;
      clock = (clock + (performance.now() - sleptAt) / 1000) % PERIOD;
      last = performance.now();
      schedule();
    }, Math.max(16, wait * 1000 - 20));
  }
  function stop() {
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    if (timer) { clearTimeout(timer); timer = 0; clock = (clock + (performance.now() - sleptAt) / 1000) % PERIOD; }
  }
  function sync() {
    stop();
    if (reduce && reduce.matches) { draw(clock); return; }
    last = performance.now();
    schedule();
  }
  load(v);
  const onVis = () => { visible = !document.hidden; sync(); };
  document.addEventListener('visibilitychange', onVis);
  reduce?.addEventListener?.('change', sync);
  const io = 'IntersectionObserver' in window ? new IntersectionObserver((es) => { onScreen = es[0].isIntersecting; sync(); }) : null;
  io?.observe(watch);

  return {
    setActive(on) { active = !!on; sync(); },
    setVariant(next) { if (next !== v) { stop(); load(next); } },
    seek(s) { stop(); clock = ((s % PERIOD) + PERIOD) % PERIOD; draw(clock); sync(); },
    time() { return timer ? (clock + (performance.now() - sleptAt) / 1000) % PERIOD : clock; },
    destroy() {
      dead = true; stop();
      document.removeEventListener('visibilitychange', onVis);
      reduce?.removeEventListener?.('change', sync);
      io?.disconnect();
    },
  };
}
