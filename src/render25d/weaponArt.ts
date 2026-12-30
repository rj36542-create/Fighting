import type { FighterBody } from '../physics/engine';

/**
 * V3 high-craft 2.5D weapon art.
 * Every weapon is drawn as a bold, unmistakable multi-layer 2.5D prop:
 * dark extruded depth wall -> metallic/energy face gradient -> bevel highlights
 * -> glowing core/edge -> crisp ink outline + 60 FPS motion smears.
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
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function glossDot(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, alpha = 0.9): void {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = `rgba(255,255,255,${alpha})`;
  ctx.fill();
}

/** Draw a sweeping 60 FPS motion-smear crescent behind spinning melee weapons. */
function drawSlashSmear(
  ctx: CanvasRenderingContext2D,
  innerR: number,
  outerR: number,
  spanRad: number,
  color: string,
  accent: string,
  alpha = 0.48,
): void {
  ctx.save();
  const g = ctx.createRadialGradient(0, 0, innerR, 0, 0, outerR);
  g.addColorStop(0, rgba(color, 0));
  g.addColorStop(0.55, rgba(color, alpha * 0.65));
  g.addColorStop(0.92, rgba(accent, alpha));
  g.addColorStop(1, rgba('#ffffff', alpha * 0.8));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, outerR, -spanRad, 0.04, false);
  ctx.arc(0, 0, Math.max(4, innerR), 0.04, -spanRad, true);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.arc(0, 0, outerR - 3, -spanRad * 0.85, 0.02, false);
  ctx.strokeStyle = rgba('#ffffff', alpha * 0.9);
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.restore();
}

/** Long medieval/anime broadsword blade path from x0 to x1. */
function broadswordPath(ctx: CanvasRenderingContext2D, x0: number, x1: number, halfW: number): void {
  const L = x1 - x0;
  ctx.beginPath();
  ctx.moveTo(x0, -halfW * 0.92);
  ctx.lineTo(x0 + L * 0.78, -halfW * 0.72);
  ctx.quadraticCurveTo(x0 + L * 0.92, -halfW * 0.42, x1, 0);
  ctx.quadraticCurveTo(x0 + L * 0.92, halfW * 0.42, x0 + L * 0.78, halfW * 0.72);
  ctx.lineTo(x0, halfW * 0.92);
  ctx.closePath();
}

/** Curved assassin dagger blade path from (x0, y0) to tip. */
function curvedDaggerPath(ctx: CanvasRenderingContext2D, len: number, halfW: number): void {
  ctx.beginPath();
  ctx.moveTo(0, -halfW * 0.7);
  ctx.quadraticCurveTo(len * 0.48, -halfW * 1.45, len, -halfW * 0.25);
  ctx.quadraticCurveTo(len * 0.56, halfW * 0.65, 0, halfW * 0.7);
  ctx.closePath();
}

export function drawWeaponArt(ctx: CanvasRenderingContext2D, body: FighterBody, time: number): boolean {
  const kit = body.kit;
  const w = kit.weapon;
  const arch = kit.archetype;
  const s = body.sizeMult;
  const grow = kit.bladeGrow || 1;
  const O = w.orbit * s;
  const reachEff = w.reach * grow;
  const T = (w.orbit + reachEff) * s;
  const color = body.color;
  const accent = body.accent;
  const ink = INK;

  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  switch (kit.behavior) {
    /* ---------------------------- 4. RECURVE ENERGY BOW ---------------------------- */
    case 'bow': {
      ctx.rotate(body.weaponAngle);
      ctx.translate(O + 14 * s, 0);
      const h = reachEff * s * 1.38;
      const bx = -h * 0.14;
      const drawCycle = 0.5 + 0.5 * Math.sin(time * 5.2);
      const pullX = bx - 8 * s - drawCycle * 16 * s;

      // Subtle glowing aura behind bow.
      const aura = ctx.createRadialGradient(bx + h * 0.45, 0, 4, bx + h * 0.45, 0, h * 1.15);
      aura.addColorStop(0, rgba(accent, 0.32));
      aura.addColorStop(1, rgba(color, 0));
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(bx + h * 0.45, 0, h * 1.15, 0, Math.PI * 2);
      ctx.fill();

      const limb = (ox: number, oy: number, fill: string | CanvasGradient, lw: number, strokeInk: boolean) => {
        ctx.save();
        ctx.translate(ox, oy);
        ctx.beginPath();
        ctx.moveTo(bx, -h);
        ctx.bezierCurveTo(bx + h * 1.24, -h * 0.8, bx + h * 1.05, -h * 0.28, bx + h * 0.62, 0);
        ctx.bezierCurveTo(bx + h * 1.05, h * 0.28, bx + h * 1.24, h * 0.8, bx, h);
        ctx.lineWidth = lw;
        ctx.strokeStyle = strokeInk ? ink : fill;
        ctx.stroke();
        // Recurve tips.
        ctx.beginPath();
        ctx.moveTo(bx, -h);
        ctx.lineTo(bx + h * 0.24, -h * 1.14);
        ctx.moveTo(bx, h);
        ctx.lineTo(bx + h * 0.24, h * 1.14);
        ctx.lineWidth = lw * 0.72;
        ctx.stroke();
        ctx.restore();
      };

      // 2.5D depth pass + ink outline + metallic/energy bow face.
      limb(5 * s, 6 * s, ink, 17 * s, true);
      limb(0, 0, ink, 20 * s, true);
      const lg = ctx.createLinearGradient(bx, -h, bx + h, h);
      lg.addColorStop(0, '#d8ffea');
      lg.addColorStop(0.28, accent);
      lg.addColorStop(0.65, color);
      lg.addColorStop(1, shade(color, 0.55));
      limb(0, 0, lg, 13 * s, false);

      // Energy belly inlay.
      ctx.beginPath();
      ctx.moveTo(bx + h * 0.45, -h * 0.75);
      ctx.quadraticCurveTo(bx + h * 0.86, 0, bx + h * 0.45, h * 0.75);
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = 3.2 * s;
      ctx.stroke();

      // Gold limb nock tips.
      const tipX = bx + h * 0.24;
      const tipY = h * 1.14;
      for (const sy of [-1, 1]) {
        ctx.beginPath();
        ctx.arc(tipX, sy * tipY, 5.5 * s, 0, Math.PI * 2);
        ctx.fillStyle = '#ffcf3f';
        ctx.fill();
        ctx.lineWidth = 2.6 * s;
        ctx.strokeStyle = ink;
        ctx.stroke();
      }

      // Sculpted riser grip.
      rr(ctx, bx + h * 0.46, -18 * s, 16 * s, 36 * s, 6 * s);
      ctx.fillStyle = '#2d2118';
      ctx.fill();
      ctx.lineWidth = 3.2 * s;
      ctx.strokeStyle = ink;
      ctx.stroke();
      ctx.fillStyle = '#ffcf3f';
      ctx.fillRect(bx + h * 0.49, -10 * s, 10 * s, 5 * s);
      ctx.fillRect(bx + h * 0.49, 5 * s, 10 * s, 5 * s);

      // Pulled energy bowstring.
      ctx.save();
      ctx.shadowColor = accent;
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.moveTo(tipX, -tipY);
      ctx.lineTo(pullX, 0);
      ctx.lineTo(tipX, tipY);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3.2 * s;
      ctx.stroke();
      ctx.restore();

      // Nocked feathered glowing arrow.
      const ax0 = pullX;
      const ax1 = bx + h * 1.18;
      ctx.beginPath();
      ctx.moveTo(ax0, 0);
      ctx.lineTo(ax1 - 12 * s, 0);
      ctx.strokeStyle = ink;
      ctx.lineWidth = 8.5 * s;
      ctx.stroke();
      ctx.strokeStyle = '#fffbeb';
      ctx.lineWidth = 4.4 * s;
      ctx.stroke();

      // Glowing broadhead.
      ctx.beginPath();
      ctx.moveTo(ax1 + 18 * s, 0);
      ctx.lineTo(ax1 - 16 * s, -12 * s);
      ctx.lineTo(ax1 - 7 * s, 0);
      ctx.lineTo(ax1 - 16 * s, 12 * s);
      ctx.closePath();
      const hg = ctx.createLinearGradient(ax1 - 14 * s, -12 * s, ax1 + 18 * s, 12 * s);
      hg.addColorStop(0, '#ffffff');
      hg.addColorStop(0.5, accent);
      hg.addColorStop(1, color);
      ctx.fillStyle = hg;
      ctx.fill();
      ctx.lineWidth = 3.2 * s;
      ctx.strokeStyle = ink;
      ctx.stroke();

      // Feathered fletching.
      for (const f of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(ax0 + 4 * s, 0);
        ctx.lineTo(ax0 + 26 * s, f * 13 * s);
        ctx.lineTo(ax0 + 38 * s, f * 2 * s);
        ctx.closePath();
        ctx.fillStyle = color;
        ctx.fill();
        ctx.lineWidth = 2.4 * s;
        ctx.strokeStyle = ink;
        ctx.stroke();
      }
      break;
    }

    /* ---------------------------- 8. TWIN-BLADE CRESCENT GLAIVE (BOOMERANG) ---------------------------- */
    case 'boomerang': {
      // Spinning motion-blur ring around glaive.
      ctx.rotate(body.weaponAngle);
      ctx.translate(O + 10 * s, 0);
      const R = reachEff * s * 0.96;

      // Motion-blur arcs.
      ctx.save();
      for (let i = 0; i < 2; i++) {
        const a0 = time * 10 + i * Math.PI;
        ctx.beginPath();
        ctx.arc(0, 0, R * (1.02 + i * 0.12), a0, a0 + 1.65);
        ctx.strokeStyle = rgba(accent, 0.42 - i * 0.14);
        ctx.lineWidth = (5.5 - i * 2) * s;
        ctx.stroke();
      }
      ctx.restore();

      const drawCrescentGlaive = (ox: number, oy: number, fill: string | CanvasGradient, lw: number) => {
        ctx.save();
        ctx.translate(ox, oy);
        // Twin symmetrical crescent blades meeting at a central hub.
        for (const dir of [-1, 1]) {
          ctx.save();
          ctx.scale(1, dir);
          ctx.beginPath();
          ctx.moveTo(-R * 0.18, -R * 0.18);
          ctx.bezierCurveTo(R * 0.55, -R * 0.32, R * 0.96, -R * 0.72, R * 0.52, -R * 1.12);
          ctx.bezierCurveTo(R * 0.52, -R * 0.68, R * 0.16, -R * 0.38, -R * 0.28, -R * 0.32);
          ctx.closePath();
          ctx.fillStyle = fill;
          ctx.fill();
          ctx.lineWidth = lw;
          ctx.strokeStyle = ink;
          ctx.stroke();
          ctx.restore();
        }
        ctx.restore();
      };

      // Extruded depth pass + metallic face.
      drawCrescentGlaive(5 * s, 7 * s, shade(color, 0.42), 5 * s);
      const gg = ctx.createLinearGradient(-R * 0.3, -R, R * 0.9, R);
      gg.addColorStop(0, '#ffffff');
      gg.addColorStop(0.28, '#e2e8f0');
      gg.addColorStop(0.55, accent);
      gg.addColorStop(1, color);
      drawCrescentGlaive(0, 0, gg, 4.4 * s);

      // Honed outer edge glints on both blades.
      for (const dir of [-1, 1]) {
        ctx.save();
        ctx.scale(1, dir);
        ctx.beginPath();
        ctx.moveTo(R * 0.05, -R * 0.26);
        ctx.quadraticCurveTo(R * 0.76, -R * 0.56, R * 0.54, -R * 1.02);
        ctx.strokeStyle = 'rgba(255,255,255,0.92)';
        ctx.lineWidth = 3 * s;
        ctx.stroke();
        ctx.restore();
      }

      // Central bronze/gold armored hub & grip.
      rr(ctx, -18 * s, -15 * s, 32 * s, 30 * s, 8 * s);
      ctx.fillStyle = '#3a2a1c';
      ctx.fill();
      ctx.lineWidth = 3.6 * s;
      ctx.strokeStyle = ink;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(-2 * s, 0, 10 * s, 0, Math.PI * 2);
      ctx.fillStyle = '#ffcf3f';
      ctx.fill();
      ctx.lineWidth = 3 * s;
      ctx.strokeStyle = ink;
      ctx.stroke();
      glossDot(ctx, -5 * s, -3 * s, 3 * s, 0.9);
      break;
    }

    /* ---------------------------- 5. SCI-FI PRISM RAIL-CANNON (LASER) ---------------------------- */
    case 'laser': {
      ctx.save();
      ctx.rotate(body.weaponAngle);
      ctx.translate(O + 8 * s, 0);
      const pulse = 0.5 + 0.5 * Math.sin(time * 8);
      const prog = Math.max(0, Math.min(1, kit.chargeTimer / Math.max(0.1, kit.laserChargeTime)));

      // Target reticle laser sight line extending forward.
      ctx.save();
      ctx.setLineDash([12 * s, 10 * s]);
      ctx.lineDashOffset = -time * 80;
      ctx.beginPath();
      ctx.moveTo(48 * s, 0);
      ctx.lineTo(155 * s, 0);
      ctx.strokeStyle = rgba(accent, 0.35 + prog * 0.45);
      ctx.lineWidth = 2.6 * s;
      ctx.stroke();
      ctx.setLineDash([]);
      // Target reticle cross at tip.
      ctx.beginPath();
      ctx.arc(155 * s, 0, 8 * s, 0, Math.PI * 2);
      ctx.strokeStyle = rgba(accent, 0.65);
      ctx.lineWidth = 2.2 * s;
      ctx.stroke();
      ctx.restore();

      // Cannon body depth + chassis.
      const drawChassis = (ox: number, oy: number, fill: string | CanvasGradient) => {
        ctx.save();
        ctx.translate(ox, oy);
        ctx.beginPath();
        ctx.moveTo(-26 * s, -17 * s);
        ctx.lineTo(16 * s, -22 * s);
        ctx.lineTo(44 * s, -14 * s);
        ctx.lineTo(44 * s, -5 * s);
        ctx.lineTo(22 * s, -5 * s);
        ctx.lineTo(22 * s, 5 * s);
        ctx.lineTo(44 * s, 5 * s);
        ctx.lineTo(44 * s, 14 * s);
        ctx.lineTo(16 * s, 22 * s);
        ctx.lineTo(-26 * s, 17 * s);
        ctx.closePath();
        ctx.fillStyle = fill;
        ctx.fill();
        ctx.lineWidth = 4.6 * s;
        ctx.strokeStyle = ink;
        ctx.stroke();
        ctx.restore();
      };

      drawChassis(4 * s, 6 * s, shade('#28334c', 0.55));
      const cg = ctx.createLinearGradient(-26 * s, -22 * s, 44 * s, 22 * s);
      cg.addColorStop(0, '#64748b');
      cg.addColorStop(0.35, '#334155');
      cg.addColorStop(1, '#1e293b');
      drawChassis(0, 0, cg);

      // Glowing plasma coils along the barrel.
      for (const cx of [-6 * s, 6 * s, 18 * s]) {
        rr(ctx, cx - 3 * s, -18 * s, 6 * s, 36 * s, 3 * s);
        ctx.fillStyle = prog > 0.8 ? '#ffffff' : accent;
        ctx.fill();
        ctx.lineWidth = 2.2 * s;
        ctx.strokeStyle = ink;
        ctx.stroke();
      }

      // Focusing prism crystal wedged between twin rails.
      ctx.save();
      ctx.shadowColor = color;
      ctx.shadowBlur = 12 + pulse * 6;
      ctx.beginPath();
      ctx.moveTo(48 * s, 0);
      ctx.lineTo(28 * s, -10 * s);
      ctx.lineTo(14 * s, 0);
      ctx.lineTo(28 * s, 10 * s);
      ctx.closePath();
      const pg = ctx.createLinearGradient(14 * s, 0, 48 * s, 0);
      pg.addColorStop(0, '#ffffff');
      pg.addColorStop(0.5, accent);
      pg.addColorStop(1, color);
      ctx.fillStyle = pg;
      ctx.fill();
      ctx.lineWidth = 2.8 * s;
      ctx.strokeStyle = ink;
      ctx.stroke();
      ctx.restore();

      // Rear energy cell + specular highlight.
      rr(ctx, -20 * s, -11 * s, 12 * s, 22 * s, 4 * s);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.lineWidth = 2.5 * s;
      ctx.strokeStyle = ink;
      ctx.stroke();
      glossDot(ctx, 36 * s, -10 * s, 2.8 * s, 0.9);
      ctx.restore();

      // Charge ring around body.
      const rr0 = body.radius + 13;
      ctx.beginPath();
      ctx.arc(0, 0, rr0, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(15, 20, 30, 0.4)';
      ctx.lineWidth = 7;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, rr0, -Math.PI / 2, -Math.PI / 2 + prog * Math.PI * 2);
      ctx.strokeStyle = prog > 0.85 ? '#ffffff' : accent;
      ctx.lineWidth = 6;
      ctx.stroke();
      break;
    }

    /* ---------------------------- 6. HEXAGONAL RUNED TOWER-SHIELD ---------------------------- */
    case 'shield': {
      ctx.rotate(body.weaponAngle);
      const t = kit.tuning;
      const halfArc = (t.shieldArc ?? 1.1) * (body.buffs.includes('triple') ? 1.2 : 1);
      const sx = O + 4 * s;
      const shH = reachEff * s * 1.48;
      const shW = 28 * s;

      // Energy barrier waves radiating in front of the tower shield.
      for (let i = 0; i < 2; i++) {
        const wave = ((time * 2.2 + i * 0.5) % 1);
        ctx.beginPath();
        ctx.arc(0, 0, sx + 14 * s + wave * 28 * s, -halfArc * 0.72, halfArc * 0.72);
        ctx.strokeStyle = rgba(accent, (1 - wave) * 0.58);
        ctx.lineWidth = (5 - wave * 2.5) * s;
        ctx.stroke();
      }

      const hexShieldPath = (ox: number, oy: number) => {
        ctx.beginPath();
        ctx.moveTo(sx + ox + shW * 0.65, oy - shH * 0.72);
        ctx.lineTo(sx + ox + shW * 0.95, oy);
        ctx.lineTo(sx + ox + shW * 0.65, oy + shH * 0.72);
        ctx.lineTo(sx + ox - shW * 0.35, oy + shH);
        ctx.lineTo(sx + ox - shW * 0.65, oy + shH * 0.48);
        ctx.lineTo(sx + ox - shW * 0.65, oy - shH * 0.48);
        ctx.lineTo(sx + ox - shW * 0.35, oy - shH);
        ctx.closePath();
      };

      // Extruded 2.5D depth pass.
      hexShieldPath(6 * s, 7 * s);
      ctx.fillStyle = shade(color, 0.4);
      ctx.fill();
      ctx.lineWidth = 5 * s;
      ctx.strokeStyle = ink;
      ctx.stroke();

      // Tower shield outer armor plate.
      hexShieldPath(0, 0);
      const sg = ctx.createLinearGradient(sx - shW, -shH, sx + shW, shH);
      sg.addColorStop(0, '#eef2ff');
      sg.addColorStop(0.28, accent);
      sg.addColorStop(0.68, color);
      sg.addColorStop(1, shade(color, 0.55));
      ctx.fillStyle = sg;
      ctx.fill();
      ctx.lineWidth = 5 * s;
      ctx.strokeStyle = ink;
      ctx.stroke();

      // Inner recessed steel plate + gold trim.
      ctx.save();
      ctx.translate(sx, 0);
      ctx.beginPath();
      ctx.moveTo(shW * 0.36, -shH * 0.52);
      ctx.lineTo(shW * 0.58, 0);
      ctx.lineTo(shW * 0.36, shH * 0.52);
      ctx.lineTo(-shW * 0.22, shH * 0.72);
      ctx.lineTo(-shW * 0.4, 0);
      ctx.lineTo(-shW * 0.22, -shH * 0.72);
      ctx.closePath();
      ctx.fillStyle = '#1e293b';
      ctx.fill();
      ctx.lineWidth = 3.2 * s;
      ctx.strokeStyle = '#ffcf3f';
      ctx.stroke();

      // Glowing central Aegis rune sigil.
      ctx.shadowColor = accent;
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.moveTo(0, -shH * 0.42);
      ctx.lineTo(shW * 0.26, 0);
      ctx.lineTo(0, shH * 0.42);
      ctx.lineTo(-shW * 0.16, 0);
      ctx.closePath();
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.shadowBlur = 0;

      // Gold boss rivets.
      for (const ry of [-shH * 0.72, 0, shH * 0.72]) {
        ctx.beginPath();
        ctx.arc(ry === 0 ? shW * 0.72 : shW * 0.46, ry, 4.2 * s, 0, Math.PI * 2);
        ctx.fillStyle = '#ffcf3f';
        ctx.fill();
        ctx.lineWidth = 2.2 * s;
        ctx.strokeStyle = ink;
        ctx.stroke();
      }
      ctx.restore();
      break;
    }

    /* ---------------------------- 11. RED/BLUE INDUSTRIAL U-MAGNET ---------------------------- */
    case 'magnet': {
      // Subtle aura ring (kept compact on asset sheet, larger in match).
      const auraR = Math.min(132, (kit.tuning.auraRadius ?? 170) * 0.65) * (1 + 0.3 * (s - 1));
      const g = ctx.createRadialGradient(0, 0, body.radius, 0, 0, auraR);
      g.addColorStop(0, rgba(color, 0.18));
      g.addColorStop(1, rgba(color, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, auraR, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.rotate(body.weaponAngle);
      ctx.translate(O + 8 * s, 0);

      // Draw classic chunky U-magnet rotated so open poles face forward!
      ctx.rotate(-Math.PI / 2);
      const R = 22 * s;
      const armL = 28 * s;

      // Extruded depth pass.
      ctx.save();
      ctx.translate(5 * s, 6 * s);
      ctx.lineWidth = 24 * s;
      ctx.lineCap = 'butt';
      ctx.strokeStyle = ink;
      ctx.beginPath();
      ctx.arc(0, 0, R, Math.PI, 0, false);
      ctx.moveTo(-R, 0);
      ctx.lineTo(-R, armL);
      ctx.moveTo(R, 0);
      ctx.lineTo(R, armL);
      ctx.stroke();
      ctx.restore();

      // Thick black ink frame.
      ctx.lineWidth = 26 * s;
      ctx.lineCap = 'butt';
      ctx.strokeStyle = ink;
      ctx.beginPath();
      ctx.arc(0, 0, R, Math.PI, 0, false);
      ctx.moveTo(-R, 0);
      ctx.lineTo(-R, armL);
      ctx.moveTo(R, 0);
      ctx.lineTo(R, armL);
      ctx.stroke();

      // Left half: vibrant Crimson Red (North pole).
      ctx.lineWidth = 18 * s;
      ctx.strokeStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(0, 0, R, Math.PI, Math.PI * 1.5, false);
      ctx.moveTo(-R, 0);
      ctx.lineTo(-R, armL);
      ctx.stroke();

      // Right half: vibrant Cobalt Blue (South pole).
      ctx.strokeStyle = '#3b82f6';
      ctx.beginPath();
      ctx.arc(0, 0, R, Math.PI * 1.5, 0, false);
      ctx.moveTo(R, 0);
      ctx.lineTo(R, armL);
      ctx.stroke();

      // Top arch specular highlight.
      ctx.beginPath();
      ctx.arc(0, 0, R + 4 * s, Math.PI * 1.08, Math.PI * 1.92);
      ctx.strokeStyle = 'rgba(255,255,255,0.65)';
      ctx.lineWidth = 3.2 * s;
      ctx.stroke();

      // Brushed steel pole caps.
      for (const [px, tag] of [[-R, 'N'], [R, 'S']] as Array<[number, string]>) {
        rr(ctx, px - 11.5 * s, armL - 10 * s, 23 * s, 18 * s, 4 * s);
        const sg = ctx.createLinearGradient(px - 11 * s, 0, px + 11 * s, 0);
        sg.addColorStop(0, '#ffffff');
        sg.addColorStop(0.5, '#cbd5e1');
        sg.addColorStop(1, '#64748b');
        ctx.fillStyle = sg;
        ctx.fill();
        ctx.lineWidth = 3.4 * s;
        ctx.strokeStyle = ink;
        ctx.stroke();
        ctx.fillStyle = ink;
        ctx.font = `800 ${Math.round(10 * s)}px 'JetBrains Mono', monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(tag, px, armL - 1 * s);
      }

      // Crackling electric arc between N and S poles.
      const arc = 0.5 + 0.5 * Math.sin(time * 18);
      ctx.beginPath();
      ctx.moveTo(-R + 10 * s, armL + 4 * s);
      ctx.lineTo(-7 * s, armL + (arc * 7 - 2) * s);
      ctx.lineTo(4 * s, armL + (7 - arc * 6) * s);
      ctx.lineTo(R - 10 * s, armL + 4 * s);
      ctx.strokeStyle = '#e0f2fe';
      ctx.lineWidth = 3.2 * s;
      ctx.shadowColor = '#38bdf8';
      ctx.shadowBlur = 12;
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.restore();
      break;
    }

    /* ---------------------------- MELEE & SIGNATURE PROPS ---------------------------- */
    default: {
      ctx.rotate(body.weaponAngle);

      if (arch === 'vampire') {
        /* ---------------------- 7. GRIM-REAPER CURVED SCYTHE ---------------------- */
        drawSlashSmear(ctx, O * 0.8, T + 8 * s, 1.35, '#dc2626', '#fda4af', 0.44);

        const shaftStart = O - 24 * s;
        const shaftEnd = T - 14 * s;
        // Curved polearm shaft (2.5D depth + obsidian wood + crimson grip wrap).
        const drawShaft = (ox: number, oy: number, col: string | CanvasGradient, lw: number) => {
          ctx.beginPath();
          ctx.moveTo(shaftStart + ox, 4 * s + oy);
          ctx.quadraticCurveTo((shaftStart + shaftEnd) * 0.5 + ox, -12 * s + oy, shaftEnd + ox, -4 * s + oy);
          ctx.strokeStyle = col;
          ctx.lineWidth = lw;
          ctx.stroke();
        };
        drawShaft(4 * s, 6 * s, ink, 14 * s);
        drawShaft(0, 0, ink, 15.5 * s);
        const sg = ctx.createLinearGradient(shaftStart, -10 * s, shaftEnd, 6 * s);
        sg.addColorStop(0, '#4c1d24');
        sg.addColorStop(0.5, '#7f1d1d');
        sg.addColorStop(1, '#292524');
        drawShaft(0, 0, sg, 9.5 * s);

        // Gold collar rings.
        for (const gx of [shaftStart + 6 * s, shaftEnd - 14 * s]) {
          rr(ctx, gx - 4 * s, -9 * s, 8 * s, 16 * s, 3 * s);
          ctx.fillStyle = '#ffcf3f';
          ctx.fill();
          ctx.lineWidth = 2.6 * s;
          ctx.strokeStyle = ink;
          ctx.stroke();
        }

        // Massive sweeping crescent Grim-Reaper blade.
        const R = reachEff * s * 0.96;
        const bx = shaftEnd - 6 * s;
        const by = -4 * s;
        const drawReaperBlade = (ox: number, oy: number, fill: string | CanvasGradient, lw: number) => {
          ctx.beginPath();
          ctx.moveTo(bx + ox, by + oy - 12 * s);
          ctx.bezierCurveTo(bx + ox + R * 0.42, by + oy - R * 0.45, bx + ox + R * 0.3, by + oy + R * 0.45, bx + ox - R * 0.25, by + oy + R * 1.15);
          ctx.bezierCurveTo(bx + ox + R * 0.05, by + oy + R * 0.48, bx + ox + R * 0.08, by + oy - 4 * s, bx + ox - 8 * s, by + oy + 8 * s);
          ctx.closePath();
          ctx.fillStyle = fill;
          ctx.fill();
          ctx.lineWidth = lw;
          ctx.strokeStyle = ink;
          ctx.stroke();
        };
        drawReaperBlade(5 * s, 7 * s, '#2b090e', 5 * s);
        const bg = ctx.createLinearGradient(bx, by - 12 * s, bx + R * 0.3, by + R * 1.1);
        bg.addColorStop(0, '#fff1f2');
        bg.addColorStop(0.28, '#fda4af');
        bg.addColorStop(0.62, '#ef4444');
        bg.addColorStop(1, '#7f1d1d');
        drawReaperBlade(0, 0, bg, 4.6 * s);

        // Razor outer edge glint + crimson mist orbs.
        ctx.beginPath();
        ctx.moveTo(bx + 4 * s, by - 8 * s);
        ctx.bezierCurveTo(bx + R * 0.36, by - R * 0.32, bx + R * 0.25, by + R * 0.42, bx - R * 0.2, by + R * 1.04);
        ctx.strokeStyle = 'rgba(255,255,255,0.92)';
        ctx.lineWidth = 3.2 * s;
        ctx.stroke();
        for (let m = 0; m < 3; m++) {
          const p = (time * 1.6 + m * 0.33) % 1;
          ctx.beginPath();
          ctx.arc(bx - R * 0.1 * p, by + R * (0.4 + m * 0.24) + p * 8 * s, (4.2 - p * 2) * s, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(248, 113, 113, ${0.85 * (1 - p)})`;
          ctx.fill();
        }
      } else if (arch === 'hammer') {
        /* ---------------------- 3. MASSIVE CHUNKY WARHAMMER ---------------------- */
        drawSlashSmear(ctx, O * 0.85, T + 4 * s, 1.1, '#f59e0b', '#fde68a', 0.36);

        const headX = T - 52 * s;
        const shaftEnd = headX + 26 * s;
        // Reinforced oak shaft.
        ctx.strokeStyle = ink;
        ctx.lineWidth = 17 * s;
        ctx.beginPath();
        ctx.moveTo(O - 24 * s, 5 * s);
        ctx.lineTo(shaftEnd, 5 * s);
        ctx.stroke();
        ctx.lineWidth = 17 * s;
        ctx.beginPath();
        ctx.moveTo(O - 24 * s, 0);
        ctx.lineTo(shaftEnd, 0);
        ctx.stroke();
        const wg = ctx.createLinearGradient(0, -7 * s, 0, 7 * s);
        wg.addColorStop(0, '#c28550');
        wg.addColorStop(0.5, '#7c4a26');
        wg.addColorStop(1, '#452612');
        ctx.strokeStyle = wg;
        ctx.lineWidth = 11 * s;
        ctx.beginPath();
        ctx.moveTo(O - 24 * s, 0);
        ctx.lineTo(shaftEnd, 0);
        ctx.stroke();

        // Pommel.
        ctx.beginPath();
        ctx.arc(O - 26 * s, 0, 10 * s, 0, Math.PI * 2);
        ctx.fillStyle = '#ffcf3f';
        ctx.fill();
        ctx.lineWidth = 3.6 * s;
        ctx.strokeStyle = ink;
        ctx.stroke();

        // Massive 2.5D hammer head block.
        const hw = 60 * s;
        const hh = 82 * s;
        rr(ctx, headX + 6 * s, -hh / 2 + 7 * s, hw, hh, 12 * s);
        ctx.fillStyle = ink;
        ctx.fill();

        rr(ctx, headX, -hh / 2, hw, hh, 12 * s);
        const hg = ctx.createLinearGradient(headX, -hh / 2, headX + hw, hh / 2);
        hg.addColorStop(0, '#fff7cc');
        hg.addColorStop(0.24, accent);
        hg.addColorStop(0.65, color);
        hg.addColorStop(1, shade(color, 0.56));
        ctx.fillStyle = hg;
        ctx.fill();
        ctx.lineWidth = 5 * s;
        ctx.strokeStyle = ink;
        ctx.stroke();

        // Iron reinforcement straps.
        for (const sx of [headX + 14 * s, headX + hw - 20 * s]) {
          ctx.fillStyle = '#334155';
          ctx.fillRect(sx, -hh / 2 + 3 * s, 6 * s, hh - 6 * s);
        }

        // Gold striking caps on both ends.
        for (const capX of [headX - 5 * s, headX + hw - 9 * s]) {
          rr(ctx, capX, -hh / 2 + 4 * s, 14 * s, hh - 8 * s, 5 * s);
          const cg = ctx.createLinearGradient(capX, 0, capX + 14 * s, 0);
          cg.addColorStop(0, '#fff3b0');
          cg.addColorStop(0.5, '#ffcf3f');
          cg.addColorStop(1, '#b45309');
          ctx.fillStyle = cg;
          ctx.fill();
          ctx.lineWidth = 3.4 * s;
          ctx.strokeStyle = ink;
          ctx.stroke();
        }

        // Glowing central rune sigil.
        ctx.save();
        ctx.shadowColor = '#ffe58a';
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.arc(headX + hw / 2, 0, 12.5 * s, 0, Math.PI * 2);
        ctx.fillStyle = '#1f1610';
        ctx.fill();
        ctx.lineWidth = 3.2 * s;
        ctx.strokeStyle = '#ffcf3f';
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(headX + hw / 2, -7 * s);
        ctx.lineTo(headX + hw / 2 + 6 * s, 0);
        ctx.lineTo(headX + hw / 2, 7 * s);
        ctx.lineTo(headX + hw / 2 - 6 * s, 0);
        ctx.closePath();
        ctx.fillStyle = '#fff3b0';
        ctx.fill();
        ctx.restore();
      } else if (arch === 'dagger') {
        /* ---------------------- 2. DUAL ASSASSIN TWIN-DAGGERS ---------------------- */
        drawSlashSmear(ctx, O * 0.85, T + 16 * s, 1.45, color, '#f7fee7', 0.44);

        const daggerLen = (T - O + 14 * s);
        for (const side of [-1, 1]) {
          ctx.save();
          ctx.translate(O + 10 * s, side * 22 * s);
          ctx.rotate(side * 0.22);
          ctx.scale(1, side);

          // Depth pass.
          ctx.save();
          ctx.translate(4 * s, 5 * s);
          curvedDaggerPath(ctx, daggerLen, 10.5 * s);
          ctx.fillStyle = ink;
          ctx.fill();
          ctx.restore();

          // Grip + guard.
          rr(ctx, -20 * s, -6 * s, 22 * s, 12 * s, 4 * s);
          ctx.fillStyle = '#1e293b';
          ctx.fill();
          ctx.lineWidth = 3 * s;
          ctx.strokeStyle = ink;
          ctx.stroke();
          rr(ctx, -2 * s, -13 * s, 7 * s, 26 * s, 3 * s);
          ctx.fillStyle = '#ffcf3f';
          ctx.fill();
          ctx.lineWidth = 2.8 * s;
          ctx.strokeStyle = ink;
          ctx.stroke();

          // Curved blade face.
          curvedDaggerPath(ctx, daggerLen, 10.5 * s);
          const dg = ctx.createLinearGradient(0, -10 * s, daggerLen, 10 * s);
          dg.addColorStop(0, '#ffffff');
          dg.addColorStop(0.45, '#d9f99d');
          dg.addColorStop(1, color);
          ctx.fillStyle = dg;
          ctx.fill();
          ctx.lineWidth = 4 * s;
          ctx.strokeStyle = ink;
          ctx.stroke();

          // Neon edge streak.
          ctx.save();
          ctx.shadowColor = '#d9f99d';
          ctx.shadowBlur = 10;
          ctx.beginPath();
          ctx.moveTo(4 * s, -6 * s);
          ctx.quadraticCurveTo(daggerLen * 0.48, -14 * s, daggerLen - 3 * s, -2 * s);
          ctx.strokeStyle = '#f7fee7';
          ctx.lineWidth = 2.8 * s;
          ctx.stroke();
          ctx.restore();

          ctx.restore();
        }
      } else if (arch === 'clone') {
        /* ---------------------- 9. SCI-FI BIO-CORE (CLONE) ---------------------- */
        const cx = O + reachEff * 0.52 * s;
        const coreR = 23 * s;
        const pulse = 1 + 0.08 * Math.sin(time * 6.5);

        // Glowing bio-field halo.
        const halo = ctx.createRadialGradient(cx, 0, 4, cx, 0, coreR * 1.9);
        halo.addColorStop(0, rgba(accent, 0.55));
        halo.addColorStop(0.55, rgba(color, 0.22));
        halo.addColorStop(1, rgba(color, 0));
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(cx, 0, coreR * 1.9, 0, Math.PI * 2);
        ctx.fill();

        // Steel containment collar clamps (top & bottom).
        for (const sy of [-1, 1]) {
          rr(ctx, cx - 15 * s, sy * (coreR - 2 * s) - 5 * s, 30 * s, 10 * s, 4 * s);
          ctx.fillStyle = '#334155';
          ctx.fill();
          ctx.lineWidth = 3 * s;
          ctx.strokeStyle = ink;
          ctx.stroke();
        }

        // Translucent glowing bio-core sphere.
        ctx.beginPath();
        ctx.arc(cx + 3 * s, 5 * s, coreR * pulse, 0, Math.PI * 2);
        ctx.fillStyle = ink;
        ctx.fill();

        const cg = ctx.createRadialGradient(cx - coreR * 0.3, -coreR * 0.35, 3, cx, 0, coreR * pulse);
        cg.addColorStop(0, '#ffffff');
        cg.addColorStop(0.32, '#bae6fd');
        cg.addColorStop(0.7, '#0284c7');
        cg.addColorStop(1, '#0c4a6e');
        ctx.beginPath();
        ctx.arc(cx, 0, coreR * pulse, 0, Math.PI * 2);
        ctx.fillStyle = cg;
        ctx.fill();
        ctx.lineWidth = 4.2 * s;
        ctx.strokeStyle = ink;
        ctx.stroke();

        // Double-helix energy rings inside the bio-core.
        ctx.strokeStyle = '#e0f2fe';
        ctx.lineWidth = 2.6 * s;
        ctx.beginPath();
        ctx.ellipse(cx, 0, coreR * 0.72, coreR * 0.32, 0.5 + time * 1.4, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(cx, 0, coreR * 0.72, coreR * 0.32, -0.5 - time * 1.4, 0, Math.PI * 2);
        ctx.stroke();

        // Bright pulsing fission nucleus + small mitosis bud pinching off.
        ctx.beginPath();
        ctx.arc(cx, 0, 7 * s * pulse, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fill();

        const budX = cx + coreR * 1.15;
        const budY = Math.sin(time * 4) * 6 * s;
        ctx.beginPath();
        ctx.moveTo(cx + coreR * 0.75, -5 * s);
        ctx.quadraticCurveTo(cx + coreR, 0, budX, budY);
        ctx.quadraticCurveTo(cx + coreR, 6 * s, cx + coreR * 0.75, 5 * s);
        ctx.fillStyle = accent;
        ctx.fill();
        ctx.beginPath();
        ctx.arc(budX, budY, 10 * s, 0, Math.PI * 2);
        ctx.fillStyle = '#7dd3fc';
        ctx.fill();
        ctx.lineWidth = 3.2 * s;
        ctx.strokeStyle = ink;
        ctx.stroke();
        glossDot(ctx, budX - 3 * s, budY - 3 * s, 2.5 * s, 0.9);
      } else if (arch === 'poison') {
        /* ---------------------- 10. DRIPPING SERRATED VENOM FANGS & BIO-VIAL ---------------------- */
        drawSlashSmear(ctx, O * 0.8, T + 4 * s, 1.0, '#84cc16', '#ecfccb', 0.35);

        // Glass bio-vial canister mounted near the hilt.
        rr(ctx, O - 18 * s, -15 * s, 26 * s, 30 * s, 7 * s);
        ctx.fillStyle = '#1a2e05';
        ctx.fill();
        ctx.lineWidth = 4 * s;
        ctx.strokeStyle = ink;
        ctx.stroke();
        // Glowing bubbling acid liquid inside vial.
        rr(ctx, O - 14 * s, -10 * s, 18 * s, 20 * s, 4 * s);
        ctx.fillStyle = '#a3e635';
        ctx.fill();
        glossDot(ctx, O - 8 * s, -5 * s, 3 * s, 0.85);

        // Dual curved serrated venom fangs extending from the vial!
        for (const dir of [-1, 1]) {
          ctx.save();
          ctx.scale(1, dir);
          const f0 = O + 6 * s;
          const f1 = T + 4 * s;
          const drawFang = (ox: number, oy: number, fill: string | CanvasGradient, lw: number) => {
            ctx.beginPath();
            ctx.moveTo(f0 + ox, 5 * s + oy);
            ctx.quadraticCurveTo((f0 + f1) * 0.55 + ox, 26 * s + oy, f1 + ox, 7 * s + oy);
            ctx.lineTo(f1 - 12 * s + ox, 15 * s + oy);
            ctx.lineTo(f1 - 18 * s + ox, 11 * s + oy);
            ctx.lineTo(f1 - 26 * s + ox, 16 * s + oy);
            ctx.quadraticCurveTo((f0 + f1) * 0.45 + ox, 12 * s + oy, f0 + ox, 13 * s + oy);
            ctx.closePath();
            ctx.fillStyle = fill;
            ctx.fill();
            ctx.lineWidth = lw;
            ctx.strokeStyle = ink;
            ctx.stroke();
          };
          drawFang(4 * s, 5 * s, '#1a2e05', 4.5 * s);
          const fg = ctx.createLinearGradient(f0, 4 * s, f1, 22 * s);
          fg.addColorStop(0, '#f7fee7');
          fg.addColorStop(0.45, '#bef264');
          fg.addColorStop(1, '#65a30d');
          drawFang(0, 0, fg, 3.8 * s);
          ctx.restore();
        }

        // Dripping acid drops.
        for (const [dx, dy, r] of [
          [O + reachEff * 0.4 * s, 28 * s, 6 * s],
          [O + reachEff * 0.72 * s, 36 * s, 4.8 * s],
        ]) {
          const fall = ((time * 1.6 + dy * 0.02) % 1) * 8 * s;
          ctx.beginPath();
          ctx.moveTo(dx, dy - r + fall);
          ctx.quadraticCurveTo(dx + r, dy + fall, dx, dy + r + fall);
          ctx.quadraticCurveTo(dx - r, dy + fall, dx, dy - r + fall);
          ctx.closePath();
          ctx.fillStyle = '#bef264';
          ctx.fill();
          ctx.lineWidth = 2.4 * s;
          ctx.strokeStyle = ink;
          ctx.stroke();
        }
      } else if (arch === 'wildcard') {
        /* ---------------------- 12. HOLOGRAPHIC 20-SIDED CHAOS DIE / STAR ---------------------- */
        const cx = O + reachEff * 0.62 * s;
        const R = 30 * s;
        const pulse = 0.5 + 0.5 * Math.sin(time * 7);

        // Holographic aura + orbiting chaos shards.
        const hg = ctx.createRadialGradient(cx, 0, 4, cx, 0, R * 1.7);
        hg.addColorStop(0, 'rgba(255, 240, 150, 0.55)');
        hg.addColorStop(0.55, 'rgba(250, 204, 21, 0.22)');
        hg.addColorStop(1, 'rgba(250, 204, 21, 0)');
        ctx.fillStyle = hg;
        ctx.beginPath();
        ctx.arc(cx, 0, R * 1.7, 0, Math.PI * 2);
        ctx.fill();

        // Depth shadow + outer hexagon (d20 silhouette).
        const poly = (ox: number, oy: number, rad: number) => {
          ctx.beginPath();
          for (let i = 0; i < 6; i++) {
            const a = (i * Math.PI) / 3 - Math.PI / 6;
            const px = cx + ox + Math.cos(a) * rad;
            const py = oy + Math.sin(a) * rad;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
        };

        poly(4 * s, 6 * s, R);
        ctx.fillStyle = ink;
        ctx.fill();
        ctx.lineWidth = 4.5 * s;
        ctx.strokeStyle = ink;
        ctx.stroke();

        poly(0, 0, R);
        const dg = ctx.createLinearGradient(cx - R, -R, cx + R, R);
        dg.addColorStop(0, '#fef9c3');
        dg.addColorStop(0.35, '#facc15');
        dg.addColorStop(0.7, '#f97316');
        dg.addColorStop(1, '#c084fc');
        ctx.fillStyle = dg;
        ctx.fill();
        ctx.lineWidth = 4.5 * s;
        ctx.strokeStyle = ink;
        ctx.stroke();

        // Internal d20 icosahedron triangulation lines.
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
        ctx.lineWidth = 2.2 * s;
        const ir = R * 0.54;
        ctx.beginPath();
        for (let i = 0; i < 3; i++) {
          const a0 = (i * 2 * Math.PI) / 3 - Math.PI / 2;
          const a1 = ((i + 1) * 2 * Math.PI) / 3 - Math.PI / 2;
          const ix0 = cx + Math.cos(a0) * ir;
          const iy0 = Math.sin(a0) * ir;
          const ix1 = cx + Math.cos(a1) * ir;
          const iy1 = Math.sin(a1) * ir;
          ctx.moveTo(ix0, iy0);
          ctx.lineTo(ix1, iy1);
          const oa = a0;
          ctx.moveTo(ix0, iy0);
          ctx.lineTo(cx + Math.cos(oa - 0.5) * R, Math.sin(oa - 0.5) * R);
          ctx.moveTo(ix0, iy0);
          ctx.lineTo(cx + Math.cos(oa + 0.5) * R, Math.sin(oa + 0.5) * R);
        }
        ctx.stroke();

        // Glowing central chaos star.
        ctx.beginPath();
        for (let k = 0; k < 8; k++) {
          const a = (k * Math.PI) / 4 + time * 2;
          const rr2 = k % 2 === 0 ? 11 * s + pulse * 2 * s : 4.5 * s;
          if (k === 0) ctx.moveTo(cx + Math.cos(a) * rr2, Math.sin(a) * rr2);
          else ctx.lineTo(cx + Math.cos(a) * rr2, Math.sin(a) * rr2);
        }
        ctx.closePath();
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.lineWidth = 2 * s;
        ctx.strokeStyle = ink;
        ctx.stroke();

        // Orbiting holo motes.
        for (let k = 0; k < 3; k++) {
          const a = time * 4 + k * 2.094;
          ctx.beginPath();
          ctx.arc(cx + Math.cos(a) * (R + 10 * s), Math.sin(a) * (R + 10 * s), 3.6 * s, 0, Math.PI * 2);
          ctx.fillStyle = k === 0 ? '#38bdf8' : k === 1 ? '#f472b6' : '#fef08a';
          ctx.fill();
        }
      } else {
        /* ---------------------- 1. REAL LONG GLEAMING BROADSWORD ---------------------- */
        const hilt = O + 16 * s;
        const bladeStart = hilt + 12 * s;
        const tipX = T + 22 * s;
        const halfW = 16.5 * s;

        drawSlashSmear(ctx, hilt + 8 * s, tipX + 6 * s, 1.32, color, accent, 0.52);

        // 1) Extruded 2.5D depth pass.
        broadswordPath(ctx, bladeStart + 4 * s, tipX + 4 * s, halfW);
        ctx.fillStyle = ink;
        ctx.fill();
        ctx.lineWidth = 6 * s;
        ctx.strokeStyle = ink;
        ctx.stroke();

        // 2) Wrapped grip + heavy gold pommel.
        rr(ctx, hilt - 30 * s, -8.5 * s, 30 * s, 17 * s, 5 * s);
        ctx.fillStyle = '#3a2218';
        ctx.fill();
        ctx.lineWidth = 3.6 * s;
        ctx.strokeStyle = ink;
        ctx.stroke();
        for (let k = 0; k < 3; k++) {
          ctx.beginPath();
          ctx.moveTo(hilt - 24 * s + k * 8 * s, -6.5 * s);
          ctx.lineTo(hilt - 18 * s + k * 8 * s, 6.5 * s);
          ctx.strokeStyle = '#ffcf3f';
          ctx.lineWidth = 2.6 * s;
          ctx.stroke();
        }
        ctx.beginPath();
        ctx.arc(hilt - 31 * s, 0, 10 * s, 0, Math.PI * 2);
        ctx.fillStyle = '#ffcf3f';
        ctx.fill();
        ctx.lineWidth = 3.6 * s;
        ctx.strokeStyle = ink;
        ctx.stroke();
        glossDot(ctx, hilt - 34 * s, -3 * s, 2.8 * s, 0.9);

        // 3) Fullered steel broadsword blade.
        broadswordPath(ctx, bladeStart, tipX, halfW);
        const bg = ctx.createLinearGradient(bladeStart, -halfW, tipX, halfW);
        bg.addColorStop(0, '#ffffff');
        bg.addColorStop(0.35, '#e2e8f0');
        bg.addColorStop(0.72, '#94a3b8');
        bg.addColorStop(1, shade(accent, 0.92));
        ctx.fillStyle = bg;
        ctx.fill();
        ctx.lineWidth = 4.6 * s;
        ctx.strokeStyle = ink;
        ctx.stroke();

        // Two-tone bevel split down the spine.
        ctx.save();
        broadswordPath(ctx, bladeStart, tipX, halfW);
        ctx.clip();
        ctx.fillStyle = 'rgba(15, 23, 42, 0.24)';
        ctx.fillRect(bladeStart, 0, tipX - bladeStart + 4, halfW + 4);
        ctx.restore();

        // Top honed steel highlight.
        ctx.beginPath();
        ctx.moveTo(bladeStart + 4 * s, -halfW * 0.72);
        ctx.lineTo(bladeStart + (tipX - bladeStart) * 0.76, -halfW * 0.56);
        ctx.lineTo(tipX - 8 * s, 0);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)';
        ctx.lineWidth = 3.4 * s;
        ctx.stroke();

        // Glowing crimson fuller / energy core down the blade.
        ctx.save();
        ctx.shadowColor = color;
        ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.moveTo(bladeStart + 10 * s, 0);
        ctx.lineTo(tipX - 24 * s, 0);
        ctx.strokeStyle = color;
        ctx.lineWidth = 4.8 * s;
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(bladeStart + 14 * s, 0);
        ctx.lineTo(tipX - 30 * s, 0);
        ctx.strokeStyle = accent;
        ctx.lineWidth = 2.2 * s;
        ctx.stroke();
        ctx.restore();

        // 4) Winged gold crossguard with ruby gem.
        ctx.beginPath();
        ctx.moveTo(hilt - 2 * s, -30 * s);
        ctx.lineTo(hilt + 15 * s, -22 * s);
        ctx.lineTo(hilt + 15 * s, 22 * s);
        ctx.lineTo(hilt - 2 * s, 30 * s);
        ctx.lineTo(hilt - 6 * s, 14 * s);
        ctx.lineTo(hilt - 6 * s, -14 * s);
        ctx.closePath();
        const gg = ctx.createLinearGradient(hilt - 6 * s, -30 * s, hilt + 15 * s, 30 * s);
        gg.addColorStop(0, '#fef08a');
        gg.addColorStop(0.5, '#ffcf3f');
        gg.addColorStop(1, '#b45309');
        ctx.fillStyle = gg;
        ctx.fill();
        ctx.lineWidth = 4 * s;
        ctx.strokeStyle = ink;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(hilt + 4 * s, 0, 6.2 * s, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();
        ctx.lineWidth = 2.6 * s;
        ctx.strokeStyle = ink;
        ctx.stroke();
        glossDot(ctx, hilt + 2 * s, -2 * s, 2.2 * s, 0.92);
      }
      break;
    }
  }

  ctx.restore();
  return true;
}
