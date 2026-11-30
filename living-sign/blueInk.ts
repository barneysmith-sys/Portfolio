/**
 * Blue Ink, Washington Square: the light-mode Living Sign for barneyjsmith.com.
 *
 * Two exports fill the hero frame edge to edge: desktop 1092 x 546 (2:1) and mobile 684 x 513 (4:3).
 * The artwork is shown untouched as an <img>; this engine draws only on a transparent canvas laid exactly
 * over it, at the export's own pixel size, so both scale together.
 *
 * Over a 36 s loop, four small windows in the buildings behind the trees warm from blue ink to muted amber
 * one at a time, hold, and cool again. Near the end, the near-left park lamp dims gently for about a second
 * and recovers. Between cues nothing moves and no frames run. Every cue starts and ends at rest, so the loop
 * is seamless. prefers-reduced-motion: nothing is drawn, the still PNG shows.
 *
 * Each light is a patch of the export's own pixels with only the ink recoloured (dots and gaps stay as
 * drawn). Patches are prebuilt per export (blueInkVariants.ts), so nothing reads pixels at runtime.
 */
export const PERIOD = 36; // seconds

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

const smooth = (u: number) => { u = u < 0 ? 0 : u > 1 ? 1 : u; return u * u * (3 - 2 * u); };

/** 0..1 strength of a cue at loop time t */
export function strength(c: Cue, t: number) {
  const a = t - c.start;
  if (a <= 0 || a >= c.rise + c.hold + c.fall) return 0;
  if (a < c.rise) return smooth(a / c.rise) * c.peak;
  if (a < c.rise + c.hold) return c.peak;
  return smooth(1 - (a - c.rise - c.hold) / c.fall) * c.peak;
}

export function makeBlueInk(canvas: HTMLCanvasElement, variant: Variant, watch: Element = canvas): BlueInk {
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  const reduce = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  let v = variant, atlas = new Image();
  let ready = false, dead = false, active = true, visible = !document.hidden, onScreen = true;
  let clock = 0, last = 0, raf = 0, timer = 0, sleptAt = 0, drawn = false;

  function load(next: Variant) {
    v = next; ready = false;
    canvas.width = v.width; canvas.height = v.height;
    const im = new Image();
    im.onload = () => { if (dead || v !== next) return; atlas = im; ready = true; draw(clock); sync(); };
    im.src = v.atlas;
  }
  function draw(t: number) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawn = false;
    if (!ready || (reduce && reduce.matches)) return;
    for (const c of v.cues) {
      const s = strength(c, t);
      if (s <= 0) continue;
      const [x, y, w, h] = c.area;
      const env = c.peak > 0 ? s / c.peak : 0;
      if (c.peak >= 1) {
        // Recolored ink dots vanish at the hero's display size. Warm the whole pane.
        const halo = 6;
        ctx.globalAlpha = env * 0.72;
        ctx.fillStyle = '#ffb03a';
        ctx.fillRect(x - halo, y - halo, w + halo * 2, h + halo * 2);
        ctx.globalAlpha = env;
        ctx.fillStyle = '#ff8c1a';
        ctx.fillRect(x, y, w, h);
        ctx.drawImage(atlas, c.atlasX, 0, w, h, x, y, w, h);
      } else {
        // The exported lamp patch only nudges the yellow. Recolor its shape so the dim reads.
        ctx.globalAlpha = env;
        ctx.drawImage(atlas, c.atlasX, 0, w, h, x, y, w, h);
        ctx.save();
        ctx.globalCompositeOperation = 'source-atop';
        ctx.globalAlpha = 1;
        ctx.fillStyle = '#c47a30';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.restore();
      }
      drawn = true;
    }
    ctx.globalAlpha = 1;
  }
  const running = () => ready && !dead && active && visible && onScreen && !(reduce && reduce.matches);
  function untilNext(t: number) {
    let best = Infinity;
    for (const c of v.cues) {
      if (t >= c.start && t < c.start + c.rise + c.hold + c.fall) return 0;
      const d = ((c.start - t) % PERIOD + PERIOD) % PERIOD;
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
    // quiet time: clear once, then sleep until the next cue (no frames at all in between)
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
    if (reduce && reduce.matches) { draw(clock); return; } // clears: the still artwork, exactly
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
