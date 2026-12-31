export function blendHue(from: number, to: number, progress: number) {
  const p = Math.max(0, Math.min(1, progress)),
    delta = ((to - from + 540) % 360) - 180;
  return (((from + delta * p) % 360) + 360) % 360;
}

/** Choose a dominant chromatic family instead of averaging opposing hues to grey. */
export function artworkColor(pixels: Uint8ClampedArray): { hue: number; saturation: number } {
  const bins = Array.from({ length: 24 }, () => ({ weight: 0, x: 0, y: 0, saturation: 0 }));
  for (let i = 0; i + 3 < pixels.length; i += 4) {
    const alpha = pixels[i + 3] / 255;
    const r = pixels[i] / 255,
      g = pixels[i + 1] / 255,
      b = pixels[i + 2] / 255;
    const max = Math.max(r, g, b),
      min = Math.min(r, g, b),
      chroma = max - min;
    const light = (max + min) / 2;
    if (alpha < 0.2 || chroma < 0.045 || light < 0.035 || light > 0.97) continue;
    const saturation = chroma / (1 - Math.abs(2 * light - 1));
    let hue =
      max === r ? ((g - b) / chroma) % 6 : max === g ? (b - r) / chroma + 2 : (r - g) / chroma + 4;
    hue = (hue * 60 + 360) % 360;
    const weight = alpha * chroma * (0.3 + 0.7 * (1 - Math.abs(2 * light - 1)));
    const bin = bins[Math.floor(hue / 15) % bins.length];
    const angle = (hue * Math.PI) / 180;
    bin.weight += weight;
    bin.x += Math.cos(angle) * weight;
    bin.y += Math.sin(angle) * weight;
    bin.saturation += saturation * weight;
  }
  let winner = 0,
    highest = 0;
  for (let i = 0; i < bins.length; i++) {
    const score = bins[i].weight + (bins[(i + 23) % 24].weight + bins[(i + 1) % 24].weight) * 0.5;
    if (score > highest) {
      highest = score;
      winner = i;
    }
  }
  if (!highest) return { hue: 226, saturation: 8 };
  const neighbours = [bins[(winner + 23) % 24], bins[winner], bins[(winner + 1) % 24]];
  const weight = neighbours.reduce((sum, bin) => sum + bin.weight, 0);
  const x = neighbours.reduce((sum, bin) => sum + bin.x, 0);
  const y = neighbours.reduce((sum, bin) => sum + bin.y, 0);
  const sat = neighbours.reduce((sum, bin) => sum + bin.saturation, 0) / weight;
  return {
    hue: Math.round(((Math.atan2(y, x) * 180) / Math.PI + 360) % 360) % 360,
    saturation: Math.min(48, Math.max(24, Math.round(sat * 48))),
  };
}

/** Deterministic 0–359 hue for a stable string; Wave icons and tints share it. */
export function hashHue(id: string): number {
  let hash = 2166136261;
  for (const c of id) hash = Math.imul(hash ^ c.charCodeAt(0), 16777619) >>> 0;
  return (hash >>> 8) % 360;
}
