/**
 * Pip, drawn as a handbell (Blaine, 3 December 2026: the smiley ball out, the
 * bell from Gemini's options in). One drawing for the three places Pip shows:
 * PipFace.svelte (the big one), pitch-guide.ts (on the score) and
 * challenge/scene.ts (the /challenge video's canvas).
 *
 * Drawn in its own units, about 46 from the middle to the rim (the old ball's
 * radius), so a caller scales by R / 46. Far off it tips over in peach with a
 * frown, near it nearly stands in butter with an "o" and a small rumble, in
 * tune it stands straight in mint with a gold clapper, shut happy eyes, rosy
 * cheeks and two ringing waves.
 */

export type BellZone = "far" | "near" | "in";

export const BELL_UNIT = 46;
const INK = "#15213a";
const FILL: Record<BellZone, string> = { in: "#2fb383", near: "#ffcf33", far: "#ff8a66" };
const DOME = "M0 -31C21 -31 30 -14 32 8C33 18 38 23 41 27C42 31 38 33 33 33L-33 33C-38 33 -42 31 -41 27C-38 23 -33 18 -32 8C-30 -14 -21 -31 0 -31Z";
const HAPPY_EYES = "M-18 2Q-12 -6 -6 2M6 2Q12 -6 18 2";
const SMILE = "M-7 12Q0 19 7 12";
const FROWN = "M-6 15Q0 11 6 15";
const WAVES = "M-44 -14Q-54 -2 -44 10M44 -14Q54 -2 44 10";
const RUMBLE = "M43 -12Q51 -2 43 8";

const TILT: Record<BellZone, number> = { far: -13, near: -4, in: 0 };
const CLAPPER_X: Record<BellZone, number> = { far: 9, near: 3, in: 0 };

/**
 * The bell as SVG markup in bell units. `look` (-1 up, 1 down) moves the eyes
 * toward the note; `glow` adds the pale disc behind it (the big one only).
 */
export function bellSvg(zone: BellZone, look = 0, glow = false): string {
  const inTune = zone === "in";
  const eyeY = -2 + look * 3;
  const out: string[] = [];
  if (glow && inTune) out.push(`<circle cy="4" r="46" fill="#bdebd9" opacity=".72"/>`);
  if (inTune) out.push(`<path d="${WAVES}" fill="none" stroke="#2fb383" stroke-width="5.5" stroke-linecap="round"/>`);
  if (zone === "near") out.push(`<path d="${RUMBLE}" fill="none" stroke="${INK}" stroke-width="4.5" stroke-linecap="round" opacity=".65"/>`);
  out.push(`<g transform="rotate(${TILT[zone]})">`);
  out.push(`<circle cy="-39" r="8" fill="none" stroke="${INK}" stroke-width="5.5"/>`);
  out.push(`<circle cx="${CLAPPER_X[zone]}" cy="36" r="${inTune ? 9.5 : 9}" fill="${inTune ? "#ffcf33" : "#fff"}" stroke="${INK}" stroke-width="5.5"/>`);
  out.push(`<path d="${DOME}" fill="${FILL[zone]}" stroke="${INK}" stroke-width="6" stroke-linejoin="round"/>`);
  if (inTune) {
    out.push(`<path d="${HAPPY_EYES}" fill="none" stroke="${INK}" stroke-width="5" stroke-linecap="round"/>`);
    out.push(`<circle cx="-21" cy="11" r="4.5" fill="#ff8a66" opacity=".55"/><circle cx="21" cy="11" r="4.5" fill="#ff8a66" opacity=".55"/>`);
    out.push(`<path d="${SMILE}" fill="none" stroke="${INK}" stroke-width="4.8" stroke-linecap="round"/>`);
  } else {
    out.push(`<circle cx="-12" cy="${eyeY}" r="4.3" fill="${INK}"/><circle cx="12" cy="${eyeY}" r="4.3" fill="${INK}"/>`);
    out.push(zone === "near"
      ? `<circle cy="14" r="4.4" fill="${INK}"/>`
      : `<path d="${FROWN}" fill="none" stroke="${INK}" stroke-width="4.6" stroke-linecap="round"/>`);
  }
  out.push(`</g>`);
  return out.join("");
}

/** The same bell on a canvas, centred on the current origin, `R` from the middle to the rim. */
export function drawBell(ctx: CanvasRenderingContext2D, R: number, zone: BellZone, look = 0) {
  const inTune = zone === "in";
  const k = R / BELL_UNIT;
  ctx.save();
  ctx.scale(k, k);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (inTune) {
    ctx.strokeStyle = "#2fb383"; ctx.lineWidth = 5.5; ctx.stroke(new Path2D(WAVES));
  } else if (zone === "near") {
    ctx.globalAlpha *= 0.65;
    ctx.strokeStyle = INK; ctx.lineWidth = 4.5; ctx.stroke(new Path2D(RUMBLE));
    ctx.globalAlpha /= 0.65;
  }
  ctx.rotate((TILT[zone] * Math.PI) / 180);
  const dot = (x: number, y: number, r: number, fill: string | null, stroke?: number) => {
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = INK; ctx.lineWidth = stroke; ctx.stroke(); }
  };
  dot(0, -39, 8, null, 5.5);
  dot(CLAPPER_X[zone], 36, inTune ? 9.5 : 9, inTune ? "#ffcf33" : "#fff", 5.5);
  const dome = new Path2D(DOME);
  if (inTune) { ctx.shadowColor = "rgba(47,179,131,.55)"; ctx.shadowBlur = R * 0.9; }
  ctx.fillStyle = FILL[zone]; ctx.fill(dome);
  ctx.shadowBlur = 0;
  ctx.strokeStyle = INK; ctx.lineWidth = 6; ctx.stroke(dome);
  if (inTune) {
    ctx.lineWidth = 5; ctx.stroke(new Path2D(HAPPY_EYES));
    ctx.globalAlpha *= 0.55;
    dot(-21, 11, 4.5, "#ff8a66"); dot(21, 11, 4.5, "#ff8a66");
    ctx.globalAlpha /= 0.55;
    ctx.lineWidth = 4.8; ctx.stroke(new Path2D(SMILE));
  } else {
    const y = -2 + look * 3;
    dot(-12, y, 4.3, INK); dot(12, y, 4.3, INK);
    if (zone === "near") dot(0, 14, 4.4, INK);
    else { ctx.lineWidth = 4.6; ctx.stroke(new Path2D(FROWN)); }
  }
  ctx.restore();
}
