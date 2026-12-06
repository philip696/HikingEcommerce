// One smoothed scroll progress value (0 at the top, 1 at the summit) shared by
// the 3D scene and the altitude readout. Native scrolling only: this reads
// scrollY and never moves the page. A requestAnimationFrame loop runs while the
// smoothed value is catching up to the target and stops when it settles.

export type ProgressState = {
  /** Smoothed progress, 0..1. */
  readonly progress: number;
  /** Absolute rate of change of the smoothed progress, per second. */
  readonly speed: number;
  /** How far the footer reaches into the viewport, in px (0 until the summit). */
  readonly footerOverlap: number;
};

type Listener = (state: ProgressState) => void;

const SMOOTHING_PER_SECOND = 7;
const SETTLE_EPSILON = 0.0002;
const MAX_FRAME_SECONDS = 0.1;

const listeners = new Set<Listener>();
let state: ProgressState = { progress: 0, speed: 0, footerOverlap: 0 };
let footer: Element | null = null;
let target = 0;
let frame = 0;
let lastTime = 0;
let detach: (() => void) | null = null;

/**
 * Scroll distance of the whole climb. The summit is reached when the footer
 * starts to come into view, so the summit stays on screen above the footer.
 */
function climbLength(): number {
  const pageEnd = document.documentElement.scrollHeight - window.innerHeight;
  if (!footer) return pageEnd;
  const footerTop = footer.getBoundingClientRect().top + window.scrollY;
  return Math.min(pageEnd, footerTop - window.innerHeight);
}

function readTarget(): number {
  const length = climbLength();
  if (length <= 0) return 0;
  return Math.min(1, Math.max(0, window.scrollY / length));
}

function readFooterOverlap(): number {
  if (!footer) return 0;
  return Math.max(0, Math.round(window.innerHeight - footer.getBoundingClientRect().top));
}

function emit(): void {
  listeners.forEach((listener) => listener(state));
}

function tick(now: number): void {
  const dt = Math.min(MAX_FRAME_SECONDS, Math.max(0.001, (now - lastTime) / 1000));
  lastTime = now;
  const blend = 1 - Math.exp(-SMOOTHING_PER_SECOND * dt);
  const next = state.progress + (target - state.progress) * blend;
  const settled = Math.abs(target - next) < SETTLE_EPSILON;
  const progress = settled ? target : next;
  state = { ...state, progress, speed: settled ? 0 : Math.abs(progress - state.progress) / dt };
  emit();
  frame = settled ? 0 : requestAnimationFrame(tick);
}

function kick(): void {
  target = readTarget();
  // The footer overlap follows the scroll exactly, without smoothing.
  const footerOverlap = readFooterOverlap();
  if (footerOverlap !== state.footerOverlap) {
    state = { ...state, footerOverlap };
    if (frame === 0) emit();
  }
  if (frame === 0 && target !== state.progress) {
    lastTime = performance.now();
    frame = requestAnimationFrame(tick);
  }
}

function attach(): () => void {
  footer = document.querySelector("body > footer");
  // Start where the page already is (a reload mid-page), without a catch-up walk.
  target = readTarget();
  state = { progress: target, speed: 0, footerOverlap: readFooterOverlap() };

  const onChange = () => kick();
  window.addEventListener("scroll", onChange, { passive: true });
  window.addEventListener("resize", onChange);
  // The document grows as the catalog streams in and images load.
  const observer = new ResizeObserver(onChange);
  observer.observe(document.body);

  return () => {
    window.removeEventListener("scroll", onChange);
    window.removeEventListener("resize", onChange);
    observer.disconnect();
    if (frame !== 0) cancelAnimationFrame(frame);
    frame = 0;
    footer = null;
  };
}

/** Listen to smoothed progress. Calls back once right away with the current value. */
export function subscribeProgress(listener: Listener): () => void {
  if (listeners.size === 0) detach = attach();
  listeners.add(listener);
  listener(state);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && detach) {
      detach();
      detach = null;
    }
  };
}
