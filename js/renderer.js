/**
 * High-contrast, luxurious HTML5 Canvas renderer for Crown Jewels.
 * Renders:
 *  - Theme-driven animated living backgrounds (bokeh, sunlit pollen, twinkling stars)
 *  - Brushed antique gold board frame with beveled corner studs
 *  - 7 distinct silhouette faceted jewels (instant recognition on TV & colorblind-friendly!)
 *  - Animated Power-Up auras (Flame ember halo, Star rotating crossbeams, Hypercube prism orb)
 *  - Particles, shockwaves, electric laser beams, lightning arcs, floating popups, chain links
 */

import { GRID_SIZE } from './engine.js';

// Polyfill roundRect for older Samsung Smart TV (Tizen) browsers
if (typeof CanvasRenderingContext2D !== 'undefined' && !CanvasRenderingContext2D.prototype.roundRect) {
  CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h, r) {
    const rad = Math.min(typeof r === 'number' ? r : (r && r[0]) || 0, Math.abs(w) / 2, Math.abs(h) / 2);
    this.moveTo(x + rad, y);
    this.arcTo(x + w, y, x + w, y + h, rad);
    this.arcTo(x + w, y + h, x, y + h, rad);
    this.arcTo(x, y + h, x, y, rad);
    this.arcTo(x, y, x + w, y, rad);
    this.closePath();
    return this;
  };
}

// Distinct high-contrast color palettes & cuts for every gem type
export const GEM_STYLES = [
  // 0: Ruby (Crimson Heart/Octagon)
  {
    name: 'Ruby',
    shape: 'ruby',
    light: '#ff8da1',
    mid: '#e6264b',
    dark: '#7c0620',
    rim: '#ffc2cf',
    glow: 'rgba(255, 56, 96, 0.55)',
  },
  // 1: Sapphire (Royal Blue Cushion)
  {
    name: 'Sapphire',
    shape: 'sapphire',
    light: '#8fd2ff',
    mid: '#1f78ff',
    dark: '#082c7d',
    rim: '#d1ecff',
    glow: 'rgba(56, 152, 255, 0.55)',
  },
  // 2: Emerald (Vibrant Green Hex/Emerald)
  {
    name: 'Emerald',
    shape: 'emerald',
    light: '#8bffb8',
    mid: '#14c468',
    dark: '#05542b',
    rim: '#d1ffe3',
    glow: 'rgba(32, 224, 120, 0.52)',
  },
  // 3: Topaz (Golden Diamond)
  {
    name: 'Topaz',
    shape: 'topaz',
    light: '#fff099',
    mid: '#f6a814',
    dark: '#874800',
    rim: '#fff8d1',
    glow: 'rgba(255, 194, 48, 0.55)',
  },
  // 4: Amethyst (Violet Shield/Teardrop)
  {
    name: 'Amethyst',
    shape: 'amethyst',
    light: '#e0b0ff',
    mid: '#9b35eb',
    dark: '#410b75',
    rim: '#f2dbff',
    glow: 'rgba(182, 86, 255, 0.55)',
  },
  // 5: Opal / Pearl (Warm Ivory-Rose Round Brilliant)
  {
    name: 'Opal',
    shape: 'opal',
    light: '#ffffff',
    mid: '#f0dfcf',
    dark: '#9b7b6a',
    rim: '#fff9f2',
    glow: 'rgba(255, 238, 220, 0.55)',
  },
  // 6: Aquamarine (Crisp Cyan Star)
  {
    name: 'Aquamarine',
    shape: 'aqua',
    light: '#b8ffff',
    mid: '#00c6d6',
    dark: '#005566',
    rim: '#e0ffff',
    glow: 'rgba(40, 235, 255, 0.55)',
  },
];

export class GameRenderer {
  constructor(canvas, theme) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.theme = theme;
    this.width = 1280;
    this.height = 720;
    this.dpr = 1;

    // Board geometry (recomputed on resize)
    this.boardX = 0;
    this.boardY = 0;
    this.boardSize = 0;
    this.cellSize = 0;

    // Living background particles
    this.ambient = [];
    // Active FX
    this.particles = [];
    this.shockwaves = [];
    this.beams = [];
    this.lightning = [];
    this.popups = [];
    this.shakeTime = 0;
    this.shakeMag = 0;
    this.time = 0;

    this._initAmbient();
  }

  setTheme(theme) {
    this.theme = theme;
    this._initAmbient();
  }

  resize(cssWidth, cssHeight) {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = Math.max(320, cssWidth);
    this.height = Math.max(240, cssHeight);
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    // Fill the board container generously while preserving crisp padding for the gold frame
    const maxSize = Math.min(this.width, this.height) * 0.92;
    this.boardSize = Math.floor(maxSize / GRID_SIZE) * GRID_SIZE;
    this.cellSize = this.boardSize / GRID_SIZE;
    this.boardX = Math.floor((this.width - this.boardSize) / 2);
    this.boardY = Math.floor((this.height - this.boardSize) / 2);
  }

  screenToCell(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const c = Math.floor((x - this.boardX) / this.cellSize);
    const r = Math.floor((y - this.boardY) / this.cellSize);
    if (r >= 0 && r < GRID_SIZE && c >= 0 && c < GRID_SIZE) {
      return { r, c };
    }
    return null;
  }

  cellCenter(r, c) {
    return {
      x: this.boardX + (c + 0.5) * this.cellSize,
      y: this.boardY + (r + 0.5) * this.cellSize,
    };
  }

  _initAmbient() {
    this.ambient = [];
    const count = 28;
    for (let i = 0; i < count; i++) {
      this.ambient.push({
        x: Math.random(),
        y: Math.random(),
        r: Math.random() * 18 + 3,
        speedX: (Math.random() - 0.5) * 0.015,
        speedY: -0.006 - Math.random() * 0.018,
        phase: Math.random() * Math.PI * 2,
        colorIdx: i % 3,
      });
    }
  }

  shake(mag = 6, duration = 0.22) {
    this.shakeMag = Math.max(this.shakeMag, mag);
    this.shakeTime = Math.max(this.shakeTime, duration);
  }

  spawnGemBurst(r, c, colorIndex, count = 14) {
    const style = GEM_STYLES[colorIndex] || GEM_STYLES[0];
    const center = this.cellCenter(r, c);
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
      const speed = (65 + Math.random() * 190) * (this.cellSize / 72);
      this.particles.push({
        x: center.x,
        y: center.y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 35,
        size: 3 + Math.random() * 5,
        life: 0.45 + Math.random() * 0.35,
        maxLife: 0.8,
        color: i % 3 === 0 ? style.light : i % 3 === 1 ? style.mid : '#ffffff',
        shape: i % 2 === 0 ? 'diamond' : 'circle',
        rot: Math.random() * Math.PI,
        vRot: (Math.random() - 0.5) * 8,
      });
    }
  }

  spawnShockwave(r, c, color = '#ffd875', maxCells = 2.2) {
    const center = this.cellCenter(r, c);
    this.shockwaves.push({
      x: center.x,
      y: center.y,
      radius: this.cellSize * 0.25,
      maxRadius: this.cellSize * maxCells,
      life: 0.38,
      maxLife: 0.38,
      color,
    });
  }

  spawnStarBeams(r, c, thickness = 1) {
    const center = this.cellCenter(r, c);
    this.beams.push({
      x: center.x,
      y: center.y,
      life: 0.34,
      maxLife: 0.34,
      thickness,
    });
  }

  spawnLightning(fromR, fromC, toR, toC, color = '#fff0a6') {
    const a = this.cellCenter(fromR, fromC);
    const b = this.cellCenter(toR, toC);
    const pts = [a];
    const segs = 5;
    for (let i = 1; i < segs; i++) {
      const t = i / segs;
      pts.push({
        x: a.x + (b.x - a.x) * t + (Math.random() - 0.5) * 26,
        y: a.y + (b.y - a.y) * t + (Math.random() - 0.5) * 26,
      });
    }
    pts.push(b);
    this.lightning.push({ pts, life: 0.32, maxLife: 0.32, color });
  }

  spawnPopup(r, c, text, color = '#ffe58f', scale = 1) {
    const center = this.cellCenter(r, c);
    this.popups.push({
      x: center.x,
      y: center.y,
      vy: -54,
      text,
      color,
      scale,
      life: 0.95,
      maxLife: 0.95,
    });
  }

  updateEffects(dt) {
    this.time += dt;

    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
      if (this.shakeTime === 0) this.shakeMag = 0;
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 290 * dt;
      p.rot += p.vRot * dt;
    }

    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const s = this.shockwaves[i];
      s.life -= dt;
      if (s.life <= 0) {
        this.shockwaves.splice(i, 1);
        continue;
      }
      const prog = 1 - s.life / s.maxLife;
      s.radius = this.cellSize * 0.25 + (s.maxRadius - this.cellSize * 0.25) * (1 - Math.pow(1 - prog, 2));
    }

    for (let i = this.beams.length - 1; i >= 0; i--) {
      this.beams[i].life -= dt;
      if (this.beams[i].life <= 0) this.beams.splice(i, 1);
    }

    for (let i = this.lightning.length - 1; i >= 0; i--) {
      this.lightning[i].life -= dt;
      if (this.lightning[i].life <= 0) this.lightning.splice(i, 1);
    }

    for (let i = this.popups.length - 1; i >= 0; i--) {
      const pop = this.popups[i];
      pop.life -= dt;
      if (pop.life <= 0) {
        this.popups.splice(i, 1);
        continue;
      }
      pop.y += pop.vy * dt;
      pop.vy *= 0.96;
    }
  }

  render(engine, hoverCell = null, pointerPos = null) {
    const ctx = this.ctx;
    ctx.save();
    ctx.clearRect(0, 0, this.width, this.height);

    // Subtle board shake for explosions
    if (this.shakeTime > 0) {
      const s = this.shakeMag * (this.shakeTime / 0.22);
      ctx.translate((Math.random() - 0.5) * s * 2, (Math.random() - 0.5) * s * 2);
    }

    this._drawBoardFrame(ctx);
    this._drawCells(ctx, engine, hoverCell);

    // Chain-connect glowing ribbon behind gems
    if (engine.mode === 'chain' && engine.chain.length > 0) {
      this._drawChainPath(ctx, engine, pointerPos);
    }

    // Clip falling gems nicely to the board interior (with tiny top margin so they slide in)
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(this.boardX - 4, this.boardY - 4, this.boardSize + 8, this.boardSize + 8, 12);
    ctx.clip();

    // Draw gems
    for (let r = 0; r < GRID_SIZE; r++) {
      for (let c = 0; c < GRID_SIZE; c++) {
        const gem = engine.grid[r][c];
        if (!gem) continue;
        const isSelected =
          engine.selected && engine.selected.r === r && engine.selected.c === c;
        const isChained =
          engine.mode === 'chain' &&
          engine.chain.some((p) => p.r === r && p.c === c);
        const isHint =
          engine.hint && engine.hint.some((p) => p.r === r && p.c === c);
        const isHover = hoverCell && hoverCell.r === r && hoverCell.c === c;

        this._drawGem(ctx, gem, { isSelected, isChained, isHint, isHover });
      }
    }
    ctx.restore();

    // FX layers on top
    this._drawBeams(ctx);
    this._drawShockwaves(ctx);
    this._drawLightning(ctx);
    this._drawParticles(ctx);
    this._drawPopups(ctx);

    ctx.restore();
  }

  _drawBoardFrame(ctx) {
    const t = this.theme.canvas;
    const pad = Math.max(10, Math.round(this.cellSize * 0.18));
    const x = this.boardX - pad;
    const y = this.boardY - pad;
    const s = this.boardSize + pad * 2;

    // Deep drop shadow
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.65)';
    ctx.shadowBlur = 32;
    ctx.shadowOffsetY = 12;

    // Outer metallic frame gradient
    const frameGrad = ctx.createLinearGradient(x, y, x + s, y + s);
    frameGrad.addColorStop(0, t.frameInner);
    frameGrad.addColorStop(0.28, t.frameMid);
    frameGrad.addColorStop(0.55, t.frameOuter);
    frameGrad.addColorStop(0.82, t.frameMid);
    frameGrad.addColorStop(1, t.frameInner);

    ctx.fillStyle = frameGrad;
    ctx.beginPath();
    ctx.roundRect(x, y, s, s, 20);
    ctx.fill();
    ctx.restore();

    // Dark recessed board backing
    ctx.fillStyle = this.theme.css['--board-bg'];
    ctx.beginPath();
    ctx.roundRect(this.boardX - 3, this.boardY - 3, this.boardSize + 6, this.boardSize + 6, 12);
    ctx.fill();

    // Inner specular bevel hairline
    ctx.strokeStyle = 'rgba(255, 240, 200, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(x + 2, y + 2, s - 4, s - 4, 18);
    ctx.stroke();

    // Corner jeweled studs
    const corners = [
      [x + pad * 0.48, y + pad * 0.48],
      [x + s - pad * 0.48, y + pad * 0.48],
      [x + pad * 0.48, y + s - pad * 0.48],
      [x + s - pad * 0.48, y + s - pad * 0.48],
    ];
    corners.forEach(([cx, cy]) => {
      const rg = ctx.createRadialGradient(cx - 1.5, cy - 1.5, 0.5, cx, cy, 5);
      rg.addColorStop(0, '#fff9de');
      rg.addColorStop(0.6, t.frameMid);
      rg.addColorStop(1, t.frameOuter);
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(cx, cy, 4.5, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  _drawCells(ctx, engine, hoverCell) {
    const t = this.theme.canvas;
    for (let r = 0; r < GRID_SIZE; r++) {
      for (let c = 0; c < GRID_SIZE; c++) {
        const x = this.boardX + c * this.cellSize;
        const y = this.boardY + r * this.cellSize;
        ctx.fillStyle = (r + c) % 2 === 0 ? t.cellEven : t.cellOdd;
        ctx.fillRect(x, y, this.cellSize, this.cellSize);

        ctx.strokeStyle = t.cellBorder;
        ctx.lineWidth = 1;
        ctx.strokeRect(x + 0.5, y + 0.5, this.cellSize - 1, this.cellSize - 1);

        // Hover highlight for easy mouse tracking on TV
        if (hoverCell && hoverCell.r === r && hoverCell.c === c) {
          ctx.fillStyle = 'rgba(255, 240, 195, 0.11)';
          ctx.fillRect(x + 1, y + 1, this.cellSize - 2, this.cellSize - 2);
        }

        // Selected cell glowing frame
        if (engine.selected && engine.selected.r === r && engine.selected.c === c) {
          const pulse = 0.72 + Math.sin(this.time * 8) * 0.28;
          ctx.save();
          ctx.strokeStyle = t.hintColor;
          ctx.lineWidth = 3.5;
          ctx.globalAlpha = pulse;
          ctx.shadowColor = t.hintColor;
          ctx.shadowBlur = 14;
          ctx.strokeRect(x + 3, y + 3, this.cellSize - 6, this.cellSize - 6);
          ctx.restore();
        }

        // Hint pulsing halo
        if (engine.hint && engine.hint.some((p) => p.r === r && p.c === c)) {
          const pulse = 0.5 + Math.sin(this.time * 5.2) * 0.5;
          ctx.save();
          ctx.strokeStyle = t.hintColor;
          ctx.lineWidth = 2.5 + pulse * 1.5;
          ctx.globalAlpha = 0.45 + pulse * 0.48;
          ctx.shadowColor = t.hintColor;
          ctx.shadowBlur = 16;
          ctx.beginPath();
          ctx.roundRect(x + 4, y + 4, this.cellSize - 8, this.cellSize - 8, 10);
          ctx.stroke();
          ctx.restore();
        }
      }
    }
  }

  _drawChainPath(ctx, engine, pointerPos) {
    const t = this.theme.canvas;
    const chain = engine.chain;
    if (chain.length === 0) return;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.shadowColor = t.chainGlow;
    ctx.shadowBlur = 20;

    // Thick glowing outer line
    ctx.strokeStyle = t.chainColor;
    ctx.lineWidth = Math.max(8, this.cellSize * 0.16);
    ctx.globalAlpha = 0.72;
    ctx.beginPath();
    chain.forEach((p, idx) => {
      const center = this.cellCenter(p.r, p.c);
      if (idx === 0) ctx.moveTo(center.x, center.y);
      else ctx.lineTo(center.x, center.y);
    });
    if (pointerPos) {
      ctx.lineTo(pointerPos.x, pointerPos.y);
    }
    ctx.stroke();

    // Bright white core line
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = Math.max(3, this.cellSize * 0.06);
    ctx.globalAlpha = 0.92;
    ctx.stroke();
    ctx.restore();
  }

  _drawGem(ctx, gem, { isSelected, isChained, isHint, isHover }) {
    const cx = this.boardX + (gem.visCol + 0.5) * this.cellSize;
    const cy = this.boardY + (gem.visRow + 0.5) * this.cellSize;
    const baseR = this.cellSize * 0.405;

    let scale = gem.scale;
    if (isSelected) scale *= 1.12 + Math.sin(this.time * 7) * 0.03;
    else if (isChained) scale *= 1.14;
    else if (isHover) scale *= 1.06;
    else if (isHint) scale *= 1.0 + Math.sin(this.time * 5.2) * 0.07;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);
    ctx.globalAlpha = Math.max(0, Math.min(1, gem.alpha));

    if (gem.special === 'hypercube') {
      this._drawHypercube(ctx, baseR);
      ctx.restore();
      return;
    }

    const style = GEM_STYLES[gem.color] || GEM_STYLES[0];

    // Special power-up auras BEHIND the gem
    if (gem.special === 'flame') {
      this._drawFlameAura(ctx, baseR);
    } else if (gem.special === 'star') {
      this._drawStarAura(ctx, baseR);
    }

    // Soft contact shadow
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
    ctx.shadowBlur = 8;
    ctx.shadowOffsetY = 4;

    this._traceGemShape(ctx, style.shape, baseR);
    const bodyGrad = ctx.createRadialGradient(
      -baseR * 0.28,
      -baseR * 0.34,
      baseR * 0.08,
      0,
      baseR * 0.12,
      baseR * 1.15
    );
    bodyGrad.addColorStop(0, style.light);
    bodyGrad.addColorStop(0.52, style.mid);
    bodyGrad.addColorStop(1, style.dark);
    ctx.fillStyle = bodyGrad;
    ctx.fill();
    ctx.restore();

    // Inner faceted crown table
    ctx.save();
    this._traceGemShape(ctx, style.shape, baseR * 0.56);
    const crownGrad = ctx.createLinearGradient(-baseR * 0.4, -baseR * 0.5, baseR * 0.4, baseR * 0.5);
    crownGrad.addColorStop(0, 'rgba(255, 255, 255, 0.52)');
    crownGrad.addColorStop(0.45, 'rgba(255, 255, 255, 0.12)');
    crownGrad.addColorStop(1, 'rgba(0, 0, 0, 0.22)');
    ctx.fillStyle = crownGrad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();

    // Crisp rim outline
    this._traceGemShape(ctx, style.shape, baseR);
    ctx.strokeStyle = isChained ? '#ffffff' : style.rim;
    ctx.lineWidth = isChained ? 2.8 : 1.5;
    ctx.globalAlpha *= 0.85;
    ctx.stroke();

    // Glossy top-left specular highlight
    ctx.globalAlpha = gem.alpha * 0.88;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(-baseR * 0.28, -baseR * 0.36, baseR * 0.22, baseR * 0.11, -0.55, 0, Math.PI * 2);
    ctx.fill();

    // Twinkling starlight glint on random phase
    const glint = Math.max(0, Math.sin(this.time * 2.1 + gem.pulsePhase) - 0.86) / 0.14;
    if (glint > 0.05) {
      this._drawSparkle(ctx, baseR * 0.32, -baseR * 0.3, baseR * 0.26 * glint, '#ffffff');
    }

    // Special badges / overlays
    if (gem.special === 'flame') {
      this._drawSparkle(ctx, 0, 0, baseR * (0.42 + Math.sin(this.time * 10) * 0.08), '#fff5b8');
    } else if (gem.special === 'star') {
      ctx.save();
      ctx.rotate(this.time * 1.8);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.6;
      ctx.shadowColor = '#fff2a6';
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.moveTo(-baseR * 0.42, 0);
      ctx.lineTo(baseR * 0.42, 0);
      ctx.moveTo(0, -baseR * 0.42);
      ctx.lineTo(0, baseR * 0.42);
      ctx.stroke();
      ctx.restore();
    }

    // Blitz +5s Time Gem badge
    if (gem.timeBonus > 0) {
      ctx.save();
      const pulse = 1 + Math.sin(this.time * 7) * 0.08;
      ctx.strokeStyle = '#7dffb2';
      ctx.lineWidth = 2.6;
      ctx.shadowColor = '#46ff9a';
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.arc(0, 0, baseR * 1.05 * pulse, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = '#072a17';
      ctx.beginPath();
      ctx.roundRect(-baseR * 0.56, baseR * 0.32, baseR * 1.12, baseR * 0.56, 8);
      ctx.fill();
      ctx.strokeStyle = '#7dffb2';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      ctx.fillStyle = '#a8ffd0';
      ctx.font = `900 ${Math.round(baseR * 0.46)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`+${gem.timeBonus}s`, 0, baseR * 0.61);
      ctx.restore();
    }

    if (gem.flash > 0.02) {
      ctx.save();
      this._traceGemShape(ctx, style.shape, baseR);
      ctx.fillStyle = `rgba(255, 255, 255, ${gem.flash * 0.8})`;
      ctx.fill();
      ctx.restore();
    }

    ctx.restore();
  }

  _traceGemShape(ctx, shape, r) {
    ctx.beginPath();
    switch (shape) {
      case 'ruby': {
        // Faceted heart / octagon shield cut (super iconic!)
        ctx.moveTo(0, r * 0.96);
        ctx.lineTo(-r * 0.86, r * 0.16);
        ctx.lineTo(-r * 0.92, -r * 0.38);
        ctx.lineTo(-r * 0.45, -r * 0.88);
        ctx.lineTo(0, -r * 0.55);
        ctx.lineTo(r * 0.45, -r * 0.88);
        ctx.lineTo(r * 0.92, -r * 0.38);
        ctx.lineTo(r * 0.86, r * 0.16);
        ctx.closePath();
        break;
      }
      case 'sapphire': {
        // Royal rounded cushion square
        const s = r * 0.86;
        ctx.roundRect(-s, -s, s * 2, s * 2, r * 0.44);
        break;
      }
      case 'emerald': {
        // Classic crisp hexagon cut
        for (let i = 0; i < 6; i++) {
          const a = (Math.PI / 3) * i - Math.PI / 6;
          const x = Math.cos(a) * r * 0.96;
          const y = Math.sin(a) * r * 0.96;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
        break;
      }
      case 'topaz': {
        // Brilliant golden diamond / rhombus
        ctx.moveTo(0, -r * 1.04);
        ctx.lineTo(r * 0.94, 0);
        ctx.lineTo(0, r * 1.04);
        ctx.lineTo(-r * 0.94, 0);
        ctx.closePath();
        break;
      }
      case 'amethyst': {
        // Elegant pointed teardrop / shield cut
        ctx.moveTo(0, -r * 1.02);
        ctx.quadraticCurveTo(r * 0.98, -r * 0.12, r * 0.72, r * 0.58);
        ctx.quadraticCurveTo(0, r * 1.12, -r * 0.72, r * 0.58);
        ctx.quadraticCurveTo(-r * 0.98, -r * 0.12, 0, -r * 1.02);
        ctx.closePath();
        break;
      }
      case 'opal': {
        // Round brilliant pearl
        ctx.arc(0, 0, r * 0.9, 0, Math.PI * 2);
        break;
      }
      case 'aqua': {
        // Crisp 8-point marquis/star
        for (let i = 0; i < 8; i++) {
          const rad = i % 2 === 0 ? r * 1.04 : r * 0.6;
          const a = (Math.PI / 4) * i - Math.PI / 2;
          const x = Math.cos(a) * rad;
          const y = Math.sin(a) * rad;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
        break;
      }
      default:
        ctx.arc(0, 0, r * 0.9, 0, Math.PI * 2);
    }
  }

  _drawFlameAura(ctx, r) {
    const pulse = 1 + Math.sin(this.time * 10) * 0.11;
    const grad = ctx.createRadialGradient(0, 0, r * 0.4, 0, 0, r * 1.38 * pulse);
    grad.addColorStop(0, 'rgba(255, 250, 180, 0.95)');
    grad.addColorStop(0.45, 'rgba(255, 130, 32, 0.65)');
    grad.addColorStop(1, 'rgba(255, 40, 0, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.38 * pulse, 0, Math.PI * 2);
    ctx.fill();
  }

  _drawStarAura(ctx, r) {
    ctx.save();
    ctx.rotate(this.time * 2.2);
    const len = r * 1.38;
    const w = r * 0.34;
    const grad = ctx.createRadialGradient(0, 0, r * 0.1, 0, 0, len);
    grad.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
    grad.addColorStop(0.4, 'rgba(255, 232, 110, 0.72)');
    grad.addColorStop(1, 'rgba(255, 200, 60, 0)');
    ctx.fillStyle = grad;
    for (let i = 0; i < 4; i++) {
      ctx.rotate(Math.PI / 2);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-w * 0.5, -len * 0.25);
      ctx.lineTo(0, -len);
      ctx.lineTo(w * 0.5, -len * 0.25);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  _drawHypercube(ctx, r) {
    const t = this.time;
    // Outer prismatic halo
    const halo = ctx.createRadialGradient(0, 0, r * 0.3, 0, 0, r * 1.36);
    halo.addColorStop(0, 'rgba(255,255,255,0.95)');
    halo.addColorStop(0.45, `hsla(${(t * 140) % 360}, 95%, 65%, 0.55)`);
    halo.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.36, 0, Math.PI * 2);
    ctx.fill();

    // Spinning rainbow orb
    ctx.save();
    ctx.rotate(t * 1.6);
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      const a0 = (Math.PI * 2 * i) / 6;
      const a1 = (Math.PI * 2 * (i + 1)) / 6;
      ctx.arc(0, 0, r * 0.92, a0, a1);
      ctx.closePath();
      ctx.fillStyle = `hsl(${(i * 60 + t * 90) % 360}, 92%, 62%)`;
      ctx.fill();
    }
    ctx.restore();

    // Dark faceted core with bright ring
    const core = ctx.createRadialGradient(-r * 0.2, -r * 0.2, 2, 0, 0, r * 0.58);
    core.addColorStop(0, '#ffffff');
    core.addColorStop(0.42, '#fff5d1');
    core.addColorStop(1, '#26143a');
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.56, 0, Math.PI * 2);
    ctx.fill();

    // Outer white rim
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.92, 0, Math.PI * 2);
    ctx.stroke();

    this._drawSparkle(ctx, 0, 0, r * (0.48 + Math.sin(t * 9) * 0.1), '#ffffff');
  }

  _drawSparkle(ctx, x, y, r, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let i = 0; i < 4; i++) {
      const a = (Math.PI / 2) * i;
      ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      const a2 = a + Math.PI / 4;
      ctx.lineTo(Math.cos(a2) * r * 0.26, Math.sin(a2) * r * 0.26);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  _drawBeams(ctx) {
    this.beams.forEach((b) => {
      const a = b.life / b.maxLife;
      const half = this.cellSize * 0.42 * b.thickness * a;
      ctx.save();
      ctx.globalAlpha = a * 0.9;
      ctx.fillStyle = '#fff5b0';
      ctx.shadowColor = '#ffcf48';
      ctx.shadowBlur = 24;
      ctx.fillRect(this.boardX, b.y - half, this.boardSize, half * 2);
      ctx.fillRect(b.x - half, this.boardY, half * 2, this.boardSize);

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(this.boardX, b.y - half * 0.42, this.boardSize, half * 0.84);
      ctx.fillRect(b.x - half * 0.42, this.boardY, half * 0.84, this.boardSize);
      ctx.restore();
    });
  }

  _drawShockwaves(ctx) {
    this.shockwaves.forEach((s) => {
      const a = s.life / s.maxLife;
      ctx.save();
      ctx.globalAlpha = a * 0.88;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = Math.max(2, 10 * a);
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    });
  }

  _drawLightning(ctx) {
    this.lightning.forEach((bolt) => {
      const a = bolt.life / bolt.maxLife;
      ctx.save();
      ctx.globalAlpha = a;
      ctx.strokeStyle = bolt.color;
      ctx.lineWidth = 5 * a;
      ctx.shadowColor = bolt.color;
      ctx.shadowBlur = 16;
      ctx.beginPath();
      bolt.pts.forEach((p, idx) => {
        if (idx === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      });
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2 * a;
      ctx.stroke();
      ctx.restore();
    });
  }

  _drawParticles(ctx) {
    this.particles.forEach((p) => {
      const a = Math.max(0, p.life / p.maxLife);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      if (p.shape === 'diamond') {
        ctx.beginPath();
        ctx.moveTo(0, -p.size);
        ctx.lineTo(p.size * 0.8, 0);
        ctx.lineTo(0, p.size);
        ctx.lineTo(-p.size * 0.8, 0);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, p.size * 0.72, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    });
  }

  _drawPopups(ctx) {
    this.popups.forEach((pop) => {
      const a = Math.min(1, (pop.life / pop.maxLife) * 1.45);
      const size = Math.round(Math.max(18, this.cellSize * 0.34) * pop.scale);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.font = `900 ${size}px Georgia, 'Times New Roman', serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 5;
      ctx.strokeStyle = 'rgba(20, 6, 18, 0.88)';
      ctx.strokeText(pop.text, pop.x, pop.y);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, pop.x, pop.y);
      ctx.restore();
    });
  }

  /**
   * Renders the full-viewport living theme backdrop onto a separate background canvas.
   */
  renderBackground(bgCanvas, dt) {
    this._bgTime = (this._bgTime || 0) + dt;
    const ctx = bgCanvas.getContext('2d');
    const w = bgCanvas.clientWidth || window.innerWidth;
    const h = bgCanvas.clientHeight || window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    if (bgCanvas.width !== Math.round(w * dpr) || bgCanvas.height !== Math.round(h * dpr)) {
      bgCanvas.width = Math.round(w * dpr);
      bgCanvas.height = Math.round(h * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const t = this.theme.canvas;
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, t.bgTop);
    grad.addColorStop(0.52, t.bgMid);
    grad.addColorStop(1, t.bgBottom);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Warm atmospheric glow pools
    const g1 = ctx.createRadialGradient(w * 0.22, h * 0.28, 20, w * 0.22, h * 0.28, w * 0.5);
    g1.addColorStop(0, t.glowColor);
    g1.addColorStop(1, 'transparent');
    ctx.fillStyle = g1;
    ctx.fillRect(0, 0, w, h);

    const g2 = ctx.createRadialGradient(w * 0.82, h * 0.72, 20, w * 0.82, h * 0.72, w * 0.5);
    g2.addColorStop(0, t.glowSecondary);
    g2.addColorStop(1, 'transparent');
    ctx.fillStyle = g2;
    ctx.fillRect(0, 0, w, h);

    // Animated ambient particles
    this.ambient.forEach((p) => {
      p.x += p.speedX * dt;
      p.y += p.speedY * dt;
      if (p.y < -0.06) {
        p.y = 1.06;
        p.x = Math.random();
      }
      if (p.x < -0.05) p.x = 1.05;
      if (p.x > 1.05) p.x = -0.05;

      const twinkle = 0.55 + Math.sin(this._bgTime * 1.4 + p.phase) * 0.45;
      ctx.save();
      ctx.globalAlpha = twinkle;
      ctx.fillStyle = t.particleColors[p.colorIdx] || '#ffffff';
      const radius =
        this.theme.ambientType === 'stars'
          ? Math.max(1.2, p.r * 0.16)
          : this.theme.ambientType === 'pollen'
          ? Math.max(2.5, p.r * 0.35)
          : p.r * 1.25;
      ctx.beginPath();
      ctx.arc(p.x * w, p.y * h, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
  }
}
