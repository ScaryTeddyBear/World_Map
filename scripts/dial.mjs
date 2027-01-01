// dial.mjs - turn the one-piece sky dial and shade its moon.

/** Path for the lit part of a moon of radius r. phase: 0 new, 0.25 first quarter, 0.5 full. */
export function litPath(phase, r) {
  const p = ((phase % 1) + 1) % 1;
  if (p === 0) return "";
  const c = Math.cos(2 * Math.PI * p), waxing = p <= 0.5;
  return `M0 ${-r}A${r} ${r} 0 0 ${waxing ? 1 : 0} 0 ${r}A${Math.abs(c) * r} ${r} 0 0 ${(c > 0) === waxing ? 0 : 1} 0 ${-r}`;
}

/** Degrees clockwise. The art shows noon with the sun at the bottom; 6 am puts it on the left. */
export const dialAngle = (hour) => (12 - hour) * 15;

/** @param {number|null} phase  null until a calendar module supplies one: the moon art is shown unshaded. */
export function drawDial(hour, phase) {
  const root = document.querySelector("#blank-world-hud .bw-dial");
  if (!root) return;
  const a = dialAngle(hour);
  root.querySelector(".bw-turn").setAttribute("transform", `rotate(${a} 512 512)`);
  // Counter-turn the shadow so its lit side reads the right way round on screen.
  const shadow = root.querySelector(".bw-shadow");
  shadow.setAttribute("transform", `translate(512 64) rotate(${-a})`);
  // The shadow of a phase has the same shape as the light half a cycle later.
  shadow.setAttribute("d", phase === null ? "" : litPath(phase + 0.5, 44));
}
