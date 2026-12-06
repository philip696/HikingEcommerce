// Decides whether this browser should get the 3D scene or the static SVG.

type NavigatorHints = Navigator & {
  deviceMemory?: number;
  connection?: { saveData?: boolean };
};

const MIN_CORES = 4;
const MIN_MEMORY_GB = 2;

export function canRender3D(): boolean {
  const nav = navigator as NavigatorHints;
  if (nav.connection?.saveData) return false;
  if ((nav.hardwareConcurrency ?? MIN_CORES) < MIN_CORES) return false;
  if ((nav.deviceMemory ?? MIN_MEMORY_GB) < MIN_MEMORY_GB) return false;
  try {
    // A software renderer counts as a weak device.
    const canvas = document.createElement("canvas");
    const options: WebGLContextAttributes = { failIfMajorPerformanceCaveat: true };
    const gl: WebGLRenderingContext | WebGL2RenderingContext | null =
      canvas.getContext("webgl2", options) ?? canvas.getContext("webgl", options);
    if (!gl) return false;
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return true;
  } catch (error: unknown) {
    console.warn("Mountain backdrop: WebGL check failed, using the static backdrop.", error);
    return false;
  }
}

/** Runs `run` once the page has loaded and the main thread is idle. */
export function afterPageSettles(run: () => void): () => void {
  let idle = 0;
  let timer = 0;
  const schedule = () => {
    if (typeof window.requestIdleCallback === "function") {
      idle = window.requestIdleCallback(run, { timeout: 2500 });
    } else {
      timer = window.setTimeout(run, 300);
    }
  };
  if (document.readyState === "complete") schedule();
  else window.addEventListener("load", schedule, { once: true });
  return () => {
    window.removeEventListener("load", schedule);
    if (idle && typeof window.cancelIdleCallback === "function") window.cancelIdleCallback(idle);
    if (timer) window.clearTimeout(timer);
  };
}
