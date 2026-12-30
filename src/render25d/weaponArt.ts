import type { FighterBody } from '../physics/engine';

/**
 * V2 layered 2.5D weapon art. Every weapon is drawn as a stack of depth passes
 * (dark side wall -> metallic face -> top highlight -> glow edge -> ink outline)
 * so silhouettes stay razor-sharp at phone size and in the 1920x1080 asset sheet.
 * Called inside the body-translated context of spriteStack.drawWeapon().
 */

const INK = '#141824';

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const n = Number.parseInt(full, 16);
  if (!Number.isFinite(n)) return [255, 255, 255];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgba(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${alpha})`;
}

function shade(hex: string, factor: number): string {
  const [r, g, b] = hexToRgb(hex);
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v * factor)));
  return `rgb(${c(r)},${c(g)},${c(b)})`;
}

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

/** Leaf-shaped broad blade from x0 (flat base) to x1 (pointed tip). */
function bladePath(ctx: CanvasRenderingContext2D, x0: number, x1: number, halfW: number): void {
  const L = x1 - x0;
  ctx.beginPath();
  ctx.moveTo(x0, -halfW * 0.58);
  ctx.lineTo(x0 + L * 0.16, -halfW);
  ctx.lineTo(x0 + L * 0.7, -halfW * 0.84);
  ctx.quadraticCurveTo(x0 + L * 0.93, -halfW * 0.36, x1, 0);
  ctx.quadraticCurveTo(x0 + L * 0.93, halfW * 0.36, x0 + L * 0.7, halfW * 0.84);
  ctx.lineTo(x0 + L * 0.16, halfW);
  ctx.lineTo(x0, halfW * 0.58);
  ctx.closePath();
}

function glossDot(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, alpha = 0.9): void {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = `rgba(255,255,255,${alpha})`;
  ctx.fill();
}

export function drawWeaponArt(ctx: CanvasRenderingContext2D, body: FighterBody, time: number): boolean {
  const kit = body.kit;
  const w = kit.weapon;
  const arch = kit.archetype;
  const s = body.sizeMult;
  const O = w.orbit * s;
  const T = (w.orbit + w.reach) * s;
  const color = body.color;
  const accent = body.accent;
  const ink = INK;

  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  switch (kit.behavior) {
    /* ------------------------------- BOW ------------------------------- */
    case 'bow': {
      ctx.rotate(body.weaponAngle);
      ctx.translate(O, 0);
      const h = w.reach * s * 1.5;
      const bx = -h * 0.4;
      // Bow shape helper (limbs + recurve tips).
      const limb = (ox: number, oy: number, fill: string | CanvasGradient, lw: number, strokeInk: boolean) => {
        ctx.save();
        ctx.translate(ox, oy);
        ctx.beginPath();
        ctx.moveTo(bx, -h);
        ctx.bezierCurveTo(bx + h * 1.2, -h * 0.82, bx + h * 1.05, -h * 0.3, bx + h * 0.6, 0);
        ctx.bezierCurveTo(bx + h * 1.05, h * 0.3, bx + h * 1.2, h * 0.82, bx, h);
        ctx.lineWidth = lw;
        ctx.strokeStyle = strokeInk ? ink : fill;
        ctx.stroke();
        // Recurve tips.
        ctx.beginPath();
        ctx.moveTo(bx, -h);
        ctx.lineTo(bx + h * 0.22, -h * 1.12);
        ctx.moveTo(bx, h);
        ctx.lineTo(bx + h * 0.22, h * 1.12);
        ctx.lineWidth = lw * 0.72;
        ctx.stroke();
        ctx.restore();
      };
      // 2.5D depth pass, then coloured limb with gradient face, then highlight.
      limb(5 * s, 6 * s, shade(color, 0.5), 17 * s, true);
      limb(0, 0, ink, 19 * s, true);
      const lg = ctx.createLinearGradient(bx, -h, bx + h, 0);
      lg.addColorStop(0, shade(color, 1.35));
      lg.addColorStop(0.5, color);
      lg.addColorStop(1, shade(color, 0.72));
      limb(0, 0, lg, 12.5 * s, false);
      // Accent inlay on the belly + gold limb tips.
      ctx.beginPath();
      ctx.moveTo(bx + h * 0.5, -h * 0.78);
      ctx.quadraticCurveTo(bx + h * 0.86, 0, bx + h * 0.5, h * 0.78);
      ctx.strokeStyle = rgba(accent, 0.95);
      ctx.lineWidth = 3.6 * s;
      ctx.stroke();
      for (const sy of [-1, 1]) {
        ctx.beginPath();
        ctx.arc(bx + h * 0.22, sy * h * 1.12, 5 * s, 0, Math.PI * 2);
        ctx.fillStyle = '#ffcf3f';
        ctx.fill();
        ctx.lineWidth = 2.5 * s;
        ctx.strokeStyle = ink;
        ctx.stroke();
      }
      // Grip wrap.
      rr(ctx, bx + h * 0.42, -17 * s, 15 * s, 34 * s, 6 * s);
      ctx.fillStyle = '#3a2a1c';
      ctx.fill();
      ctx.lineWidth = 3 * s;
      ctx.strokeStyle = ink;
      ctx.stroke();
      ctx.fillStyle = '#ffcf3f';
      ctx.fillRect(bx + h * 0.42 + 3 * s, -8 * s, 9 * s, 5 * s);
      ctx.fillRect(bx + h * 0.42 + 3 * s, 3 * s, 9 * s, 5 * s);
      // String.
      ctx.beginPath();
      ctx.moveTo(bx + h * 0.22, -h * 1.12);
      ctx.lineTo(bx - h * 0.02, 0);
      ctx.lineTo(bx + h * 0.22, h * 1.12);
      ctx.strokeStyle = '#f7efd9';
      ctx.lineWidth = 2.8 * s;
      ctx.stroke();
      // Nocked arrow.
      const ax0 = bx - h * 0.02;
      const ax1 = bx + h * 0.98;
      ctx.beginPath();
      ctx.moveTo(ax0, 0);
      ctx.lineTo(ax1 - 14 * s, 0);
      ctx.strokeStyle = ink;
      ctx.lineWidth = 8 * s;
      ctx.stroke();
      ctx.strokeStyle = accent;
      ctx.lineWidth = 4.4 * s;
      ctx.stroke();
      // Broadhead.
      ctx.beginPath();
      ctx.moveTo(ax1 + 16 * s, 0);
      ctx.lineTo(ax1 - 18 * s, -13 * s);
      ctx.lineTo(ax1 - 8 * s, 0);
      ctx.lineTo(ax1 - 18 * s, 13 * s);
      ctx.closePath();
      const hg = ctx.createLinearGradient(ax1, -12 * s, ax1, 12 * s);
      hg.addColorStop(0, '#ffffff');
      hg.addColorStop(0.55, '#d7e2f2');
      hg.addColorStop(1, '#8fa2bf');
      ctx.fillStyle = hg;
      ctx.fill();
      ctx.lineWidth = 3.4 * s;
      ctx.strokeStyle = ink;
      ctx.stroke();
      // Fletching.
      for (const f of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(ax0 + 8 * s, 0);
        ctx.lineTo(ax0 + 34 * s, f * 14 * s);
        ctx.lineTo(ax0 + 46 * s, f * 3 * s);
        ctx.closePath();
        ctx.fillStyle = color;
        ctx.fill();
        ctx.lineWidth = 2.6 * s;
        ctx.strokeStyle = ink;
        ctx.stroke();
      }
      break;
    }

    /* ---------------------------- BOOMERANG ---------------------------- */
    case 'boomerang': {
      ctx.rotate(body.weaponAngle);
      ctx.translate(O, 0);
      const a = w.reach * s * 1.05;
      const boomPath = (ox: number, oy: number) => {
        ctx.beginPath();
        ctx.moveTo(ox - a * 0.34, oy - a);
        ctx.quadraticCurveTo(ox + a * 0.86, oy - a * 0.34, ox + a * 0.92, oy);
        ctx.quadraticCurveTo(ox + a * 0.86, oy + a * 0.34, ox - a * 0.34, oy + a);
        ctx.quadraticCurveTo(ox + a * 0.14, oy, ox - a * 0.34, oy - a);
        ctx.closePath();
      };
      // Depth pass.
      boomPath(5 * s, 7 * s);
      ctx.fillStyle = shade(color, 0.42);
      ctx.fill();
      ctx.lineWidth = 5 * s;
      ctx.strokeStyle = ink;
      ctx.stroke();
      // Face gradient.
      boomPath(0, 0);
      const bg = ctx.createLinearGradient(a * 0.9, -a, -a * 0.3, a);
      bg.addColorStop(0, '#fff6df');
      bg.addColorStop(0.22, accent);
      bg.addColorStop(0.62, color);
      bg.addColorStop(1, shade(color, 0.7));
      ctx.fillStyle = bg;
      ctx.fill();
      ctx.lineWidth = 4.6 * s;
      ctx.strokeStyle = ink;
      ctx.stroke();
      // Honed outer edge glint + inner accent sweep.
      ctx.beginPath();
      ctx.moveTo(-a * 0.2, -a * 0.82);
      ctx.quadraticCurveTo(a * 0.74, -a * 0.3, a * 0.8, 0);
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = 3.4 * s;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-a * 0.2, a * 0.78);
      ctx.quadraticCurveTo(a * 0.42, a * 0.24, a * 0.54, 0);
      ctx.strokeStyle = rgba(shade(color, 0.5), 0.9);
      ctx.lineWidth = 4 * s;
      ctx.stroke();
      // Center grip wrap + gold band.
      ctx.save();
      ctx.rotate(-0.78);
      rr(ctx, a * 0.5, -17 * s, 20 * s, 34 * s, 6 * s);
      ctx.fillStyle = '#3a2a1c';
      ctx.fill();
      ctx.lineWidth = 3.2 * s;
      ctx.strokeStyle = ink;
      ctx.stroke();
      ctx.fillStyle = '#ffcf3f';
      ctx.fillRect(a * 0.5 + 3 * s, -11 * s, 14 * s, 6 * s);
      ctx.fillRect(a * 0.5 + 3 * s, 4 * s, 14 * s, 6 * s);
      ctx.restore();
      // Twin gold blade studs at the tips.
      for (const sy of [-1, 1]) {
        ctx.beginPath();
        ctx.arc(-a * 0.26, sy * a * 0.88, 5.5 * s, 0, Math.PI * 2);
        ctx.fillStyle = '#ffe08a';
        ctx.fill();
        ctx.lineWidth = 2.6 * s;
        ctx.strokeStyle = ink;
        ctx.stroke();
      }
      break;
    }

    /* ------------------------------- LASER ------------------------------ */
    case 'laser': {
      ctx.save();
      ctx.translate(Math.cos(body.weaponAngle) * O, Math.sin(body.weaponAngle) * O - 8 * s);
      ctx.rotate(body.weaponAngle);
      const pulse = 0.5 + 0.5 * Math.sin(time * 8);
      // Lens halo.
      const halo = ctx.createRadialGradient(6 * s, 0, 4 * s, 0, 0, 54 * s);
      halo.addColorStop(0, rgba(accent, 0.55));
      halo.addColorStop(0.5, rgba(color, 0.28 + pulse * 0.12));
      halo.addColorStop(1, rgba(color, 0));
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(0, 0, 54 * s, 0, Math.PI * 2);
      ctx.fill();

      const prism = (oy: number, fill: string | CanvasGradient, lw: number, strokeInk: boolean) => {
        ctx.beginPath();
        ctx.moveTo(32 * s, 0);
        ctx.lineTo(4 * s, -27 * s);
        ctx.lineTo(-26 * s, 0);
        ctx.lineTo(4 * s, 27 * s);
        ctx.closePath();
        if (strokeInk) {
          ctx.lineWidth = lw;
          ctx.strokeStyle = ink;
          ctx.stroke();
        }
        ctx.fillStyle = fill;
        ctx.fill();
        void oy;
      };
      // Side wall (depth), face, facets.
      ctx.save();
      ctx.translate(0, 7 * s);
      prism(0, shade(color, 0.42), 6 * s, true);
      ctx.restore();
      const pg = ctx.createLinearGradient(-26 * s, -27 * s, 32 * s, 27 * s);
      pg.addColorStop(0, '#eafcff');
      pg.addColorStop(0.3, accent);
      pg.addColorStop(0.7, color);
      pg.addColorStop(1, shade(color, 0.62));
      prism(0, pg, 5.2 * s, true);
      // Facet cuts.
      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
      ctx.lineWidth = 2.4 * s;
      ctx.beginPath();
      ctx.moveTo(4 * s, -27 * s);
      ctx.lineTo(-8 * s, 0);
      ctx.lineTo(4 * s, 27 * s);
      ctx.moveTo(4 * s, -27 * s);
      ctx.lineTo(32 * s, 0);
      ctx.lineTo(4 * s, 27 * s);
      ctx.stroke();
      // Inner crystal core.
      ctx.beginPath();
      ctx.moveTo(24 * s, 0);
      ctx.lineTo(2 * s, -13 * s);
      ctx.lineTo(-14 * s, 0);
      ctx.lineTo(2 * s, 13 * s);
      ctx.closePath();
      const cg = ctx.createLinearGradient(-14 * s, 0, 24 * s, 0);
      cg.addColorStop(0, '#ffffff');
      cg.addColorStop(0.6, '#d8fbff');
      cg.addColorStop(1, accent);
      ctx.fillStyle = cg;
      ctx.fill();
      ctx.lineWidth = 2.6 * s;
      ctx.strokeStyle = ink;
      ctx.stroke();
      // Emitter lens + highlight.
      ctx.beginPath();
      ctx.arc(26 * s, 0, 6.5 * s, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2.6 * s;
      ctx.stroke();
      glossDot(ctx, -10 * s, -14 * s, 3.4 * s, 0.85);
      // Energy sparks orbiting the prism.
      for (let k = 0; k < 3; k++) {
        const a = time * 5 + k * 2.094;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * 38 * s, Math.sin(a) * 26 * s, 3.4 * s, 0, Math.PI * 2);
        ctx.fillStyle = k === 0 ? '#ffffff' : accent;
        ctx.fill();
      }
      ctx.restore();

      // Charge ring around the body.
      const prog = Math.max(0, Math.min(1, kit.chargeTimer / Math.max(0.1, kit.laserChargeTime)));
      const rr0 = body.radius + 14;
      ctx.beginPath();
      ctx.arc(0, 0, rr0, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(15, 20, 30, 0.4)';
      ctx.lineWidth = 8;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, rr0, -Math.PI / 2, -Math.PI / 2 + prog * Math.PI * 2);
      ctx.strokeStyle = prog > 0.85 ? '#ffffff' : accent;
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.stroke();
      if (prog > 0.85) {
        ctx.beginPath();
        ctx.arc(0, 0, rr0 + 7 + Math.sin(time * 30) * 2, 0, Math.PI * 2);
        ctx.strokeStyle = rgba(color, 0.55);
        ctx.lineWidth = 4.5;
        ctx.stroke();
      }
      break;
    }

    /* ------------------------------ MAGNET ----------------------------- */
    case 'magnet': {
      // Aura field (kept from the legacy renderer, slightly richer).
      const auraR = (kit.tuning.auraRadius ?? 175) * (1 + 0.5 * (s - 1));
      const g = ctx.createRadialGradient(0, 0, body.radius, 0, 0, auraR);
      g.addColorStop(0, rgba(color, 0.2));
      g.addColorStop(0.6, rgba(color, 0.08));
      g.addColorStop(1, rgba(color, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, auraR, 0, Math.PI * 2);
      ctx.fill();
      ctx.setLineDash([16, 16]);
      ctx.lineDashOffset = kit.magnetMode === 'pull' ? time * 100 : -time * 100;
      ctx.strokeStyle = rgba(accent, 0.7);
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, auraR - 5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      for (let i = 0; i < 3; i++) {
        if (kit.magnetMode === 'pull') {
          const rr1 = ((time * 90 + i * 60) % auraR) + body.radius;
          ctx.beginPath();
          ctx.arc(0, 0, Math.min(rr1, auraR), 0, Math.PI * 2);
          ctx.strokeStyle = rgba(color, 0.3 * (1 - rr1 / auraR));
          ctx.lineWidth = 6;
          ctx.stroke();
        } else {
          const k = (time * 2.4 + i * 0.33) % 1;
          ctx.beginPath();
          ctx.arc(0, 0, auraR * (0.35 + k * 0.65), 0, Math.PI * 2);
          ctx.strokeStyle = rgba('#ffffff', 0.38 * (1 - k));
          ctx.lineWidth = 7;
          ctx.stroke();
        }
      }

      // Horseshoe magnet.
      ctx.save();
      ctx.rotate(body.weaponAngle);
      ctx.translate(O, 0);
      const uPath = (dy: number) => {
        ctx.beginPath();
        ctx.arc(0, 0, 21 * s, Math.PI, 0, false);
        ctx.lineTo(21 * s, 30 * s + dy);
        ctx.lineTo(21 * s, 30 * s);
        ctx.moveTo(-21 * s, 0);
        ctx.lineTo(-21 * s, 30 * s);
        ctx.lineTo(-21 * s + 17 * s * 0 + 0, 30 * s);
        ctx.closePath();
      };
      void uPath;
      // Build the U as a thick stroked shape: depth pass, ink, colour, pole bands.
      const drawU = (dx: number, dy: number, style: string | CanvasGradient, lw: number) => {
        ctx.save();
        ctx.translate(dx, dy);
        ctx.lineWidth = lw;
        ctx.lineCap = 'butt';
        ctx.strokeStyle = style;
        ctx.beginPath();
        ctx.arc(0, 0, 21 * s, Math.PI, 0, false);
        ctx.moveTo(-21 * s, 0);
        ctx.lineTo(-21 * s, 30 * s);
        ctx.moveTo(21 * s, 0);
        ctx.lineTo(21 * s, 30 * s);
        ctx.stroke();
        ctx.restore();
      };
      drawU(6 * s, 7 * s, ink, 26 * s);
      drawU(0, 0, ink, 28 * s);
      const ug = ctx.createLinearGradient(-34 * s, -22 * s, 34 * s, 30 * s);
      ug.addColorStop(0, '#ffffff');
      ug.addColorStop(0.25, accent);
      ug.addColorStop(0.6, color);
      ug.addColorStop(1, shade(color, 0.62));
      drawU(0, 0, ug, 19 * s);
      // Highlight along the arch.
      ctx.beginPath();
      ctx.arc(0, 0, 25 * s, Math.PI * 1.08, Math.PI * 1.75);
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.lineWidth = 3.4 * s;
      ctx.stroke();
      // Steel pole caps with white bands.
      for (const px of [-21 * s, 21 * s]) {
        rr(ctx, px - 12.5 * s, 19 * s, 25 * s, 17 * s, 4 * s);
        const sg = ctx.createLinearGradient(px - 12 * s, 0, px + 12 * s, 0);
        sg.addColorStop(0, '#f4f8ff');
        sg.addColorStop(0.5, '#b8c6dd');
        sg.addColorStop(1, '#6f7f99');
        ctx.fillStyle = sg;
        ctx.fill();
        ctx.lineWidth = 3.6 * s;
        ctx.strokeStyle = ink;
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(px - 12.5 * s + 3 * s, 22 * s, 19 * s, 4.5 * s);
      }
      // Crackling arc between the poles.
      const arc = 0.5 + 0.5 * Math.sin(time * 14);
      ctx.beginPath();
      ctx.moveTo(-12 * s, 33 * s);
      ctx.lineTo(-4 * s, 27 * s + arc * 3 * s);
      ctx.lineTo(3 * s, 34 * s);
      ctx.lineTo(11 * s, 27 * s);
      ctx.strokeStyle = `rgba(255,255,255,${0.55 + arc * 0.4})`;
      ctx.lineWidth = 2.6 * s;
      ctx.shadowColor = accent;
      ctx.shadowBlur = 10;
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.restore();
      break;
    }

    /* --------------------------- MELEE FAMILY -------------------------- */
    default: {
      ctx.rotate(body.weaponAngle);

      if (arch === 'vampire') {
        /* ---------------------- BLOOD SCYTHE ---------------------- */
        const shaftEnd = T - w.reach * 0.28 * s;
        // Depth pass for shaft.
        ctx.strokeStyle = ink;
        ctx.lineWidth = 14 * s;
        ctx.beginPath();
        ctx.moveTo(O - 26 * s, 5 * s);
        ctx.lineTo(shaftEnd, 5 * s);
        ctx.stroke();
        // Shaft gradient + outline.
        ctx.strokeStyle = ink;
        ctx.lineWidth = 15 * s;
        ctx.beginPath();
        ctx.moveTo(O - 26 * s, 0);
        ctx.lineTo(shaftEnd, 0);
        ctx.stroke();
        const sg = ctx.createLinearGradient(0, -7 * s, 0, 7 * s);
        sg.addColorStop(0, '#8a5a44');
        sg.addColorStop(0.5, '#5a3425');
        sg.addColorStop(1, '#2e1810');
        ctx.strokeStyle = sg;
        ctx.lineWidth = 9.5 * s;
        ctx.beginPath();
        ctx.moveTo(O - 26 * s, 0);
        ctx.lineTo(shaftEnd, 0);
        ctx.stroke();
        // Gold end cap + wrap bands.
        for (const [gx, gw] of [
          [O - 30 * s, 12 * s],
          [O - 4 * s, 7 * s],
          [shaftEnd - 22 * s, 7 * s],
        ] as Array<[number, number]>) {
          rr(ctx, gx, -7.5 * s, gw, 15 * s, 4 * s);
          ctx.fillStyle = '#ffcf3f';
          ctx.fill();
          ctx.lineWidth = 2.6 * s;
          ctx.strokeStyle = ink;
          ctx.stroke();
        }
        // Big crescent blade at the tip.
        const R = w.reach * 1.12 * s;
        const cx = T - R - w.reach * 0.06 * s;
        const a0 = -1.28;
        const a1 = 0.56;
        const blade = (ox: number, oy: number) => {
          ctx.beginPath();
          ctx.arc(cx + ox, oy, R, a0, a1, false);
          ctx.arc(cx + ox + R * 0.34, oy, R * 0.7, a1 - 0.06, a0 + 0.1, true);
          ctx.closePath();
        };
        // Depth layer.
        blade(5 * s, 7 * s);
        ctx.fillStyle = ink;
        ctx.fill();
        ctx.lineWidth = 5 * s;
        ctx.strokeStyle = ink;
        ctx.stroke();
        // Face.
        blade(0, 0);
        const bg = ctx.createLinearGradient(cx, -R, cx + R, R);
        bg.addColorStop(0, '#fff1f1');
        bg.addColorStop(0.28, '#ff7a6e');
        bg.addColorStop(0.62, accent);
        bg.addColorStop(1, color);
        ctx.fillStyle = bg;
        ctx.fill();
        ctx.lineWidth = 4.6 * s;
        ctx.strokeStyle = ink;
        ctx.stroke();
        // Honed edge glint along the outer arc + blood groove.
        ctx.beginPath();
        ctx.arc(cx, 0, R - 5 * s, a0 + 0.12, a1 - 0.1, false);
        ctx.strokeStyle = 'rgba(255,255,255,0.85)';
        ctx.lineWidth = 3.2 * s;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(cx + R * 0.12, 0, R * 0.86, a0 + 0.42, a1 - 0.3, false);
        ctx.strokeStyle = 'rgba(60, 8, 14, 0.7)';
        ctx.lineWidth = 4 * s;
        ctx.stroke();
        // Bat-wing guard spike at the shaft joint.
        ctx.beginPath();
        ctx.moveTo(T - R * 0.72, -8 * s);
        ctx.lineTo(T - R * 0.38, -34 * s);
        ctx.lineTo(T - R * 0.2, -10 * s);
        ctx.closePath();
        ctx.fillStyle = '#ffcf3f';
        ctx.fill();
        ctx.lineWidth = 3.4 * s;
        ctx.strokeStyle = ink;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(T - R * 0.68, -4 * s, 6 * s, 0, Math.PI * 2);
        ctx.fillStyle = '#ffe08a';
        ctx.fill();
        ctx.strokeStyle = ink;
        ctx.lineWidth = 2.6 * s;
        ctx.stroke();
      } else if (arch === 'hammer') {
        /* ---------------------- WAR HAMMER ---------------------- */
        const headX = T - 58 * s;
        const shaftEnd = headX + 22 * s;
        // Shaft depth + face.
        ctx.strokeStyle = ink;
        ctx.lineWidth = 15 * s;
        ctx.beginPath();
        ctx.moveTo(O - 22 * s, 4 * s);
        ctx.lineTo(shaftEnd, 4 * s);
        ctx.stroke();
        ctx.strokeStyle = ink;
        ctx.lineWidth = 16 * s;
        ctx.beginPath();
        ctx.moveTo(O - 22 * s, 0);
        ctx.lineTo(shaftEnd, 0);
        ctx.stroke();
        const wg = ctx.createLinearGradient(0, -6 * s, 0, 6 * s);
        wg.addColorStop(0, '#a9744a');
        wg.addColorStop(0.5, '#74482a');
        wg.addColorStop(1, '#3d2414');
        ctx.strokeStyle = wg;
        ctx.lineWidth = 10 * s;
        ctx.beginPath();
        ctx.moveTo(O - 22 * s, 0);
        ctx.lineTo(shaftEnd, 0);
        ctx.stroke();
        // Pommel.
        ctx.beginPath();
        ctx.arc(O - 26 * s, 0, 9 * s, 0, Math.PI * 2);
        ctx.fillStyle = '#ffcf3f';
        ctx.fill();
        ctx.lineWidth = 3.4 * s;
        ctx.strokeStyle = ink;
        ctx.stroke();
        // Head: 2.5D block (dark side wall, face, bevels, gold caps, rune).
        rr(ctx, headX + 6 * s, -37 * s + 7 * s, 56 * s, 74 * s, 12 * s);
        ctx.fillStyle = ink;
        ctx.fill();
        rr(ctx, headX, -37 * s, 56 * s, 74 * s, 12 * s);
        const hg = ctx.createLinearGradient(headX, -37 * s, headX + 56 * s, 37 * s);
        hg.addColorStop(0, '#fff3c4');
        hg.addColorStop(0.22, accent);
        hg.addColorStop(0.62, color);
        hg.addColorStop(1, shade(color, 0.58));
        ctx.fillStyle = hg;
        ctx.fill();
        ctx.lineWidth = 5 * s;
        ctx.strokeStyle = ink;
        ctx.stroke();
        // Top bevel highlight + bottom shade edge.
        ctx.beginPath();
        ctx.moveTo(headX + 9 * s, -31 * s);
        ctx.lineTo(headX + 47 * s, -31 * s);
        ctx.strokeStyle = 'rgba(255,255,255,0.75)';
        ctx.lineWidth = 4 * s;
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(headX + 9 * s, 31 * s);
        ctx.lineTo(headX + 47 * s, 31 * s);
        ctx.strokeStyle = 'rgba(30,20,30,0.35)';
        ctx.lineWidth = 4.5 * s;
        ctx.stroke();
        // Gold striking caps on both faces.
        for (const capX of [headX - 4 * s, headX + 46 * s]) {
          rr(ctx, capX, -34 * s, 14 * s, 68 * s, 6 * s);
          const cg = ctx.createLinearGradient(capX, 0, capX + 14 * s, 0);
          cg.addColorStop(0, '#fff0a8');
          cg.addColorStop(0.5, '#ffcf3f');
          cg.addColorStop(1, '#c9861a');
          ctx.fillStyle = cg;
          ctx.fill();
          ctx.lineWidth = 3.4 * s;
          ctx.strokeStyle = ink;
          ctx.stroke();
        }
        // Center rune + rivets.
        ctx.beginPath();
        ctx.arc(headX + 28 * s, 0, 11 * s, 0, Math.PI * 2);
        ctx.fillStyle = '#231a12';
        ctx.fill();
        ctx.lineWidth = 3 * s;
        ctx.strokeStyle = '#ffcf3f';
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(headX + 28 * s, -6 * s);
        ctx.lineTo(headX + 33 * s, 0);
        ctx.lineTo(headX + 28 * s, 6 * s);
        ctx.lineTo(headX + 23 * s, 0);
        ctx.closePath();
        ctx.fillStyle = '#ffe58a';
        ctx.fill();
        for (const ry of [-22 * s, 22 * s]) {
          ctx.beginPath();
          ctx.arc(headX + 28 * s, ry, 3.2 * s, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(20,24,36,0.75)';
          ctx.fill();
        }
      } else if (arch === 'dagger') {
        /* ---------------------- TWIN DAGGERS ---------------------- */
        const mainT = T;
        // Depth pass.
        bladePath(ctx, O - 2 * s + 4 * s, mainT + 4 * s, 12.5 * s);
        ctx.fillStyle = ink;
        ctx.fill();
        ctx.lineWidth = 6 * s;
        ctx.strokeStyle = ink;
        ctx.stroke();
        // Grip.
        rr(ctx, O - 26 * s, -8 * s, 26 * s, 16 * s, 6 * s);
        ctx.fillStyle = '#2c3448';
        ctx.fill();
        ctx.lineWidth = 3.4 * s;
        ctx.strokeStyle = ink;
        ctx.stroke();
        ctx.fillStyle = '#c9f27a';
        ctx.fillRect(O - 21 * s, -5 * s, 5 * s, 10 * s);
        ctx.fillRect(O - 11 * s, -5 * s, 5 * s, 10 * s);
        // Main blade.
        bladePath(ctx, O - 2 * s, mainT, 12.5 * s);
        const mg = ctx.createLinearGradient(O, -12 * s, mainT, 12 * s);
        mg.addColorStop(0, '#ffffff');
        mg.addColorStop(0.45, '#d9efc0');
        mg.addColorStop(1, accent);
        ctx.fillStyle = mg;
        ctx.fill();
        ctx.lineWidth = 4.4 * s;
        ctx.strokeStyle = ink;
        ctx.stroke();
        // Neon edges + fuller.
        ctx.shadowColor = accent;
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.moveTo(O + 6 * s, -7 * s);
        ctx.lineTo(O + (mainT - O) * 0.42, -10.5 * s);
        ctx.lineTo(mainT - 8 * s, 0);
        ctx.strokeStyle = '#e9ff5a';
        ctx.lineWidth = 3 * s;
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(O + 6 * s, 7 * s);
        ctx.lineTo(O + (mainT - O) * 0.42, 10.5 * s);
        ctx.lineTo(mainT - 8 * s, 0);
        ctx.stroke();
        ctx.shadowBlur = 0;
        ctx.beginPath();
        ctx.moveTo(O + 4 * s, 0);
        ctx.lineTo(mainT - 20 * s, 0);
        ctx.strokeStyle = 'rgba(40,60,30,0.5)';
        ctx.lineWidth = 3 * s;
        ctx.stroke();
        // Cross guard.
        rr(ctx, O - 4 * s, -19 * s, 9 * s, 38 * s, 4 * s);
        ctx.fillStyle = '#ffcf3f';
        ctx.fill();
        ctx.lineWidth = 3.2 * s;
        ctx.strokeStyle = ink;
        ctx.stroke();
        // Reverse off-hand blade pointing inward.
        ctx.save();
        ctx.rotate(Math.PI);
        const revT = O - 30 * s;
        const rev0 = revT - 44 * s;
        bladePath(ctx, rev0, revT, 9.5 * s);
        ctx.fillStyle = '#1d2433';
        ctx.fill();
        ctx.lineWidth = 4 * s;
        ctx.strokeStyle = ink;
        ctx.stroke();
        bladePath(ctx, rev0 + 4 * s, revT - 4 * s, 5.5 * s);
        ctx.fillStyle = accent;
        ctx.fill();
        rr(ctx, rev0 - 12 * s, -6 * s, 12 * s, 12 * s, 4 * s);
        ctx.fillStyle = '#ffcf3f';
        ctx.fill();
        ctx.lineWidth = 2.6 * s;
        ctx.strokeStyle = ink;
        ctx.stroke();
        ctx.restore();
      } else if (arch === 'clone') {
        /* ---------------------- MITOSIS ORBS ---------------------- */
        // Tether / orbit rings.
        ctx.strokeStyle = rgba(color, 0.75);
        ctx.lineWidth = 5 * s;
        ctx.beginPath();
        ctx.ellipse(O + w.reach * 0.62 * s, 0, w.reach * 0.56 * s, 20 * s, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([9 * s, 9 * s]);
        ctx.lineDashOffset = -time * 40;
        ctx.strokeStyle = rgba(accent, 0.9);
        ctx.lineWidth = 2.8 * s;
        ctx.beginPath();
        ctx.ellipse(O + w.reach * 0.62 * s, 0, w.reach * 0.7 * s, 27 * s, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        // Two glossy cell orbs + nucleus.
        for (const sy of [-1, 1]) {
          const ox = O + w.reach * 0.72 * s + sy * 3 * s;
          const oy = sy * 19 * s;
          const R = 17 * s;
          // Depth.
          ctx.beginPath();
          ctx.arc(ox + 4 * s, oy + 6 * s, R + 2.5 * s, 0, Math.PI * 2);
          ctx.fillStyle = ink;
          ctx.fill();
          const og = ctx.createRadialGradient(ox - R * 0.35, oy - R * 0.4, R * 0.12, ox, oy, R);
          og.addColorStop(0, '#ffffff');
          og.addColorStop(0.3, shade(color, 1.45));
          og.addColorStop(0.7, color);
          og.addColorStop(1, shade(color, 0.55));
          ctx.beginPath();
          ctx.arc(ox, oy, R, 0, Math.PI * 2);
          ctx.fillStyle = og;
          ctx.fill();
          ctx.lineWidth = 4.4 * s;
          ctx.strokeStyle = ink;
          ctx.stroke();
          // Nucleus.
          ctx.beginPath();
          ctx.arc(ox + 2 * s, oy + 1 * s, 7.5 * s, 0, Math.PI * 2);
          ctx.fillStyle = shade(color, 0.7);
          ctx.fill();
          ctx.lineWidth = 2.6 * s;
          ctx.strokeStyle = ink;
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(ox + 0.5 * s, oy - 1.5 * s, 3.4 * s, 0, Math.PI * 2);
          ctx.fillStyle = accent;
          ctx.fill();
          glossDot(ctx, ox - R * 0.38, oy - R * 0.42, 4 * s, 0.92);
        }
        // Fission spark between the two orbs.
        const spark = 0.5 + 0.5 * Math.sin(time * 12);
        ctx.beginPath();
        ctx.arc(O + w.reach * 0.72 * s, 0, 5 * s + spark * 2 * s, 0, Math.PI * 2);
        ctx.fillStyle = accent;
        ctx.shadowColor = accent;
        ctx.shadowBlur = 12;
        ctx.fill();
        ctx.shadowBlur = 0;
      } else if (arch === 'poison') {
        /* ---------------------- VENOM FANG ---------------------- */
        // Serpentine kris blade.
        const buildKris = (ox: number, oy: number) => {
          ctx.beginPath();
          ctx.moveTo(O - 10 * s + ox, oy);
          ctx.bezierCurveTo(O + 6 * s + ox, -26 * s + oy, O + 26 * s + ox, 16 * s + oy, O + 46 * s + ox, -8 * s + oy);
          ctx.bezierCurveTo(O + 62 * s + ox, -24 * s + oy, O + 74 * s + ox, 6 * s + oy, T - 10 * s + ox, -6 * s + oy);
          ctx.bezierCurveTo(O + 70 * s + ox, 20 * s + oy, O + 54 * s + ox, 2 * s + oy, O + 40 * s + ox, 16 * s + oy);
          ctx.bezierCurveTo(O + 24 * s + ox, 32 * s + oy, O + 8 * s + ox, 2 * s + oy, O - 10 * s + ox, 10 * s + oy);
          ctx.closePath();
        };
        // Depth.
        buildKris(4 * s, 6 * s);
        ctx.fillStyle = ink;
        ctx.fill();
        ctx.lineWidth = 5.5 * s;
        ctx.strokeStyle = ink;
        ctx.stroke();
        // Face gradient.
        buildKris(0, 0);
        const pg2 = ctx.createLinearGradient(O, -26 * s, T, 18 * s);
        pg2.addColorStop(0, '#f4ffc8');
        pg2.addColorStop(0.35, accent);
        pg2.addColorStop(0.7, color);
        pg2.addColorStop(1, shade(color, 0.55));
        ctx.fillStyle = pg2;
        ctx.fill();
        ctx.lineWidth = 4.6 * s;
        ctx.strokeStyle = ink;
        ctx.stroke();
        // Venom shine line + spine dots.
        ctx.beginPath();
        ctx.moveTo(O + 4 * s, -4 * s);
        ctx.bezierCurveTo(O + 20 * s, -16 * s, O + 34 * s, 4 * s, O + 48 * s, -8 * s);
        ctx.strokeStyle = 'rgba(255,255,255,0.8)';
        ctx.lineWidth = 3.2 * s;
        ctx.stroke();
        // Guard + grip with fang guard.
        rr(ctx, O - 30 * s, -8 * s, 26 * s, 16 * s, 6 * s);
        ctx.fillStyle = '#26331c';
        ctx.fill();
        ctx.lineWidth = 3.4 * s;
        ctx.strokeStyle = ink;
        ctx.stroke();
        rr(ctx, O - 6 * s, -22 * s, 10 * s, 44 * s, 5 * s);
        ctx.fillStyle = '#ffcf3f';
        ctx.fill();
        ctx.lineWidth = 3.2 * s;
        ctx.strokeStyle = ink;
        ctx.stroke();
        // Tip fang.
        ctx.beginPath();
        ctx.moveTo(T - 16 * s, -12 * s);
        ctx.lineTo(T + 16 * s, 2 * s);
        ctx.lineTo(T - 12 * s, 12 * s);
        ctx.closePath();
        ctx.fillStyle = '#efffcf';
        ctx.fill();
        ctx.lineWidth = 3.6 * s;
        ctx.strokeStyle = ink;
        ctx.stroke();
        // Dripping venom droplets.
        for (const [dx, dy, r] of [
          [O + w.reach * 0.34 * s, 32 * s, 6.5 * s],
          [O + w.reach * 0.62 * s, 42 * s, 5.2 * s],
          [O + w.reach * 0.86 * s, 30 * s, 4 * s],
        ] as Array<[number, number, number]>) {
          const fall = ((time * 1.4 + dy * 0.01) % 1) * 9 * s;
          ctx.beginPath();
          ctx.moveTo(dx, dy - r + fall);
          ctx.quadraticCurveTo(dx + r, dy + fall, dx, dy + r + fall);
          ctx.quadraticCurveTo(dx - r, dy + fall, dx, dy - r + fall);
          ctx.closePath();
          ctx.fillStyle = accent;
          ctx.fill();
          ctx.lineWidth = 2.6 * s;
          ctx.strokeStyle = ink;
          ctx.stroke();
          glossDot(ctx, dx - r * 0.3, dy - r * 0.1 + fall, 1.6 * s, 0.9);
        }
      } else {
        /* ------------------- BROADSWORD / WILDCARD ------------------- */
        const wild = arch === 'wildcard';
        const bladeStart = O + 18 * s;
        // 1) Dark side-wall depth layer.
        bladePath(ctx, bladeStart + 4 * s, T + 3 * s, 18 * s);
        ctx.fillStyle = ink;
        ctx.fill();
        ctx.lineWidth = 6 * s;
        ctx.strokeStyle = ink;
        ctx.stroke();
        // 2) Grip + pommel.
        rr(ctx, O - 30 * s, -9 * s, 32 * s, 18 * s, 6 * s);
        ctx.fillStyle = '#3a2a1c';
        ctx.fill();
        ctx.lineWidth = 3.6 * s;
        ctx.strokeStyle = ink;
        ctx.stroke();
        for (let k = 0; k < 3; k++) {
          ctx.beginPath();
          ctx.moveTo(O - 25 * s + k * 8 * s, -7 * s);
          ctx.lineTo(O - 19 * s + k * 8 * s, 7 * s);
          ctx.strokeStyle = 'rgba(255,207,63,0.8)';
          ctx.lineWidth = 2.6 * s;
          ctx.stroke();
        }
        ctx.beginPath();
        ctx.arc(O - 30 * s, 0, 10.5 * s, 0, Math.PI * 2);
        ctx.fillStyle = '#ffcf3f';
        ctx.fill();
        ctx.lineWidth = 3.8 * s;
        ctx.strokeStyle = ink;
        ctx.stroke();
        glossDot(ctx, O - 33 * s, -3.5 * s, 3 * s, 0.85);
        // 3) Blade face with metallic gradient.
        bladePath(ctx, bladeStart, T, 18 * s);
        const bg2 = ctx.createLinearGradient(bladeStart, -18 * s, T, 18 * s);
        if (wild) {
          bg2.addColorStop(0, '#fffbe6');
          bg2.addColorStop(0.4, '#ffe58a');
          bg2.addColorStop(0.75, '#ffc93f');
          bg2.addColorStop(1, '#e08a1a');
        } else {
          bg2.addColorStop(0, '#ffffff');
          bg2.addColorStop(0.4, '#e6eefb');
          bg2.addColorStop(0.75, '#aebfda');
          bg2.addColorStop(1, shade(accent, 0.9));
        }
        ctx.fillStyle = bg2;
        ctx.fill();
        ctx.lineWidth = 4.8 * s;
        ctx.strokeStyle = ink;
        ctx.stroke();
        // Two-tone bevel: lower half shade + upper edge glint.
        ctx.save();
        bladePath(ctx, bladeStart, T, 18 * s);
        ctx.clip();
        ctx.fillStyle = 'rgba(30, 44, 70, 0.22)';
        ctx.beginPath();
        ctx.moveTo(bladeStart - 4, 2 * s);
        ctx.lineTo(T + 4, 2 * s);
        ctx.lineTo(T + 4, 30 * s);
        ctx.lineTo(bladeStart - 4, 30 * s);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
        ctx.beginPath();
        ctx.moveTo(bladeStart + 2 * s, -14.5 * s);
        ctx.lineTo(bladeStart + (T - bladeStart) * 0.66, -12.5 * s);
        ctx.quadraticCurveTo(bladeStart + (T - bladeStart) * 0.92, -5 * s, T - 9 * s, 0);
        ctx.strokeStyle = 'rgba(255,255,255,0.95)';
        ctx.lineWidth = 3.6 * s;
        ctx.stroke();
        // Fuller groove.
        ctx.beginPath();
        ctx.moveTo(bladeStart + 8 * s, 0);
        ctx.lineTo(T - 34 * s, 0);
        ctx.strokeStyle = wild ? 'rgba(120, 70, 10, 0.5)' : 'rgba(60, 80, 110, 0.5)';
        ctx.lineWidth = 4.2 * s;
        ctx.stroke();
        // Energy edge in fighter colour (wildcard: runes).
        ctx.save();
        ctx.shadowColor = wild ? '#ffcf3f' : accent;
        ctx.shadowBlur = 10;
        if (wild) {
          for (let k = 0; k < 3; k++) {
            const rx = bladeStart + 30 * s + k * 24 * s;
            ctx.beginPath();
            ctx.moveTo(rx, -8 * s);
            ctx.lineTo(rx + 8 * s, 0);
            ctx.lineTo(rx, 8 * s);
            ctx.lineTo(rx - 8 * s, 0);
            ctx.closePath();
            ctx.fillStyle = k === 2 ? '#ffffff' : '#fff0a8';
            ctx.fill();
            ctx.lineWidth = 2.2 * s;
            ctx.strokeStyle = '#8a4a12';
            ctx.stroke();
          }
        } else {
          ctx.beginPath();
          ctx.moveTo(bladeStart + 10 * s, 0);
          ctx.lineTo(T - 26 * s, 0);
          ctx.strokeStyle = accent;
          ctx.lineWidth = 3.4 * s;
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(T - 30 * s, 0, 4.6 * s, 0, Math.PI * 2);
          ctx.fillStyle = '#ffffff';
          ctx.fill();
        }
        ctx.restore();
        // 4) Big gold crossguard with gem.
        rr(ctx, O + 4 * s, -27 * s, 15 * s, 54 * s, 7 * s);
        const gg = ctx.createLinearGradient(O + 4 * s, 0, O + 19 * s, 0);
        gg.addColorStop(0, '#fff1a8');
        gg.addColorStop(0.5, '#ffcf3f');
        gg.addColorStop(1, '#c9861a');
        ctx.fillStyle = gg;
        ctx.fill();
        ctx.lineWidth = 4 * s;
        ctx.strokeStyle = ink;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(O + 11.5 * s, 0, 6.5 * s, 0, Math.PI * 2);
        ctx.fillStyle = wild ? '#ff5a4e' : accent;
        ctx.fill();
        ctx.lineWidth = 2.8 * s;
        ctx.strokeStyle = ink;
        ctx.stroke();
        glossDot(ctx, O + 9.5 * s, -2.5 * s, 2.2 * s, 0.9);
      }
      break;
    }
  }
  ctx.restore();
  return true;
}
