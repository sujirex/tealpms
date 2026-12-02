/**
 * Ship drawings coloured by progress: a profile (side elevation) and a main-deck plan.
 * Geometry is schematic, scaled from LOA, beam, depth and draught (vertical exaggerated ×1.6 so the
 * hull reads at this width). Zones are bands along the length (fractions of LOA from aft) clipped to
 * the hull, the deck strip or the superstructure.
 */
import type { ZoneStat } from '../derive';
import type { Vessel } from '../model';
import { esc } from '../fmt';

const X0 = 70, X1 = 930;                         // aft perpendicular … fore perpendicular in px
const X = (f: number) => X0 + (X1 - X0) * f;
const shade = (p: number) => `color-mix(in srgb, var(--action) ${Math.round(8 + 0.72 * Math.min(100, Math.max(0, p)))}%, var(--card))`;
const tip = (z: ZoneStat) =>
  `${z.zone.code} · ${z.zone.name}\nProgress ${z.pct.toFixed(0)}% (planned ${z.planned.toFixed(0)}%)\n${z.tasks.length} work packages · blocks ${z.zone.blocks}${z.openPunch ? `\nOpen punch items: ${z.openPunch}${z.openA ? ` (${z.openA} category A)` : ''}` : ''}${z.rejected ? `\nRejected inspections: ${z.rejected}` : ''}`;
const flag = (z: ZoneStat) => (z.openA || z.rejected ? 'z-bad' : z.pct < z.planned - 5 ? 'z-warn' : '');

export function profile(v: Vessel, zones: ZoneStat[], sel?: string | null) {
  const KEEL = 236;
  const depthPx = Math.min(130, Math.max(80, (v.depth / v.loa) * (X1 - X0) * 1.6));
  const D = KEEL - depthPx;                                  // main deck at midship
  const deck = (f: number) => D - 12 * Math.pow(f, 3) - 4 * Math.pow(1 - f, 6);
  const WL = KEEL - depthPx * Math.min(0.95, v.draught / v.depth);
  const fcTop = deck(1) - 20;
  const hull = [
    `M${X(-0.012)},${deck(0) - 2}`, `L${X(-0.018)},${D + depthPx * 0.38}`,
    `C${X(-0.012)},${KEEL - 18} ${X(0.03)},${KEEL - 4} ${X(0.08)},${KEEL}`,
    `L${X(0.9)},${KEEL}`,
    `C${X(0.97)},${KEEL} ${X(1.025)},${KEEL - 6} ${X(1.028)},${KEEL - 24}`,      // bulbous bow
    `C${X(1.03)},${KEEL - 42} ${X(1.0)},${KEEL - 44} ${X(0.995)},${KEEL - 52}`,
    `L${X(1.035)},${fcTop}`, `L${X(0.9)},${fcTop}`, `L${X(0.9)},${deck(0.9)}`,
    ...Array.from({ length: 19 }, (_, i) => { const f = 0.9 - i * 0.05; return `L${X(Math.max(0, f))},${deck(Math.max(0, f))}`; }),
    `L${X(-0.012)},${deck(0) - 2}`, 'Z'].join(' ');

  // superstructure: poop + three tiers + wheelhouse, aft
  const sx0 = X(0.025), sx1 = X(0.205);
  const tiers = [[X(-0.012), X(0.24), 18], [sx0 + 6, sx1, 17], [sx0 + 14, sx1 - 8, 17], [sx0 + 22, sx1 - 16, 17], [sx0 + 18, sx1 - 4, 15]];
  let y = deck(0.1);
  const tierRects = tiers.map(([a, b, h]) => { y -= h; return `<rect x="${a}" y="${y}" width="${b - a}" height="${h}" />`; }).join('');
  const topY = y;
  const superZone = zones.find((z) => z.zone.level === 'super');
  const deckZone = zones.find((z) => z.zone.level === 'deck');

  const hullZones = zones.filter((z) => z.zone.level === 'hull').map((z) => {
    const a = X(z.zone.x0), b = X(z.zone.x1 + (z.zone.x1 >= 1 ? 0.05 : 0)) , a2 = z.zone.x0 <= 0 ? X(-0.05) : a;
    return `<g class="zone ${flag(z)}${sel === z.zone.id ? ' sel' : ''}" data-zone="${z.zone.id}" tabindex="0" role="button" aria-label="${esc(tip(z).replace(/\n/g, '. '))}" data-tip="${esc(tip(z))}">
      <rect x="${a2}" y="${fcTop - 4}" width="${b - a2}" height="${KEEL - fcTop + 6}" clip-path="url(#hullclip)" style="fill:${shade(z.pct)}" />
      <text x="${(a + Math.min(b, X(1))) / 2}" y="${(D + KEEL) / 2 + 2}" class="zl mid">${esc(z.zone.code)}</text>
      <text x="${(a + Math.min(b, X(1))) / 2}" y="${(D + KEEL) / 2 + 17}" class="zp mid">${z.pct.toFixed(0)}%</text>
    </g>`;
  }).join('');
  // tank and compartment bulkheads
  const bh = [...new Set(zones.filter((z) => z.zone.level === 'hull').flatMap((z) => [z.zone.x0, z.zone.x1]))].filter((f) => f > 0 && f < 1)
    .map((f) => `<line x1="${X(f)}" y1="${deck(f)}" x2="${X(f)}" y2="${KEEL}" class="bh" />`).join('');
  const tankSplits = zones.filter((z) => /^CT/.test(z.zone.code)).map((z) => { const m = X((z.zone.x0 + z.zone.x1) / 2); return `<line x1="${m}" y1="${deck((z.zone.x0 + z.zone.x1) / 2) + 2}" x2="${m}" y2="${KEEL - 14}" class="bh thin" />`; }).join('');
  const dbl = `<line x1="${X(0.03)}" y1="${KEEL - 12}" x2="${X(0.93)}" y2="${KEEL - 12}" class="bh thin" />`;

  const deckBand = deckZone ? `<g class="zone ${flag(deckZone)}${sel === deckZone.zone.id ? ' sel' : ''}" data-zone="${deckZone.zone.id}" tabindex="0" role="button" aria-label="${esc(tip(deckZone).replace(/\n/g, '. '))}" data-tip="${esc(tip(deckZone))}">
      <rect x="${X(deckZone.zone.x0)}" y="${D - 22}" width="${X(deckZone.zone.x1) - X(deckZone.zone.x0)}" height="12" rx="3" style="fill:${shade(deckZone.pct)}" class="deckzone" />
      ${[0.3, 0.42, 0.55, 0.68, 0.8].map((f) => `<line x1="${X(f)}" y1="${D - 8}" x2="${X(f)}" y2="${deck(f)}" class="pipe-post" />`).join('')}
      <line x1="${X(deckZone.zone.x0) + 4}" y1="${D - 16}" x2="${X(deckZone.zone.x1) - 4}" y2="${D - 16}" class="pipe" />
      <text x="${X((deckZone.zone.x0 + deckZone.zone.x1) / 2)}" y="${D - 28}" class="zl mid">${esc(deckZone.zone.code)} · ${deckZone.pct.toFixed(0)}%</text>
    </g>` : '';
  const sup = superZone ? `<g class="zone ${flag(superZone)}${sel === superZone.zone.id ? ' sel' : ''}" data-zone="${superZone.zone.id}" tabindex="0" role="button" aria-label="${esc(tip(superZone).replace(/\n/g, '. '))}" data-tip="${esc(tip(superZone))}" style="fill:${shade(superZone.pct)}">
      ${tierRects}
      <text x="${(sx0 + sx1) / 2 + 6}" y="${topY + 32}" class="zl mid">${esc(superZone.zone.code)}</text>
      <text x="${(sx0 + sx1) / 2 + 6}" y="${topY + 47}" class="zp mid">${superZone.pct.toFixed(0)}%</text>
    </g>` : `<g class="plain">${tierRects}</g>`;
  const windows = Array.from({ length: 6 }, (_, i) => `<rect x="${sx0 + 34 + i * 18}" y="${topY + 4}" width="10" height="6" class="win" />`).join('');
  const funnel = `<path d="M${X(0.055)},${topY + 15} L${X(0.06)},${topY - 26} L${X(0.098)},${topY - 26} L${X(0.105)},${topY + 15} Z" class="funnel" />`;
  const mast = `<line x1="${X(0.15)}" y1="${topY}" x2="${X(0.15)}" y2="${topY - 34}" class="mast" /><line x1="${X(0.135)}" y1="${topY - 24}" x2="${X(0.165)}" y2="${topY - 24}" class="mast" />`;
  const foreMast = `<line x1="${X(0.95)}" y1="${fcTop}" x2="${X(0.95)}" y2="${fcTop - 40}" class="mast" />`;
  const prop = `<ellipse cx="${X(0.012)}" cy="${KEEL - 24}" rx="5" ry="20" class="prop" /><rect x="${X(-0.03)}" y="${KEEL - 52}" width="9" height="42" rx="2" class="rudder" />`;

  // progress strip under the hull: actual bar with planned tick per hull zone
  const strip = zones.filter((z) => z.zone.level !== 'deck').map((z) => {
    const a = X(Math.max(0, z.zone.x0)) + 3, w = X(Math.min(1, z.zone.x1)) - X(Math.max(0, z.zone.x0)) - 6, yy = z.zone.level === 'super' ? KEEL + 34 : KEEL + 16;
    return `<g class="strip"><rect x="${a}" y="${yy}" width="${w}" height="7" rx="3.5" class="track" /><rect x="${a}" y="${yy}" width="${(w * Math.min(100, z.pct)) / 100}" height="7" rx="3.5" class="fill" /><line x1="${a + (w * Math.min(100, z.planned)) / 100}" y1="${yy - 3}" x2="${a + (w * Math.min(100, z.planned)) / 100}" y2="${yy + 10}" class="plan" /></g>`;
  }).join('');

  return `<svg class="ship" viewBox="20 ${topY - 50} 960 ${KEEL + 66 - topY + 50}" role="group" aria-label="Profile of ${esc(v.name)} with progress by zone">
    <defs><clipPath id="hullclip"><path d="${hull}" /></clipPath></defs>
    <line x1="${X(-0.06)}" y1="${WL}" x2="${X(1.06)}" y2="${WL}" class="wl" />
    ${hullZones}
    <path d="${hull}" class="hull" />
    ${bh}${tankSplits}${dbl}
    ${deckBand}${sup}${windows}${funnel}${mast}${foreMast}${prop}
    ${strip}
    <text x="${X(-0.055)}" y="${WL - 5}" class="cap">WL ${v.draught} m</text>
    <text x="${X(0)}" y="${KEEL + 58}" class="cap">AP</text><text x="${X(1)}" y="${KEEL + 58}" class="cap end">FP</text>
    <text x="${X(0.5)}" y="${KEEL + 58}" class="cap mid">LOA ${v.loa} m · B ${v.beam} m · D ${v.depth} m · bar = done, tick = planned today</text>
  </svg>`;
}

export function plan(v: Vessel, zones: ZoneStat[], sel?: string | null) {
  const CY = 95, half = Math.min(78, Math.max(48, ((v.beam / 2) / v.loa) * (X1 - X0)));
  const out = [
    `M${X(-0.012)},${CY - half * 0.78}`, `C${X(0.04)},${CY - half * 0.98} ${X(0.1)},${CY - half} ${X(0.16)},${CY - half}`,
    `L${X(0.74)},${CY - half}`, `C${X(0.88)},${CY - half} ${X(0.98)},${CY - half * 0.45} ${X(1.035)},${CY}`,
    `C${X(0.98)},${CY + half * 0.45} ${X(0.88)},${CY + half} ${X(0.74)},${CY + half}`, `L${X(0.16)},${CY + half}`,
    `C${X(0.1)},${CY + half} ${X(0.04)},${CY + half * 0.98} ${X(-0.012)},${CY + half * 0.78}`, 'Z'].join(' ');
  const hz = zones.filter((z) => z.zone.level === 'hull').map((z) => {
    const a = z.zone.x0 <= 0 ? X(-0.05) : X(z.zone.x0), b = z.zone.x1 >= 1 ? X(1.06) : X(z.zone.x1);
    const tanks = /^CT/.test(z.zone.code) ? `<line x1="${X(z.zone.x0)}" y1="${CY}" x2="${X(z.zone.x1)}" y2="${CY}" class="bh thin" /><line x1="${X((z.zone.x0 + z.zone.x1) / 2)}" y1="${CY - half}" x2="${X((z.zone.x0 + z.zone.x1) / 2)}" y2="${CY + half}" class="bh thin" />` : '';
    return `<g class="zone ${flag(z)}${sel === z.zone.id ? ' sel' : ''}" data-zone="${z.zone.id}" tabindex="-1" data-tip="${esc(tip(z))}">
      <rect x="${a}" y="${CY - half - 2}" width="${b - a}" height="${2 * half + 4}" clip-path="url(#deckclip)" style="fill:${shade(z.pct)}" />${tanks}
      <text x="${(Math.max(a, X(0)) + Math.min(b, X(1))) / 2}" y="${CY - half + 18}" class="zl mid">${esc(z.zone.code)}</text></g>`;
  }).join('');
  const bh = [...new Set(zones.filter((z) => z.zone.level === 'hull').flatMap((z) => [z.zone.x0, z.zone.x1]))].filter((f) => f > 0 && f < 1)
    .map((f) => `<line x1="${X(f)}" y1="${CY - half}" x2="${X(f)}" y2="${CY + half}" class="bh" />`).join('');
  const sup = zones.find((z) => z.zone.level === 'super');
  const supRect = sup ? `<rect x="${X(sup.zone.x0)}" y="${CY - half * 0.82}" width="${X(sup.zone.x1) - X(sup.zone.x0)}" height="${half * 1.64}" rx="4" class="supfoot zone ${flag(sup)}" data-zone="${sup.zone.id}" data-tip="${esc(tip(sup))}" /><text x="${(X(sup.zone.x0) + X(sup.zone.x1)) / 2}" y="${CY + half * 0.82 - 8}" class="zl mid">${esc(sup.zone.code)} above</text>` : '';
  const dz = zones.find((z) => z.zone.level === 'deck');
  const pipe = dz ? `<line x1="${X(dz.zone.x0)}" y1="${CY + 10}" x2="${X(dz.zone.x1)}" y2="${CY + 10}" class="pipe" /><line x1="${X(0.55)}" y1="${CY - half + 6}" x2="${X(0.55)}" y2="${CY + half - 6}" class="pipe" /><text x="${X(0.55) + 6}" y="${CY + half - 10}" class="cap">manifold</text>` : '';
  return `<svg class="ship plan" viewBox="20 ${CY - half - 22} 960 ${2 * half + 44}" role="group" aria-label="Main deck plan with progress by zone">
    <defs><clipPath id="deckclip"><path d="${out}" /></clipPath></defs>
    ${hz}<path d="${out}" class="hull" />${bh}${supRect}${pipe}
    <text x="${X(-0.01)}" y="${CY - half - 8}" class="cap">PORT</text><text x="${X(-0.01)}" y="${CY + half + 16}" class="cap">STARBOARD</text>
  </svg>`;
}
