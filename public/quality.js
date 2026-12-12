// Keeps the City smooth on machines it's heavy for: while frames come slow,
// the canvas is drawn at a lower resolution, a step at a time, down to one
// pixel per screen pixel; with room to spare it goes back up, but never to a
// step that was too slow before. On a high-density screen that's most of the
// work a frame takes (the City draws at up to twice the screen's size, with
// antialiasing and soft shadows).
//
// It wraps the City's renderer from outside, as the City's own files stay as
// they are (see AGENTS.md).

const STEP = 0.25; // how much the pixel ratio changes at a time
const WINDOW = 2000; // ms of frames looked at before deciding
const SLOW = 1000 / 45; // ms a frame: slower than 45 a second on average...
const SLOW_WINDOWS = 2; // ...this many windows running (not one busy moment), go down a step
const QUICK = 1000 / 57; // ms a frame: quicker than 57 a second...
const QUICK_WINDOWS = 3; // ...this many windows running, go back up a step
const PAUSE = 250; // ms: a gap this long is a pause (hidden, stopped), not a slow frame

/** Watches `city`'s frames and sets its renderer's pixel ratio to keep them smooth. */
export function keepSmooth(city) {
  const renderer = city.renderer;
  const best = renderer.getPixelRatio(); // what the City chose: the screen's, up to 2
  const lowest = Math.min(1, best);
  let ratio = best;
  let ceiling = best; // the highest that's been quick enough
  let last = 0;
  let sum = 0;
  let frames = 0;
  let started = 0;
  let quickRun = 0;
  let slowRun = 0;

  const set = (next) => {
    ratio = next;
    renderer.setPixelRatio(ratio);
    // setPixelRatio sizes the canvas again at its CSS size, as the City's ResizeObserver does.
    const canvas = renderer.domElement;
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
  };

  const render = renderer.render.bind(renderer);
  renderer.render = (scene, camera) => {
    render(scene, camera);
    if (scene !== city.scene) return;
    const now = performance.now();
    const gap = now - last;
    last = now;
    if (gap > PAUSE || document.hidden) {
      sum = frames = 0;
      started = now;
      return;
    }
    sum += gap;
    frames++;
    if (now - started < WINDOW) return;
    const average = sum / frames;
    sum = frames = 0;
    started = now;
    if (average > SLOW && ratio > lowest) {
      quickRun = 0;
      if (++slowRun >= SLOW_WINDOWS) {
        slowRun = 0;
        ceiling = Math.max(lowest, ratio - STEP); // that one was too slow
        set(ceiling);
      }
    } else if (average < QUICK && ratio < ceiling) {
      slowRun = 0;
      if (++quickRun >= QUICK_WINDOWS) {
        quickRun = 0;
        set(Math.min(ceiling, ratio + STEP));
      }
    } else quickRun = slowRun = 0;
  };

  return {
    /** The pixel ratio it draws at now, and the highest it may go back up to. */
    stats: () => ({ ratio, ceiling, best }),
  };
}
