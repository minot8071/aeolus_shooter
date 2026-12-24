// 2D Top-Down Battlefield Canvas Renderer + Side-Profile Weapon Illustrator
// Inspired by Endless War 3: offscreen persistent decal layer, tactical cursor HUD, tanks, indoor tiles & foliage

import { OBSTACLE_TYPES, PICKUP_TYPES, TEAMS } from '../shared/constants.js';
import { WEAPONS } from '../shared/weapons.js';

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

export class BattlefieldRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.groundCanvas = document.createElement('canvas');
    this.groundCtx = this.groundCanvas.getContext('2d');

    this.dpr = 1;
    this.groundDpr = 1;
    this.viewW = canvas.width || 800;
    this.viewH = canvas.height || 600;

    this.camX = 0;
    this.camY = 0;
    this.shakeMag = 0;
    this.goreFx = true;

    this.particles = [];
    this.smokePuffs = [];
    this.lightningBolts = [];
    this.slashArcs = [];
    this.shockwaves = [];
    this.floatingTexts = [];
    this.muzzleFlashes = [];

    this.mapDef = null;
  }

  resize(cssW, cssH, dpr = window.devicePixelRatio || 1) {
    const safeDpr = clamp(dpr, 1, 2.5);
    this.dpr = safeDpr;
    this.viewW = Math.max(1, Math.floor(cssW));
    this.viewH = Math.max(1, Math.floor(cssH));
    this.canvas.width = Math.floor(this.viewW * safeDpr);
    this.canvas.height = Math.floor(this.viewH * safeDpr);
  }

  initMap(mapDef) {
    this.mapDef = mapDef;
    this.groundDpr = clamp(window.devicePixelRatio || 1, 1, mapDef.width > 2000 ? 1.5 : 2);
    this.groundCanvas.width = Math.round(mapDef.width * this.groundDpr);
    this.groundCanvas.height = Math.round(mapDef.height * this.groundDpr);
    this.groundCtx.setTransform(this.groundDpr, 0, 0, this.groundDpr, 0, 0);
    this.particles = [];
    this.smokePuffs = [];
    this.lightningBolts = [];
    this.slashArcs = [];
    this.shockwaves = [];
    this.floatingTexts = [];
    this.muzzleFlashes = [];
    this.shakeMag = 0;

    this.bakeStaticTerrain(mapDef);
  }

  bakeStaticTerrain(mapDef) {
    const g = this.groundCtx;
    const { width: W, height: H, palette } = mapDef;

    // 1. Vibrant SAR-style Park / Woodland / Twilight Bio-Reserve Terrain
    const palettes = {
      arid_olive: {
        base: '#67b85c',
        blobs: ['#5bab50', '#77c569', '#84cc72', '#55a24a'],
        tuft: '#3b7d34',
        speck: '#b7e48b',
      },
      jungle_green: {
        base: '#469c56',
        blobs: ['#3b8949', '#55ad63', '#2f783d', '#62ba70'],
        tuft: '#255c2e',
        speck: '#fef08a',
      },
      mutant_wasteland: {
        base: '#4d6075',
        blobs: ['#425368', '#5a7088', '#3a4b5f', '#667c94'],
        tuft: '#2c3a4a',
        speck: '#7dd3fc',
      },
    };
    const pal = palettes[palette] || palettes.arid_olive;

    g.fillStyle = pal.base;
    g.fillRect(0, 0, W, H);

    let seed = mapDef.id.split('').reduce((a, c) => a + c.charCodeAt(0) * 31, 7);
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    for (let i = 0; i < 40; i++) {
      g.fillStyle = pal.blobs[i % pal.blobs.length];
      const cx = rand() * W;
      const cy = rand() * H;
      const rx = 140 + rand() * 250;
      const ry = 100 + rand() * 200;
      const rot = rand() * Math.PI;
      g.save();
      g.translate(cx, cy);
      g.rotate(rot);
      g.beginPath();
      const pts = [];
      const steps = 16;
      for (let s = 0; s < steps; s++) {
        const a = (Math.PI * 2 * s) / steps;
        const wobble = 0.8 + Math.sin(a * 3 + i) * 0.16 + Math.cos(a * 2 - i) * 0.08;
        pts.push({ x: Math.cos(a) * rx * wobble, y: Math.sin(a) * ry * wobble });
      }
      for (let s = 0; s < steps; s++) {
        const curr = pts[s];
        const next = pts[(s + 1) % steps];
        const midX = (curr.x + next.x) / 2;
        const midY = (curr.y + next.y) / 2;
        if (s === 0) {
          const prev = pts[steps - 1];
          g.moveTo((prev.x + curr.x) / 2, (prev.y + curr.y) / 2);
        }
        g.quadraticCurveTo(curr.x, curr.y, midX, midY);
      }
      g.closePath();
      g.fill();
      g.restore();
    }

    // Crisp cartoon grass tufts & tiny pebbles / wildflowers
    g.strokeStyle = pal.tuft;
    g.lineWidth = 2;
    g.lineCap = 'round';
    for (let i = 0; i < 160; i++) {
      const gx = rand() * W;
      const gy = rand() * H;
      g.beginPath();
      g.moveTo(gx, gy);
      g.lineTo(gx - 4, gy - 7);
      g.moveTo(gx, gy);
      g.lineTo(gx + 4, gy - 6);
      g.stroke();
    }
    g.fillStyle = pal.speck;
    for (let i = 0; i < 95; i++) {
      const sx = rand() * W;
      const sy = rand() * H;
      g.beginPath();
      g.arc(sx, sy, 1.8 + rand() * 1.8, 0, Math.PI * 2);
      g.fill();
    }

    // 2. Indoor Room Floors & Props
    for (const fl of mapDef.floors || []) {
      this.drawFloorPattern(g, fl);
      for (const prop of fl.props || []) {
        this.drawFloorProp(g, prop);
      }
    }

    // 3. Map Border Trim
    g.strokeStyle = '#16202c';
    g.lineWidth = 10;
    g.strokeRect(5, 5, W - 10, H - 10);
  }

  drawFloorPattern(g, fl) {
    const { x, y, w, h, style } = fl;
    g.save();
    g.beginPath();
    g.rect(x, y, w, h);
    g.clip();

    if (style === 'red_checker' || style === 'blue_checker' || style === 'navy_checker') {
      const baseCol =
        style === 'red_checker'
          ? '#e7d3b8'
          : style === 'navy_checker'
            ? '#cbd5e1'
            : '#dce7f2';
      const seamCol =
        style === 'red_checker'
          ? '#cbb292'
          : style === 'navy_checker'
            ? '#94a3b8'
            : '#b7c7d8';
      const accentCol =
        style === 'red_checker'
          ? 'rgba(217, 119, 6, 0.12)'
          : style === 'navy_checker'
            ? 'rgba(14, 165, 233, 0.12)'
            : 'rgba(59, 130, 246, 0.10)';
      const tile = 26;
      g.fillStyle = baseCol;
      g.fillRect(x, y, w, h);
      g.fillStyle = accentCol;
      for (let ty = y; ty < y + h; ty += tile) {
        const row = Math.floor((ty - y) / tile);
        for (let tx = x; tx < x + w; tx += tile) {
          const col = Math.floor((tx - x) / tile);
          if ((row + col) % 2 === 0) {
            g.fillRect(tx, ty, tile, tile);
          }
        }
      }
      g.strokeStyle = seamCol;
      g.lineWidth = 1.4;
      for (let tx = x; tx <= x + w; tx += tile) {
        g.beginPath();
        g.moveTo(tx, y);
        g.lineTo(tx, y + h);
        g.stroke();
      }
      for (let ty = y; ty <= y + h; ty += tile) {
        g.beginPath();
        g.moveTo(x, ty);
        g.lineTo(x + w, ty);
        g.stroke();
      }
    } else if (style === 'wood_herringbone' || style === 'wood_cabin') {
      g.fillStyle = style === 'wood_cabin' ? '#a6743f' : '#bc8850';
      g.fillRect(x, y, w, h);
      g.strokeStyle = 'rgba(72, 42, 16, 0.42)';
      g.lineWidth = 2;
      const plankH = 22;
      for (let ty = y; ty < y + h; ty += plankH) {
        g.beginPath();
        g.moveTo(x, ty);
        g.lineTo(x + w, ty);
        g.stroke();
        const offset = (Math.floor((ty - y) / plankH) % 2) * 34;
        for (let tx = x + offset; tx < x + w; tx += 68) {
          g.beginPath();
          g.moveTo(tx, ty);
          g.lineTo(tx, ty + plankH);
          g.stroke();
        }
      }
    } else if (style === 'concrete_bridge') {
      g.fillStyle = '#94a3b8';
      g.fillRect(x, y, w, h);
      g.strokeStyle = '#64748b';
      g.lineWidth = 2;
      for (let tx = x; tx < x + w; tx += 44) {
        g.beginPath();
        g.moveTo(tx, y);
        g.lineTo(tx, y + h);
        g.stroke();
      }
      g.fillStyle = '#854d0e';
      g.strokeStyle = '#16202c';
      g.lineWidth = 2;
      g.fillRect(x, y + 2, w, 9);
      g.strokeRect(x, y + 2, w, 9);
      g.fillRect(x, y + h - 11, w, 9);
      g.strokeRect(x, y + h - 11, w, 9);
    }

    g.strokeStyle = 'rgba(22, 32, 44, 0.28)';
    g.lineWidth = 8;
    g.strokeRect(x + 4, y + 4, w - 8, h - 8);
    g.restore();
  }

  drawFloorProp(g, prop) {
    g.save();
    if (prop.type === 'rug') {
      g.fillStyle = '#7c6f64';
      g.fillRect(prop.x, prop.y, prop.w, prop.h);
      g.strokeStyle = '#443c35';
      g.lineWidth = 5;
      g.strokeRect(prop.x + 6, prop.y + 6, prop.w - 12, prop.h - 12);
      g.fillStyle = 'rgba(45, 36, 30, 0.35)';
      g.beginPath();
      g.ellipse(
        prop.x + prop.w / 2,
        prop.y + prop.h / 2,
        prop.w * 0.28,
        prop.h * 0.3,
        0,
        0,
        Math.PI * 2
      );
      g.fill();
    } else if (prop.type === 'sofa') {
      g.fillStyle = '#5c0a0a';
      g.fillRect(prop.x, prop.y, prop.w, prop.h);
      g.strokeStyle = '#360505';
      g.lineWidth = 3;
      g.strokeRect(prop.x, prop.y, prop.w, prop.h);
    } else if (prop.type === 'desk') {
      g.fillStyle = '#855836';
      g.fillRect(prop.x, prop.y, prop.w, prop.h);
      g.strokeStyle = '#4a2e18';
      g.lineWidth = 2;
      g.strokeRect(prop.x, prop.y, prop.w, prop.h);
    } else if (prop.type === 'bed' || prop.type === 'bunk') {
      g.fillStyle = '#2d4b5a';
      g.fillRect(prop.x, prop.y, prop.w, prop.h);
      g.fillStyle = '#e2e8f0';
      g.fillRect(prop.x + 8, prop.y + 8, Math.min(46, prop.w - 16), Math.min(28, prop.h - 16));
      g.strokeStyle = '#1e293b';
      g.lineWidth = 2;
      g.strokeRect(prop.x, prop.y, prop.w, prop.h);
    } else if (prop.type === 'locker') {
      g.fillStyle = '#8a6922';
      g.fillRect(prop.x, prop.y, prop.w, prop.h);
      g.strokeStyle = '#4d390e';
      g.strokeRect(prop.x, prop.y, prop.w, prop.h);
    } else if (prop.type === 'torpedo_rack') {
      g.fillStyle = '#253816';
      g.beginPath();
      g.ellipse(prop.x + prop.w * 0.5, prop.y + prop.h * 0.5, prop.w * 0.48, prop.h * 0.28, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#a3e635';
      g.fillRect(prop.x + prop.w * 0.2, prop.y + prop.h * 0.36, 8, prop.h * 0.28);
    } else if (prop.type === 'stall') {
      g.fillStyle = '#e2e8f0';
      g.beginPath();
      g.ellipse(prop.x + 26, prop.y + 20, 18, 13, 0, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = '#64748b';
      g.stroke();
    } else if (prop.type === 'puddle') {
      g.fillStyle = 'rgba(56, 189, 248, 0.52)';
      g.beginPath();
      g.ellipse(prop.x + prop.w / 2, prop.y + prop.h / 2, prop.w / 2, prop.h / 2, 0.2, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
  }

  // Stamp permanent decals onto groundCanvas (0 ongoing FPS cost!)
  stampScorch(x, y, radius, kind = 'he') {
    const g = this.groundCtx;
    g.save();
    const r = radius * 0.62;
    const grad = g.createRadialGradient(x, y, r * 0.08, x, y, r);
    if (kind === 'emp') {
      grad.addColorStop(0, 'rgba(14, 116, 144, 0.55)');
      grad.addColorStop(0.6, 'rgba(15, 23, 42, 0.35)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    } else {
      grad.addColorStop(0, 'rgba(10, 10, 10, 0.92)');
      grad.addColorStop(0.55, 'rgba(24, 24, 20, 0.65)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    }
    g.fillStyle = grad;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }

  stampCasing(x, y, angle) {
    const g = this.groundCtx;
    g.save();
    const ejAngle = angle + Math.PI / 2 + (Math.random() - 0.5) * 0.6;
    const dist = 12 + Math.random() * 14;
    g.translate(x + Math.cos(ejAngle) * dist, y + Math.sin(ejAngle) * dist);
    g.rotate(Math.random() * Math.PI);
    g.fillStyle = '#eab308';
    g.fillRect(-3, -1.2, 6, 2.4);
    g.restore();
  }

  stampKillDecal(evt) {
    const g = this.groundCtx;
    g.save();
    g.translate(evt.x, evt.y);

    if (evt.isTank) {
      g.rotate(evt.angle || 0);
      g.fillStyle = '#334155';
      g.strokeStyle = '#16202c';
      g.lineWidth = 3;
      g.beginPath();
      g.roundRect(-46, -32, 92, 64, 10);
      g.fill();
      g.stroke();
      g.fillStyle = '#1e293b';
      g.beginPath();
      g.arc(0, 0, 18, 0, Math.PI * 2);
      g.fill();
      g.restore();
      return;
    }

    if (evt.isCobraCar) {
      g.rotate(evt.angle || 0);
      g.fillStyle = '#1e3a8a';
      g.strokeStyle = '#0f172a';
      g.lineWidth = 2.5;
      g.beginPath();
      g.roundRect(-24, -13, 48, 26, 7);
      g.fill();
      g.stroke();
      g.restore();
      return;
    }

    if (this.goreFx) {
      // Comic SAR feather/berry KO puff + dropped tactical backpack
      const puffs = evt.cause === 'explosion' ? 10 : 6;
      for (let i = 0; i < puffs; i++) {
        const a = (Math.PI * 2 * i) / puffs + Math.random() * 0.4;
        const d = 6 + Math.random() * 14;
        g.fillStyle =
          i % 2 === 0
            ? 'rgba(244, 114, 182, 0.65)'
            : 'rgba(255, 255, 255, 0.78)';
        g.beginPath();
        g.arc(Math.cos(a) * d, Math.sin(a) * d, 4 + Math.random() * 4, 0, Math.PI * 2);
        g.fill();
      }
      g.rotate(evt.angle || 0);
      g.fillStyle = evt.isMutant ? '#65a30d' : '#f59e0b';
      g.strokeStyle = '#16202c';
      g.lineWidth = 2;
      g.beginPath();
      g.roundRect(-10, -8, 20, 16, 5);
      g.fill();
      g.stroke();
      g.strokeStyle = '#ffffff';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(-4, -3);
      g.lineTo(4, 3);
      g.moveTo(4, -3);
      g.lineTo(-4, 3);
      g.stroke();
    } else {
      g.strokeStyle = 'rgba(255, 255, 255, 0.5)';
      g.lineWidth = 2;
      g.beginPath();
      g.arc(0, 0, 11, 0, Math.PI * 2);
      g.stroke();
    }
    g.restore();
  }

  stampRubble(evt) {
    const g = this.groundCtx;
    g.save();
    for (let i = 0; i < 12; i++) {
      const rx = evt.x + (Math.random() - 0.5) * evt.w;
      const ry = evt.y + (Math.random() - 0.5) * evt.h;
      g.fillStyle =
        evt.obsType === OBSTACLE_TYPES.SANDBAG
          ? '#8a7f47'
          : evt.obsType === OBSTACLE_TYPES.CRATE
            ? '#784c24'
            : '#475569';
      g.fillRect(rx - 5, ry - 4, 10, 8);
    }
    g.restore();
  }

  handleEvents(events, sound, listenerX, listenerY) {
    for (const evt of events) {
      if (evt.type === 'shot') {
        sound.playShot(evt.weaponId, evt.x, evt.y, listenerX, listenerY);
        if (
          evt.weaponId !== 'tesla' &&
          evt.weaponId !== 'flamer' &&
          evt.weaponId !== 'rpg7' &&
          evt.weaponId !== 'tank_he'
        ) {
          this.stampCasing(evt.x, evt.y, evt.angle);
        }
        this.muzzleFlashes.push({
          x: evt.x,
          y: evt.y,
          angle: evt.angle,
          color: evt.weaponId === 'tesla' ? '#38bdf8' : '#fef08a',
          size: evt.isTank ? 28 : 15,
          life: 0.06,
        });
        if (evt.isTank) this.shakeMag = Math.max(this.shakeMag, 6);
      } else if (evt.type === 'slash') {
        sound.playSlash(sound.calcAttenuation(evt.x, evt.y, listenerX, listenerY));
        this.slashArcs.push({
          x: evt.x,
          y: evt.y,
          angle: evt.angle,
          range: evt.range,
          color: evt.isMutant ? '#84cc16' : '#e2e8f0',
          life: 0.14,
          maxLife: 0.14,
        });
      } else if (evt.type === 'hit') {
        const sparkColor =
          evt.ricochet
            ? '#f8fafc'
            : evt.isTank
              ? '#fbbf24'
              : this.goreFx
                ? '#f472b6'
                : '#38bdf8';
        for (let i = 0; i < (evt.ricochet ? 7 : 5); i++) {
          const a = Math.random() * Math.PI * 2;
          const sp = 55 + Math.random() * 140;
          this.particles.push({
            x: evt.x,
            y: evt.y,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp,
            size: 2.5 + Math.random() * 2.5,
            color: sparkColor,
            life: 0.2 + Math.random() * 0.14,
            maxLife: 0.34,
          });
        }
        if (Math.hypot(evt.x - listenerX, evt.y - listenerY) < 780) {
          const fm = evt.falloffMult ?? 1;
          let dmgColor = fm >= 0.85 ? '#fef08a' : fm >= 0.5 ? '#f8fafc' : '#94a3b8';
          let fontSize = fm >= 0.85 ? 14 : fm >= 0.5 ? 12 : 11;
          let dmgText = `-${evt.damage}`;
          if (evt.ricochet) {
            dmgColor = '#cbd5e1';
            fontSize = 11;
            dmgText = `🛡 -${evt.damage}`;
          } else if (evt.isTank) {
            dmgColor = '#fb923c';
            fontSize = 15;
          }
          if (this.floatingTexts.length > 42) this.floatingTexts.shift();
          this.floatingTexts.push({
            x: evt.x + (Math.random() - 0.5) * 14,
            y: evt.y - 16,
            text: dmgText,
            color: dmgColor,
            fontSize,
            life: 0.65,
            maxLife: 0.65,
          });
        }
      } else if (evt.type === 'wallHit') {
        for (let i = 0; i < 5; i++) {
          const a = Math.random() * Math.PI * 2;
          const sp = 50 + Math.random() * 110;
          this.particles.push({
            x: evt.x,
            y: evt.y,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp,
            size: 2 + Math.random() * 2,
            color: '#fde047',
            life: 0.18,
            maxLife: 0.18,
          });
        }
      } else if (evt.type === 'kill') {
        this.stampKillDecal(evt);
      } else if (evt.type === 'explosion') {
        sound.playExplosion(evt.kind, evt.x, evt.y, listenerX, listenerY);
        this.stampScorch(evt.x, evt.y, evt.radius, evt.kind);
        const mini = Boolean(evt.isMiniBlast || evt.radius <= 75);
        const isAirburst = evt.kind === 'he_airburst';
        if (isAirburst) {
          this.shockwaves.push({
            x: evt.x,
            y: evt.y,
            r: 18,
            maxR: evt.radius || 185,
            life: 0.32,
            maxLife: 0.32,
            color: '#fb923c',
          });
        }
        const distToCam = Math.hypot(evt.x - listenerX, evt.y - listenerY);
        if (distToCam < 900) {
          this.shakeMag = Math.max(this.shakeMag, (1 - distToCam / 900) * (mini ? 4 : isAirburst ? 19 : 16));
        }
        const fireColor = evt.kind === 'emp' ? '#38bdf8' : '#fb923c';
        const sparkCount = mini ? 10 : isAirburst ? 30 : 24;
        for (let i = 0; i < sparkCount; i++) {
          const a = Math.random() * Math.PI * 2;
          const sp = (mini ? 60 : 80) + Math.random() * (mini ? 150 : 260);
          this.particles.push({
            x: evt.x,
            y: evt.y,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp,
            size: (mini ? 3.5 : 5) + Math.random() * (mini ? 4 : 8),
            color: i % 3 === 0 ? '#fef08a' : fireColor,
            life: 0.25 + Math.random() * 0.2,
            maxLife: 0.5,
          });
        }
        const smokeCount = mini ? 1 : 5;
        for (let i = 0; i < smokeCount; i++) {
          this.smokePuffs.push({
            x: evt.x + (Math.random() - 0.5) * (mini ? 18 : 40),
            y: evt.y + (Math.random() - 0.5) * (mini ? 18 : 40),
            vx: (Math.random() - 0.5) * 22,
            vy: -10 - Math.random() * 18,
            r: (mini ? 12 : 22) + Math.random() * (mini ? 10 : 24),
            life: (mini ? 0.9 : 1.8) + Math.random() * 0.8,
            maxLife: 2.9,
          });
        }
      } else if (evt.type === 'lightning') {
        sound.playTeslaZap(0.3);
        this.lightningBolts.push({
          arcs: evt.arcs,
          life: 0.22,
          maxLife: 0.22,
        });
      } else if (evt.type === 'obstacleDestroyed') {
        this.stampRubble(evt);
      } else if (evt.type === 'zombieInfect') {
        for (let i = 0; i < 14; i++) {
          const a = Math.random() * Math.PI * 2;
          const sp = 45 + Math.random() * 145;
          this.particles.push({
            x: evt.x,
            y: evt.y,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp,
            size: 3 + Math.random() * 3.5,
            color: i % 2 === 0 ? '#a3e635' : '#4ade80',
            life: 0.35 + Math.random() * 0.2,
            maxLife: 0.55,
          });
        }
        if (Math.hypot(evt.x - listenerX, evt.y - listenerY) < 900) {
          this.floatingTexts.push({
            x: evt.x,
            y: evt.y - 20,
            text: '☣ 屍變！',
            color: '#a3e635',
            fontSize: 15,
            life: 1.25,
            maxLife: 1.25,
          });
        }
      } else if (evt.type === 'zombieLunge') {
        sound.playZombieLunge(evt.x, evt.y, listenerX, listenerY);
        for (let i = 0; i < 6; i++) {
          const backAng = evt.angle + Math.PI + (Math.random() - 0.5) * 0.9;
          const sp = 55 + Math.random() * 95;
          this.particles.push({
            x: evt.x,
            y: evt.y,
            vx: Math.cos(backAng) * sp,
            vy: Math.sin(backAng) * sp,
            size: 3 + Math.random() * 2.5,
            color: '#84cc16',
            life: 0.22 + Math.random() * 0.12,
            maxLife: 0.34,
          });
        }
      } else if (evt.type === 'dodge') {
        if (Math.hypot(evt.x - listenerX, evt.y - listenerY) < 820 && this.floatingTexts.length < 36) {
          this.floatingTexts.push({
            x: evt.x + (Math.random() - 0.5) * 16,
            y: evt.y - 22,
            text: '⚡ 閃避！',
            color: '#38bdf8',
            fontSize: 13,
            life: 0.55,
            maxLife: 0.55,
          });
        }
      } else if (evt.type === 'pickup') {
        if (Math.hypot(evt.x - listenerX, evt.y - listenerY) < 120) {
          sound.playPickup(evt.pickupType);
        }
        const label =
          evt.pickupType === PICKUP_TYPES.MEDKIT
            ? '+45 HP'
            : evt.pickupType === PICKUP_TYPES.ARMOR
              ? '+55 ARMOR'
              : '+AMMO & GRENADES';
        const color =
          evt.pickupType === PICKUP_TYPES.MEDKIT
            ? '#4ade80'
            : evt.pickupType === PICKUP_TYPES.ARMOR
              ? '#60a5fa'
              : '#facc15';
        this.floatingTexts.push({
          x: evt.x,
          y: evt.y - 12,
          text: label,
          color,
          life: 1.1,
          maxLife: 1.1,
        });
      } else if (evt.type === 'reload') {
        if (Math.hypot(evt.x - listenerX, evt.y - listenerY) < 40) {
          sound.playReload();
        }
      } else if (evt.type === 'sectorCleared' || evt.type === 'missionCompleted') {
        sound.playVictory();
      }
    }
  }

  updateVisuals(dt, localUnit, mouseScreenX, mouseScreenY) {
    const cw = this.viewW;
    const ch = this.viewH;

    if (localUnit && this.mapDef) {
      // Tactical camera look-ahead toward mouse cursor (classic shooter feel!)
      const lookOffsetX = ((mouseScreenX - cw / 2) / Math.max(1, cw / 2)) * 125;
      const lookOffsetY = ((mouseScreenY - ch / 2) / Math.max(1, ch / 2)) * 95;
      const targetX = clamp(
        localUnit.x + lookOffsetX - cw / 2,
        0,
        Math.max(0, this.mapDef.width - cw)
      );
      const targetY = clamp(
        localUnit.y + lookOffsetY - ch / 2,
        0,
        Math.max(0, this.mapDef.height - ch)
      );
      const smooth = Math.min(1, dt * 10);
      this.camX += (targetX - this.camX) * smooth;
      this.camY += (targetY - this.camY) * smooth;
    }

    if (this.shakeMag > 0) {
      this.shakeMag = Math.max(0, this.shakeMag - 38 * dt);
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.92;
      p.vy *= 0.92;
      p.life -= dt;
      if (p.life <= 0) this.particles.splice(i, 1);
    }

    for (let i = this.smokePuffs.length - 1; i >= 0; i--) {
      const s = this.smokePuffs[i];
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.r += 12 * dt;
      s.life -= dt;
      if (s.life <= 0) this.smokePuffs.splice(i, 1);
    }

    for (let i = this.muzzleFlashes.length - 1; i >= 0; i--) {
      this.muzzleFlashes[i].life -= dt;
      if (this.muzzleFlashes[i].life <= 0) this.muzzleFlashes.splice(i, 1);
    }

    for (let i = this.lightningBolts.length - 1; i >= 0; i--) {
      this.lightningBolts[i].life -= dt;
      if (this.lightningBolts[i].life <= 0) this.lightningBolts.splice(i, 1);
    }

    for (let i = this.slashArcs.length - 1; i >= 0; i--) {
      this.slashArcs[i].life -= dt;
      if (this.slashArcs[i].life <= 0) this.slashArcs.splice(i, 1);
    }

    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.life -= dt;
      if (sw.life <= 0) this.shockwaves.splice(i, 1);
    }

    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.y -= 28 * dt;
      ft.life -= dt;
      if (ft.life <= 0) this.floatingTexts.splice(i, 1);
    }
  }

  screenToWorld(sx, sy) {
    return {
      x: sx + this.camX,
      y: sy + this.camY,
    };
  }

  render(snapshot, localPlayerId, mouseX, mouseY) {
    if (!snapshot || !this.mapDef) return;
    const ctx = this.ctx;
    const cw = this.viewW;
    const ch = this.viewH;

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = '#090d0b';
    ctx.fillRect(0, 0, cw, ch);

    const shakeX = this.shakeMag > 0 ? (Math.random() - 0.5) * this.shakeMag : 0;
    const shakeY = this.shakeMag > 0 ? (Math.random() - 0.5) * this.shakeMag : 0;

    ctx.save();
    ctx.translate(-Math.round(this.camX + shakeX), -Math.round(this.camY + shakeY));

    // 1. Pre-baked Terrain + Persistent Battle Decals
    ctx.drawImage(this.groundCanvas, 0, 0, this.mapDef.width, this.mapDef.height);

    // 2. Lingering Fire / Napalm Hazard Zones
    for (const hz of snapshot.hazardZones || []) {
      const grad = ctx.createRadialGradient(hz.x, hz.y, 10, hz.x, hz.y, hz.r);
      grad.addColorStop(0, 'rgba(251, 146, 60, 0.55)');
      grad.addColorStop(0.65, 'rgba(234, 88, 12, 0.35)');
      grad.addColorStop(1, 'rgba(234, 88, 12, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(hz.x, hz.y, hz.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // 3. Extraction Zone ([THIS WAY] iconic yellow sign when sector cleared!)
    if (this.mapDef.extractionZone) {
      this.drawExtractionZone(ctx, this.mapDef.extractionZone, snapshot.sectorCleared);
    }

    // 4. Pickups (Medkits, Armor Shields, Ammo Crates)
    for (const pk of snapshot.pickups) {
      if (pk.active) this.drawPickup(ctx, pk, snapshot.time);
    }

    // 5. Dynamic Obstacles (Walls, Windows, Sandbags, Camo Trucks, Water)
    const obsStatusMap = new Map(snapshot.obstacles.map((o) => [o.id, o]));
    for (let i = 0; i < this.mapDef.obstacles.length; i++) {
      const staticObs = this.mapDef.obstacles[i];
      const stateObs = obsStatusMap.get(`obs_${i}`);
      if (stateObs?.destroyed) continue;
      this.drawObstacle(ctx, staticObs, stateObs, snapshot.time);
    }

    // 6. Living Units (Soldiers, Mutants, Cobra Car, Battle Tanks)
    const localUnit = snapshot.units.find((u) => u.id === localPlayerId);
    for (const u of snapshot.units) {
      if (!u.alive) continue;
      if (u.isTank) {
        this.drawBattleTank(ctx, u);
      } else if (u.isCobraCar) {
        this.drawCobraCar(ctx, u);
      } else {
        this.drawSoldier(ctx, u, u.id === localPlayerId);
      }
    }

    // 7. Projectiles, Thrown Grenades, Lightning, Slashes & Muzzle Flashes
    this.drawProjectiles(ctx, snapshot.projectiles);
    this.drawGrenades(ctx, snapshot.grenades);
    this.drawCombatEffects(ctx);

    // 8. Overhead Tropical Palm Foliage (soldiers walk underneath!)
    for (const tree of this.mapDef.foliage || []) {
      this.drawFoliage(ctx, tree, snapshot.time);
    }

    // 9. Smoke Clouds & Floating Pickup Texts
    for (const s of this.smokePuffs) {
      const alpha = clamp((s.life / s.maxLife) * 0.52, 0, 0.55);
      ctx.fillStyle = `rgba(148, 163, 168, ${alpha})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const ft of this.floatingTexts) {
      ctx.save();
      ctx.globalAlpha = clamp(ft.life / ft.maxLife, 0, 1);
      ctx.font = `900 ${ft.fontSize || 13}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#16202c';
      ctx.strokeText(ft.text, ft.x, ft.y);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    }

    ctx.restore();

    // 10. Offscreen Objective Pointer ([THIS WAY] arrow on screen edge when cleared!)
    if (snapshot.sectorCleared && this.mapDef.extractionZone && localUnit) {
      this.drawScreenEdgeExtractionHint(ctx, this.mapDef.extractionZone, cw, ch, snapshot.time);
    }

    // 11. Top-Left Tactical Radar Minimap
    this.drawMinimap(ctx, snapshot, localPlayerId);

    // 12. Iconic Endless War 3 Tactical Cursor + Live Ammo & Kickback Bloom!
    if (localUnit && localUnit.alive) {
      this.drawTacticalCrosshair(ctx, localUnit, mouseX, mouseY);
    }
  }

  drawExtractionZone(ctx, ez, active) {
    ctx.save();
    const now = performance.now();
    const pulse = 0.65 + Math.sin(now * 0.006) * 0.3;

    // Helipad Landing Circle + H Pad Markings
    ctx.strokeStyle = active
      ? `rgba(251, 191, 36, ${pulse})`
      : 'rgba(255, 255, 255, 0.28)';
    ctx.lineWidth = active ? 4 : 2;
    ctx.setLineDash([12, 8]);
    ctx.beginPath();
    ctx.arc(ez.x, ez.y, ez.r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.strokeStyle = active ? 'rgba(251, 191, 36, 0.45)' : 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(ez.x - 16, ez.y - 18);
    ctx.lineTo(ez.x - 16, ez.y + 18);
    ctx.moveTo(ez.x + 16, ez.y - 18);
    ctx.lineTo(ez.x + 16, ez.y + 18);
    ctx.moveTo(ez.x - 16, ez.y);
    ctx.lineTo(ez.x + 16, ez.y);
    ctx.stroke();

    if (active) {
      ctx.fillStyle = 'rgba(20, 184, 166, 0.22)';
      ctx.beginPath();
      ctx.arc(ez.x, ez.y, ez.r, 0, Math.PI * 2);
      ctx.fill();

      // Top-Down SpecOps Extraction Helicopter
      const bob = Math.sin(now * 0.005) * 3;
      const hx = ez.x;
      const hy = ez.y - 12 + bob;
      const heading = -0.32;
      const rotorAngle = now * 0.022;

      // Ground Drop Shadow
      ctx.save();
      ctx.translate(ez.x + 14, ez.y + 8);
      ctx.rotate(heading);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.35)';
      ctx.beginPath();
      ctx.ellipse(0, 0, 34, 16, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(-52, -3, 28, 6);
      ctx.restore();

      ctx.save();
      ctx.translate(hx, hy);
      ctx.rotate(heading);

      // Twin Landing Skids
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-22, -17);
      ctx.lineTo(22, -17);
      ctx.moveTo(-22, 17);
      ctx.lineTo(22, 17);
      ctx.stroke();

      // Tail Boom & Horizontal Stabilizers
      ctx.fillStyle = '#334155';
      ctx.strokeStyle = '#16202c';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.roundRect(-52, -4, 34, 8, 3);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(-46, -12, 6, 24);
      ctx.strokeRect(-46, -12, 6, 24);

      // Tail Rotor Blur
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 2;
      const tailSpan = 7 + Math.sin(now * 0.04) * 2;
      ctx.beginPath();
      ctx.moveTo(-51, -tailSpan);
      ctx.lineTo(-51, tailSpan);
      ctx.stroke();

      // Helicopter Main Fuselage
      ctx.fillStyle = '#1e293b';
      ctx.strokeStyle = '#16202c';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(2, 0, 30, 15, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Aeolus Amber Trim Stripe
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(-14, -4, 18, 8);

      // Glossy Cockpit Canopy
      ctx.fillStyle = '#38bdf8';
      ctx.strokeStyle = '#0c4a6e';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(17, 0, 11, 10, 0, -Math.PI * 0.55, Math.PI * 0.55);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.beginPath();
      ctx.ellipse(19, -3.5, 4, 2.2, 0.3, 0, Math.PI * 2);
      ctx.fill();

      // Main Rotor Wash Disc + 4 Spinning Rotor Blades
      ctx.fillStyle = 'rgba(226, 232, 240, 0.14)';
      ctx.beginPath();
      ctx.arc(-2, 0, 44, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.translate(-2, 0);
      ctx.rotate(rotorAngle);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1;
      for (let b = 0; b < 4; b++) {
        ctx.rotate(Math.PI / 2);
        ctx.fillRect(-2.5, 0, 5, 43);
        ctx.strokeRect(-2.5, 0, 5, 43);
      }
      ctx.fillStyle = '#fbbf24';
      ctx.strokeStyle = '#16202c';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      ctx.restore();

      // Extraction Pill Label
      ctx.fillStyle = '#fbbf24';
      ctx.strokeStyle = '#16202c';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(ez.x - 48, ez.y + 18, 96, 26, 10);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#16202c';
      ctx.font = '900 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('🚁 撤離直升機', ez.x, ez.y + 35);
    }
    ctx.restore();
  }

  drawPickup(ctx, pk, time) {
    const bob = Math.sin(time * 4 + pk.x) * 2.5;
    ctx.save();
    ctx.translate(pk.x, pk.y + bob);

    // Soft ground shadow
    ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
    ctx.beginPath();
    ctx.ellipse(0, 12, 13, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    if (pk.type === PICKUP_TYPES.MEDKIT) {
      // SAR Super Health Juice Bottle
      ctx.fillStyle = '#22c55e';
      ctx.strokeStyle = '#16202c';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.roundRect(-11, -10, 22, 22, 7);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#b45309';
      ctx.fillRect(-5, -15, 10, 6);
      ctx.strokeRect(-5, -15, 10, 6);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-2.5, -5, 5, 12);
      ctx.fillRect(-6, -1.5, 12, 5);
    } else if (pk.type === PICKUP_TYPES.ARMOR) {
      // SAR Cyan Tactical Kevlar Vest
      ctx.fillStyle = '#06b6d4';
      ctx.strokeStyle = '#16202c';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(-11, -12);
      ctx.lineTo(-4, -12);
      ctx.lineTo(0, -7);
      ctx.lineTo(4, -12);
      ctx.lineTo(11, -12);
      ctx.lineTo(13, 11);
      ctx.lineTo(-13, 11);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#bae6fd';
      ctx.fillRect(-7, 1, 14, 4);
    } else {
      // Amber Supply Crate
      ctx.fillStyle = '#f59e0b';
      ctx.strokeStyle = '#16202c';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.roundRect(-15, -11, 30, 22, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#16202c';
      ctx.font = '900 10px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('AMMO', 0, 3.5);
    }
    ctx.restore();
  }

  drawObstacle(ctx, obs, stateObs, time) {
    ctx.save();
    if (obs.type === OBSTACLE_TYPES.WATER) {
      ctx.fillStyle = '#0ea5e9';
      ctx.fillRect(obs.x, obs.y, obs.w, obs.h);
      ctx.strokeStyle = 'rgba(224, 242, 254, 0.55)';
      ctx.lineWidth = 2.5;
      const offset = (time * 28) % 36;
      for (let wy = obs.y + offset; wy < obs.y + obs.h; wy += 36) {
        ctx.beginPath();
        ctx.moveTo(obs.x + 14, wy);
        ctx.lineTo(obs.x + obs.w - 14, wy + 6);
        ctx.stroke();
      }
      ctx.restore();
      return;
    }

    if (obs.variant === 'rock') {
      ctx.fillStyle = '#94a3b8';
      ctx.strokeStyle = '#16202c';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.ellipse(
        obs.x + obs.w / 2,
        obs.y + obs.h / 2,
        obs.w / 2,
        obs.h / 2,
        0,
        0,
        Math.PI * 2
      );
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.beginPath();
      ctx.ellipse(
        obs.x + obs.w * 0.4,
        obs.y + obs.h * 0.35,
        obs.w * 0.2,
        obs.h * 0.16,
        -0.3,
        0,
        Math.PI * 2
      );
      ctx.fill();
      ctx.restore();
      return;
    }

    if (obs.type === OBSTACLE_TYPES.VEHICLE) {
      const { x, y, w, h } = obs;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.32)';
      ctx.beginPath();
      ctx.roundRect(x + 7, y + 7, w, h, 10);
      ctx.fill();

      ctx.fillStyle = '#38bdf8';
      ctx.strokeStyle = '#16202c';
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, 10);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#0284c7';
      ctx.fillRect(x + 8, y + 10, w - 16, h * 0.32);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(x + 14, y + 18, w - 28, 26);
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(x + 10, y + h - 54, w - 20, 44);
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(x + 16, y + h - 46, w * 0.44, 26);
      ctx.restore();
      return;
    }

    if (obs.type === OBSTACLE_TYPES.SANDBAG) {
      const { x, y, w, h } = obs;
      const hpRatio = stateObs?.hp ? stateObs.hp / stateObs.maxHp : 1;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.25)';
      ctx.fillRect(x + 3, y + 4, w, h);

      const horizontal = w >= h;
      const bagW = horizontal ? 24 : w - 4;
      const bagH = horizontal ? h - 4 : 24;
      const stepX = horizontal ? 20 : 0;
      const stepY = horizontal ? 0 : 20;
      const count = Math.max(2, Math.floor((horizontal ? w : h) / 20));

      for (let i = 0; i < count; i++) {
        const bx = x + 2 + i * stepX;
        const by = y + 2 + i * stepY;
        ctx.fillStyle = i % 2 === 0 ? '#d9b87c' : '#c7a467';
        ctx.strokeStyle = '#16202c';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(bx, by, Math.min(bagW, x + w - bx), Math.min(bagH, y + h - by), 7);
        ctx.fill();
        ctx.stroke();
      }
      if (hpRatio < 0.75) {
        ctx.fillStyle = `rgba(15, 23, 42, ${(1 - hpRatio) * 0.45})`;
        ctx.fillRect(x, y, w, h);
      }
      ctx.restore();
      return;
    }

    if (obs.type === OBSTACLE_TYPES.CRATE) {
      const { x, y, w, h } = obs;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
      ctx.fillRect(x + 4, y + 4, w, h);
      ctx.fillStyle = '#c8843c';
      ctx.strokeStyle = '#16202c';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, 5);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x + 4, y + 4);
      ctx.lineTo(x + w - 4, y + h - 4);
      ctx.moveTo(x + w - 4, y + 4);
      ctx.lineTo(x + 4, y + h - 4);
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (obs.type === OBSTACLE_TYPES.WINDOW) {
      ctx.fillStyle = 'rgba(125, 211, 252, 0.68)';
      ctx.fillRect(obs.x, obs.y, obs.w, obs.h);
      ctx.strokeStyle = '#16202c';
      ctx.lineWidth = 2;
      ctx.strokeRect(obs.x, obs.y, obs.w, obs.h);
      ctx.restore();
      return;
    }

    // Solid Wall or Breachable Cracked Wall
    ctx.fillStyle = obs.type === OBSTACLE_TYPES.CRACKED_WALL ? '#64748b' : '#263241';
    ctx.fillRect(obs.x, obs.y, obs.w, obs.h);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    ctx.strokeRect(obs.x, obs.y, obs.w, obs.h);

    if (obs.type === OBSTACLE_TYPES.CRACKED_WALL) {
      ctx.strokeStyle = '#fb923c';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(obs.x + 3, obs.y + 3);
      ctx.lineTo(obs.x + obs.w * 0.5, obs.y + obs.h * 0.6);
      ctx.lineTo(obs.x + obs.w - 3, obs.y + obs.h - 3);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawSoldier(ctx, u, isLocal) {
    ctx.save();
    ctx.translate(u.x, u.y);

    const playerPalette = {
      player_specops: { fur: '#f59e0b', inner: '#fef3c7', vest: '#0ea5e9', ear: 'pointed', ring: 'rgba(14, 165, 233, 0.88)' },
      player_p2: { fur: '#f472b6', inner: '#fce7f3', vest: '#8b5cf6', ear: 'round', ring: 'rgba(167, 139, 250, 0.9)' },
      player_p3: { fur: '#34d399', inner: '#d1fae5', vest: '#0d9488', ear: 'floppy', ring: 'rgba(45, 212, 191, 0.9)' },
      player_p4: { fur: '#fb923c', inner: '#ffedd5', vest: '#ec4899', ear: 'pointed', ring: 'rgba(244, 114, 182, 0.9)' },
      player_p5: { fur: '#93c5fd', inner: '#eff6ff', vest: '#2563eb', ear: 'pointed', ring: 'rgba(96, 165, 250, 0.9)' },
      player_p6: { fur: '#fde047', inner: '#fefce8', vest: '#65a30d', ear: 'round', ring: 'rgba(163, 230, 53, 0.9)' },
    };

    // Local player / Remote human / Ally tactical ring
    if (isLocal) {
      ctx.strokeStyle = playerPalette[u.skin]?.ring || 'rgba(251, 191, 36, 0.82)';
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.arc(0, 0, u.radius + 6, 0, Math.PI * 2);
      ctx.stroke();
    } else if (u.isHuman) {
      ctx.strokeStyle = playerPalette[u.skin]?.ring || 'rgba(56, 189, 248, 0.78)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, u.radius + 5, 0, Math.PI * 2);
      ctx.stroke();
    } else if (u.isAlly) {
      ctx.strokeStyle = 'rgba(52, 211, 153, 0.62)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, u.radius + 4, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Tactical Roll Trail (Space Dash)
    if (u.dashTimer > 0) {
      ctx.save();
      ctx.rotate(u.hullAngle || u.angle);
      ctx.fillStyle = 'rgba(56, 189, 248, 0.28)';
      ctx.beginPath();
      ctx.arc(-14, 0, u.radius * 0.9, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(224, 242, 254, 0.72)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, u.radius + 5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Zombie Lunge Telegraph Lane (windup) or Pounce Streaks (lunge)
    if (u.lungeState === 'windup') {
      const pulse = 0.55 + Math.sin(performance.now() * 0.025) * 0.35;
      ctx.save();
      ctx.rotate(u.angle);
      ctx.strokeStyle = `rgba(163, 230, 53, ${pulse})`;
      ctx.lineWidth = 3;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.moveTo(u.radius + 4, 0);
      ctx.lineTo(125, 0);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = `rgba(239, 68, 68, ${pulse})`;
      ctx.beginPath();
      ctx.moveTo(135, 0);
      ctx.lineTo(120, -7);
      ctx.lineTo(120, 7);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = `rgba(239, 68, 68, ${pulse})`;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, 0, u.radius + 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    } else if (u.lungeState === 'lunge') {
      ctx.save();
      ctx.rotate(u.angle);
      ctx.strokeStyle = 'rgba(163, 230, 53, 0.78)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-u.radius - 2, -6);
      ctx.lineTo(-u.radius - 22, -6);
      ctx.moveTo(-u.radius - 2, 6);
      ctx.lineTo(-u.radius - 22, 6);
      ctx.stroke();
      ctx.restore();
    }

    // Drop Shadow
    ctx.fillStyle = 'rgba(15, 23, 42, 0.3)';
    ctx.beginPath();
    ctx.arc(3, 4, u.radius, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.rotate(u.angle);

    if (u.isMutant) {
      // Undead Zombie (pale toxic-green skin, tattered dark lab/tactical suit, grabbing arms)
      const isBrute = u.skin === 'mutant_brute';
      const skinCol = isBrute ? '#3f6212' : '#65a30d';
      const headCol = isBrute ? '#65a30d' : '#a3e635';
      const suitCol = isBrute ? '#1e293b' : '#334155';
      ctx.strokeStyle = '#16202c';
      ctx.lineWidth = 2.4;

      // Outstretched grabbing zombie arms + pale claws
      ctx.fillStyle = skinCol;
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.roundRect(2, side * (u.radius * 0.52) - 3.5, u.radius + 5, 7, 3.5);
        ctx.fill();
        ctx.stroke();
      }

      // Tattered zombie shoulders/torso
      ctx.fillStyle = suitCol;
      ctx.beginPath();
      ctx.ellipse(-2, 0, u.radius * 0.72, u.radius * 0.96, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Zombie Head
      ctx.fillStyle = headCol;
      ctx.beginPath();
      ctx.arc(2, 0, u.radius * 0.62, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Stitched / scarred brow detail + glowing eyes
      ctx.strokeStyle = '#365314';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-3, -4);
      ctx.lineTo(1, 3);
      ctx.stroke();

      ctx.fillStyle = isBrute ? '#ef4444' : '#fef08a';
      ctx.beginPath();
      ctx.arc(6.5, -4, isBrute ? 2.6 : 2.1, 0, Math.PI * 2);
      ctx.arc(6.5, 4, isBrute ? 2.6 : 2.1, 0, Math.PI * 2);
      ctx.fill();
    } else {
      const critters = {
        ...playerPalette,
        ally_green: { fur: '#eab308', inner: '#fde68a', vest: '#10b981', ear: 'floppy' },
        enemy_olive: { fur: '#64748b', inner: '#cbd5e1', vest: '#ef4444', ear: 'pointed' },
        enemy_urban: { fur: '#475569', inner: '#94a3b8', vest: '#dc2626', ear: 'round', mask: true },
        enemy_beret: { fur: '#8c4f27', inner: '#d97706', vest: '#be123c', ear: 'boar' },
        enemy_khaki: { fur: '#b48a4e', inner: '#fde68a', vest: '#d97706', ear: 'pointed' },
        enemy_ghillie: { fur: '#4d7c0f', inner: '#bef264', vest: '#365314', ear: 'tuft' },
        enemy_heavy: { fur: '#5c3a21', inner: '#a16207', vest: '#334155', ear: 'round' },
        specops_tan: { fur: '#d97706', inner: '#fef3c7', vest: '#0284c7', ear: 'pointed' },
      };
      const cr = critters[u.skin] || critters.enemy_olive;
      const ink = '#16202c';

      // Tactical Vest / Torso
      ctx.fillStyle = cr.vest;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.ellipse(-2, 0, u.radius * 0.68, u.radius * 0.98, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Arms + Held Weapon
      this.drawTopDownHeldWeapon(ctx, u.weaponId, cr.fur);

      // Cute Animal Ears
      ctx.fillStyle = cr.fur;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2.2;
      if (cr.ear === 'round' || cr.ear === 'boar') {
        for (const side of [-1, 1]) {
          ctx.beginPath();
          ctx.arc(-4, side * (u.radius * 0.56), 5.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
        if (cr.ear === 'boar') {
          ctx.fillStyle = '#fffbeb';
          ctx.beginPath();
          ctx.moveTo(8, -5);
          ctx.lineTo(13, -8);
          ctx.lineTo(9, -2);
          ctx.moveTo(8, 5);
          ctx.lineTo(13, 8);
          ctx.lineTo(9, 2);
          ctx.fill();
        }
      } else if (cr.ear === 'floppy') {
        for (const side of [-1, 1]) {
          ctx.beginPath();
          ctx.ellipse(-5, side * (u.radius * 0.58), 6.5, 4.2, side * 0.4, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      } else {
        for (const side of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(-2, side * 5);
          ctx.lineTo(-10, side * (u.radius * 0.85));
          ctx.lineTo(4, side * 8);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
      }

      // Animal Head
      ctx.fillStyle = cr.fur;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, 0, u.radius * 0.64, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Raccoon Bandit Mask or Cheek Highlight
      if (cr.mask) {
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(2, -7, 4.5, 14);
      } else {
        ctx.fillStyle = cr.inner;
        ctx.beginPath();
        ctx.ellipse(4, 0, 4.5, 6.2, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Cute Eyes + Nose Dot
      ctx.fillStyle = ink;
      ctx.beginPath();
      ctx.arc(5, -4, 1.7, 0, Math.PI * 2);
      ctx.arc(5, 4, 1.7, 0, Math.PI * 2);
      ctx.arc(u.radius * 0.62, 0, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Status Overlays (EMP Stun)
    if (u.stunTimer > 0) {
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, 0, u.radius + 5, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Overhead Alert Badge ('!', '?' or '☣')
    if (u.alertBadge) {
      const isCombat = u.alertBadge === '!';
      const isInfect = u.alertBadge === '☣';
      const by = -u.radius - 22;
      ctx.fillStyle = isCombat ? '#ef4444' : isInfect ? '#22c55e' : '#fbbf24';
      ctx.strokeStyle = '#16202c';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-9, by - 10, 18, 18, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = isCombat ? '#ffffff' : '#16202c';
      ctx.font = '900 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(u.alertBadge, 0, by + 3);
    }

    // Overhead Health Bar (human players show distinct color themes instead of overhead names)
    if (u.hp < u.maxHp || u.isAlly || (u.isHuman && !isLocal) || u.isBotPlayer) {
      const bw = 34;
      const by = -u.radius - 11;
      ctx.fillStyle = '#16202c';
      ctx.fillRect(-bw / 2 - 1, by - 1, bw + 2, 6.5);
      ctx.fillStyle = u.team === TEAMS.ALPHA ? '#4ade80' : '#ef4444';
      ctx.fillRect(-bw / 2, by, bw * clamp(u.hp / u.maxHp, 0, 1), 4.5);

      if (u.isAlly || u.isBotPlayer) {
        ctx.font = '900 11px sans-serif';
        ctx.textAlign = 'center';
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = '#16202c';
        ctx.strokeText(u.name, 0, by - 4);
        ctx.fillStyle = u.team === TEAMS.ALPHA ? '#bbf7d0' : '#fecaca';
        ctx.fillText(u.name, 0, by - 4);
      }
    }

    ctx.restore();
  }

  drawTopDownHeldWeapon(ctx, weaponId, handColor = '#f59e0b') {
    const def = WEAPONS[weaponId] || WEAPONS.g36;
    const style = def.visualStyle;

    // Hands
    ctx.fillStyle = handColor;
    ctx.strokeStyle = '#16202c';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(10, 5, 3.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(15, -3, 3.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    if (style === 'blade') {
      ctx.fillStyle = '#e2e8f0';
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(9, 2);
      ctx.lineTo(29, -2);
      ctx.lineTo(26, 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      return;
    }

    if (style === 'akimbo') {
      ctx.fillStyle = '#1f2937';
      ctx.fillRect(9, -9, 13, 3.5);
      ctx.fillRect(9, 5.5, 13, 3.5);
      return;
    }

    if (style?.startsWith('grenade')) {
      ctx.fillStyle = def.color || '#4d7c0f';
      ctx.beginPath();
      ctx.arc(13, 4, 4.5, 0, Math.PI * 2);
      ctx.fill();
      return;
    }

    if (style === 'rpg') {
      ctx.fillStyle = '#5c4028';
      ctx.fillRect(-8, 1, 30, 5);
      ctx.fillStyle = '#4d7c0f';
      ctx.beginPath();
      ctx.moveTo(22, 0);
      ctx.lineTo(31, 3.5);
      ctx.lineTo(22, 7);
      ctx.closePath();
      ctx.fill();
      return;
    }

    if (style === 'tesla') {
      ctx.fillStyle = '#334155';
      ctx.fillRect(4, -2, 22, 6);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(10, -3, 12, 8);
      return;
    }

    const len =
      style === 'sniper'
        ? 31
        : style === 'lmg'
          ? 26
          : style === 'mp7' || style === 'pistol_heavy' || style === 'sawed_off'
            ? 18
            : 24;
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(5, -1.5, len, 4);
    if (style === 'lmg') {
      ctx.fillStyle = '#3f6212';
      ctx.fillRect(11, 2.5, 7, 6);
    }
  }

  drawBattleTank(ctx, u) {
    ctx.save();
    ctx.translate(u.x, u.y);

    // Tank Hull (modeled directly after image_3.png olive tanks!)
    ctx.save();
    ctx.rotate(u.hullAngle);

    ctx.fillStyle = 'rgba(0,0,0,0.42)';
    ctx.fillRect(-46, -32, 98, 70);

    // Tracks
    ctx.fillStyle = '#1c2419';
    ctx.fillRect(-48, -36, 96, 10);
    ctx.fillRect(-48, 26, 96, 10);

    // Armored Olive Hull
    ctx.fillStyle = '#4a7c2c';
    ctx.strokeStyle = '#132409';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-46, -30);
    ctx.lineTo(38, -30);
    ctx.lineTo(48, -20);
    ctx.lineTo(48, 20);
    ctx.lineTo(38, 30);
    ctx.lineTo(-46, 30);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Rear Engine Louvers (distinctive lines in image_3.png!)
    ctx.strokeStyle = '#1b330e';
    ctx.lineWidth = 2;
    for (let lx = -38; lx <= -18; lx += 5) {
      ctx.beginPath();
      ctx.moveTo(lx, -22);
      ctx.lineTo(lx, 22);
      ctx.stroke();
    }
    ctx.restore();

    // Rotating Turret & Main Cannon
    ctx.save();
    ctx.rotate(u.angle);
    ctx.fillStyle = '#396320';
    ctx.strokeStyle = '#112107';
    ctx.lineWidth = 2.5;
    ctx.fillRect(10, -4.5, 48, 9);
    ctx.strokeRect(10, -4.5, 48, 9);

    ctx.beginPath();
    ctx.arc(0, 0, 21, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Commander Hatch Gunner
    ctx.fillStyle = '#1f3812';
    ctx.beginPath();
    ctx.arc(-3, -2, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Tank Boss Health + Armor Bar
    const bw = 68;
    const by = -u.radius - 14;
    ctx.fillStyle = 'rgba(0,0,0,0.75)';
    ctx.fillRect(-bw / 2, by, bw, 7);
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(-bw / 2, by, bw * clamp(u.hp / u.maxHp, 0, 1), 7);
    if (u.armor > 0) {
      ctx.fillStyle = '#3b82f6';
      ctx.fillRect(-bw / 2, by - 4, bw * clamp(u.armor / u.maxArmor, 0, 1), 3);
    }

    ctx.restore();
  }

  drawCobraCar(ctx, u) {
    ctx.save();
    ctx.translate(u.x, u.y);

    // Classic Blue & White Striped Shelby Cobra AC 427 Body
    ctx.save();
    ctx.rotate(u.hullAngle);

    // Ground drop shadow
    ctx.fillStyle = 'rgba(15, 23, 42, 0.36)';
    ctx.beginPath();
    ctx.roundRect(-27, -14, 56, 30, 9);
    ctx.fill();

    // 4 Rubber Tires
    ctx.fillStyle = '#0f172a';
    for (const wx of [-17, 11]) {
      ctx.fillRect(wx, -16, 10, 4);
      ctx.fillRect(wx, 12, 10, 4);
    }

    // Chrome Side Exhaust Pipes
    ctx.fillStyle = '#cbd5e1';
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.2;
    ctx.fillRect(-13, -15, 19, 2.5);
    ctx.fillRect(-13, 12.5, 19, 2.5);

    // Glossy Royal Blue Roadster Chassis
    ctx.fillStyle = '#1d4ed8';
    ctx.strokeStyle = '#16202c';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.roundRect(-26, -13, 52, 26, 8);
    ctx.fill();
    ctx.stroke();

    // Twin White Racing Stripes
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(-25, -4.5, 50, 3.2);
    ctx.fillRect(-25, 1.3, 50, 3.2);

    // Hood Air Scoop
    ctx.fillStyle = '#1e3a8a';
    ctx.fillRect(7, -3.5, 9, 7);

    // Curved Cyan Windshield
    ctx.fillStyle = '#38bdf8';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.4;
    ctx.fillRect(1, -10, 4, 20);
    ctx.strokeRect(1, -10, 4, 20);

    // Open Roadster Cockpit + Driver
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.roundRect(-14, -9, 14, 18, 4);
    ctx.fill();
    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = '#16202c';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(-8, -3, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Headlights & Taillights
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(23, -10, 2.5, 4);
    ctx.fillRect(23, 6, 2.5, 4);
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(-26, -10, 2, 4);
    ctx.fillRect(-26, 6, 2, 4);
    ctx.restore();

    // Hood-Mounted Twin Autocannon Turret (aims at target)
    ctx.save();
    ctx.rotate(u.angle);
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = '#16202c';
    ctx.lineWidth = 1.6;
    ctx.fillRect(6, -5.5, 22, 3.5);
    ctx.strokeRect(6, -5.5, 22, 3.5);
    ctx.fillRect(6, 2, 22, 3.5);
    ctx.strokeRect(6, 2, 22, 3.5);
    ctx.fillStyle = '#0ea5e9';
    ctx.beginPath();
    ctx.arc(4, 0, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Overhead Health + Armor Bar + Nameplate
    const bw = 46;
    const by = -u.radius - 11;
    ctx.fillStyle = '#16202c';
    ctx.fillRect(-bw / 2 - 1, by - 1, bw + 2, 6.5);
    ctx.fillStyle = '#4ade80';
    ctx.fillRect(-bw / 2, by, bw * clamp(u.hp / u.maxHp, 0, 1), 4.5);
    if (u.armor > 0) {
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(-bw / 2, by - 3.5, bw * clamp(u.armor / u.maxArmor, 0, 1), 2.5);
    }

    ctx.font = '900 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 2.6;
    ctx.strokeStyle = '#16202c';
    ctx.strokeText('🏎️ 眼鏡蛇跑車', 0, by - 5);
    ctx.fillStyle = '#93c5fd';
    ctx.fillText('🏎️ 眼鏡蛇跑車', 0, by - 5);

    ctx.restore();
  }

  drawProjectiles(ctx, projectiles) {
    for (const p of projectiles) {
      ctx.save();
      if (p.type === 'tesla') {
        ctx.fillStyle = '#38bdf8';
        ctx.shadowColor = '#0ea5e9';
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 5.5, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.weaponId === 'cobra_cannon') {
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);
        ctx.fillStyle = '#38bdf8';
        ctx.shadowColor = '#0284c7';
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.roundRect(-8, -2.8, 16, 5.6, 2.8);
        ctx.fill();
        ctx.fillStyle = '#fef08a';
        ctx.fillRect(-2, -1.5, 8, 3);
      } else if (p.type === 'tank_he') {
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);
        // Subtle pulsing proximity-fuse sensor ring
        ctx.strokeStyle = 'rgba(239, 68, 68, 0.55)';
        ctx.lineWidth = 1.6;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.arc(0, 0, 14, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        // Propellant flare + 120mm HE shell + red VT nose cone
        ctx.fillStyle = '#f97316';
        ctx.beginPath();
        ctx.arc(-10, 0, 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#d97706';
        ctx.strokeStyle = '#16202c';
        ctx.lineWidth = 1.6;
        ctx.fillRect(-7, -3.5, 13, 7);
        ctx.strokeRect(-7, -3.5, 13, 7);
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.moveTo(6, -3.5);
        ctx.lineTo(13, 0);
        ctx.lineTo(6, 3.5);
        ctx.closePath();
        ctx.fill();
      } else if (p.type === 'rocket') {
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);
        ctx.fillStyle = '#f97316';
        ctx.beginPath();
        ctx.arc(-8, 0, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#3f6212';
        ctx.fillRect(-6, -3, 14, 6);
      } else if (p.type === 'flame') {
        ctx.fillStyle = 'rgba(251, 146, 60, 0.72)';
        ctx.beginPath();
        ctx.arc(p.x, p.y, 8, 0, Math.PI * 2);
        ctx.fill();
      } else {
        const energy = clamp(p.energy ?? 1, 0.25, 1);
        ctx.globalAlpha = 0.28 + energy * 0.72;
        ctx.strokeStyle = p.color || '#fde047';
        ctx.lineWidth = (p.type === 'sniper' ? 3.2 : 2.4) * (0.55 + energy * 0.45);
        ctx.beginPath();
        ctx.moveTo(p.prevX, p.prevY);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  drawGrenades(ctx, grenades) {
    for (const g of grenades) {
      const def = WEAPONS[g.weaponId] || WEAPONS.he_frag;
      ctx.save();
      // Ground shadow
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.beginPath();
      ctx.ellipse(g.x, g.y + 4, 6, 4, 0, 0, Math.PI * 2);
      ctx.fill();

      // Airborne grenade body scaled slightly by parabolic heightZ
      const scale = 1 + (g.heightZ || 0) / 95;
      ctx.translate(g.x, g.y - (g.heightZ || 0) * 0.55);
      ctx.scale(scale, scale);
      ctx.fillStyle = def.color || '#4d7c0f';
      ctx.strokeStyle = '#111';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Blinking fuse warning light
      if (Math.floor(g.fuse * 14) % 2 === 0) {
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.arc(0, -2, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  drawCombatEffects(ctx) {
    // Muzzle flashes
    for (const mf of this.muzzleFlashes) {
      ctx.save();
      ctx.translate(mf.x, mf.y);
      ctx.rotate(mf.angle);
      ctx.fillStyle = mf.color;
      ctx.beginPath();
      ctx.moveTo(0, -mf.size * 0.42);
      ctx.lineTo(mf.size * 1.35, 0);
      ctx.lineTo(0, mf.size * 0.42);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Tesla Chain Lightning Arcs
    for (const bolt of this.lightningBolts) {
      ctx.save();
      ctx.strokeStyle = '#7dd3fc';
      ctx.shadowColor = '#0284c7';
      ctx.shadowBlur = 12;
      ctx.lineWidth = 3;
      for (const arc of bolt.arcs) {
        ctx.beginPath();
        ctx.moveTo(arc.x1, arc.y1);
        const steps = 5;
        for (let s = 1; s < steps; s++) {
          const t = s / steps;
          const jx = (Math.random() - 0.5) * 22;
          const jy = (Math.random() - 0.5) * 22;
          ctx.lineTo(
            arc.x1 + (arc.x2 - arc.x1) * t + jx,
            arc.y1 + (arc.y2 - arc.y1) * t + jy
          );
        }
        ctx.lineTo(arc.x2, arc.y2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Melee Slash Arcs
    for (const sl of this.slashArcs) {
      ctx.save();
      ctx.globalAlpha = clamp(sl.life / sl.maxLife, 0, 1);
      ctx.strokeStyle = sl.color;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(sl.x, sl.y, sl.range * 0.78, sl.angle - 0.95, sl.angle + 0.95);
      ctx.stroke();
      ctx.restore();
    }

    // HE-VT Airburst Shockwave Rings
    for (const sw of this.shockwaves) {
      const progress = 1 - clamp(sw.life / sw.maxLife, 0, 1);
      const curR = sw.r + (sw.maxR - sw.r) * progress;
      ctx.save();
      ctx.globalAlpha = (1 - progress) * 0.85;
      ctx.strokeStyle = sw.color;
      ctx.lineWidth = 5 * (1 - progress * 0.65);
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, curR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Sparks / Impacts / Fireball Particles
    for (const p of this.particles) {
      ctx.save();
      ctx.globalAlpha = clamp(p.life / p.maxLife, 0, 1);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  drawFoliage(ctx, tree, time) {
    const sway = Math.sin(time * 1.6 + tree.x * 0.02) * 0.04;
    ctx.save();
    ctx.translate(tree.x, tree.y);
    ctx.rotate(sway);
    const fronds = 9;
    for (let i = 0; i < fronds; i++) {
      ctx.save();
      ctx.rotate((Math.PI * 2 * i) / fronds);
      ctx.fillStyle = i % 2 === 0 ? 'rgba(116, 179, 59, 0.82)' : 'rgba(77, 138, 38, 0.82)';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(tree.r * 0.5, -11, tree.r, 0);
      ctx.quadraticCurveTo(tree.r * 0.5, 11, 0, 0);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  drawScreenEdgeExtractionHint(ctx, ez, cw, ch, time) {
    const sx = ez.x - this.camX;
    const sy = ez.y - this.camY;
    if (sx >= 40 && sx <= cw - 40 && sy >= 40 && sy <= ch - 40) return;

    const cx = cw / 2;
    const cy = ch / 2;
    const ang = Math.atan2(sy - cy, sx - cx);
    const pad = 62;
    const ix = clamp(cx + Math.cos(ang) * (cw / 2 - pad), pad, cw - pad);
    const iy = clamp(cy + Math.sin(ang) * (ch / 2 - pad), pad, ch - pad);

    if (Math.floor(time * 4) % 2 === 0) {
      ctx.save();
      ctx.translate(ix, iy);
      ctx.fillStyle = '#fbbf24';
      ctx.strokeStyle = '#16202c';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(-56, -16, 112, 32, 99);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#16202c';
      ctx.font = '900 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('🚁 撤離直升機 ➔', 0, 4);
      ctx.restore();
    }
  }

  drawMinimap(ctx, snapshot, localPlayerId) {
    const mw = 156;
    const mh = Math.round((this.mapDef.height / this.mapDef.width) * mw);
    const mx = 14;
    const my = 14;
    const sx = mw / this.mapDef.width;
    const sy = mh / this.mapDef.height;

    ctx.save();
    ctx.fillStyle = 'rgba(15, 23, 42, 0.84)';
    ctx.strokeStyle = '#0b1118';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(mx, my, mw, mh, 12);
    ctx.fill();
    ctx.stroke();

    // Rooms
    ctx.fillStyle = 'rgba(148, 163, 184, 0.28)';
    for (const fl of this.mapDef.floors || []) {
      ctx.fillRect(mx + fl.x * sx, my + fl.y * sy, fl.w * sx, fl.h * sy);
    }

    // Extraction
    if (this.mapDef.extractionZone && snapshot.sectorCleared) {
      const ez = this.mapDef.extractionZone;
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(mx + ez.x * sx, my + ez.y * sy, 5.5, 0, Math.PI * 2);
      ctx.stroke();
    }

    const localUnit = snapshot.units.find((u) => u.id === localPlayerId);

    // Units (In Campaign mode, only reveal alerted/nearby enemies or final 3 stragglers!)
    for (const u of snapshot.units) {
      if (!u.alive) continue;
      const isFriendly = u.id === localPlayerId || u.team === TEAMS.ALPHA;
      if (!isFriendly && snapshot.mode === 'campaign') {
        const dLocal = localUnit
          ? Math.hypot(u.x - localUnit.x, u.y - localUnit.y)
          : Infinity;
        const spotted =
          u.alertState !== 'idle' ||
          dLocal <= 500 ||
          snapshot.enemiesLeft <= 3;
        if (!spotted) continue;
      }

      const minimapSkinDots = {
        player_specops: '#38bdf8',
        player_p2: '#c084fc',
        player_p3: '#2dd4bf',
        player_p4: '#f472b6',
        player_p5: '#60a5fa',
        player_p6: '#a3e635',
      };
      ctx.fillStyle =
        u.id === localPlayerId
          ? '#fbbf24'
          : u.isHuman && u.team === TEAMS.ALPHA
            ? (minimapSkinDots[u.skin] || '#38bdf8')
            : u.team === TEAMS.ALPHA
              ? '#4ade80'
              : '#ef4444';
      const r = u.id === localPlayerId ? 3.5 : u.isHuman ? 3.2 : u.isTank ? 4 : 2.5;
      ctx.beginPath();
      ctx.arc(mx + u.x * sx, my + u.y * sy, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  /**
   * Iconic Endless War 3 Yellow Crosshair + Kickback Expansion + Cursor Ammo Counter!
   */
  drawTacticalCrosshair(ctx, u, mx, my) {
    ctx.save();
    ctx.translate(mx, my);

    const spreadRadius = 11 + u.kickback * 1.15;
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 1.8;

    // Outer dynamic reticle circle
    ctx.beginPath();
    ctx.arc(0, 0, spreadRadius, 0, Math.PI * 2);
    ctx.stroke();

    // Crosshair ticks
    const gap = Math.max(4, spreadRadius * 0.45);
    const tick = spreadRadius + 6;
    ctx.beginPath();
    ctx.moveTo(-tick, 0);
    ctx.lineTo(-gap, 0);
    ctx.moveTo(gap, 0);
    ctx.lineTo(tick, 0);
    ctx.moveTo(0, -tick);
    ctx.lineTo(0, -gap);
    ctx.moveTo(0, gap);
    ctx.lineTo(0, tick);
    ctx.stroke();

    // Reload progress ring around cursor!
    if (u.reloading) {
      ctx.strokeStyle = '#fb923c';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(
        0,
        0,
        spreadRadius + 5,
        -Math.PI / 2,
        -Math.PI / 2 + Math.PI * 2 * (u.reloadProgress || 0)
      );
      ctx.stroke();
    }

    // Mini bullet stack + live ammo readout right next to cursor (just like image.png & image_3.png!)
    const bx = spreadRadius + 10;
    const by = 10;
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(bx, by + i * 4, 8, 2.5);
      ctx.fillStyle = '#111';
      ctx.fillRect(bx + 8, by + i * 4, 3, 2.5);
    }

    ctx.font = 'bold 12px monospace';
    ctx.textAlign = 'left';
    const label =
      u.reloading
        ? 'RELOAD...'
        : u.weaponId === 'combat_blade'
          ? 'BLADE'
          : `${u.mag}/${u.reserve}`;
    ctx.fillStyle = 'rgba(0,0,0,0.75)';
    ctx.fillText(label, bx + 15, by + 10);
    ctx.fillStyle = u.mag === 0 ? '#ef4444' : '#facc15';
    ctx.fillText(label, bx + 14, by + 9);

    ctx.restore();
  }
}

/**
 * Draws crisp side-profile military weapon illustrations on the Equipment Bay screens (like image_4.png!)
 */
export function drawWeaponSideProfile(canvas, weaponId) {
  if (!canvas) return;
  const rect = canvas.getBoundingClientRect();
  const cssW = rect.width > 20 ? Math.round(rect.width) : 380;
  const cssH = rect.height > 20 ? Math.round(rect.height) : 76;
  const dpr = clamp(window.devicePixelRatio || 1, 1, 3);
  const targetW = Math.round(cssW * dpr);
  const targetH = Math.round(cssH * dpr);
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }

  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cssW, cssH);

  // Crisp HiDPI blueprint card background
  ctx.fillStyle = '#eef6f9';
  ctx.fillRect(0, 0, cssW, cssH);
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.34)';
  ctx.lineWidth = 1;
  for (let gx = 0; gx < cssW; gx += 22) {
    const px = Math.floor(gx) + 0.5;
    ctx.beginPath();
    ctx.moveTo(px, 0);
    ctx.lineTo(px, cssH);
    ctx.stroke();
  }
  for (let gy = 0; gy < cssH; gy += 19) {
    const py = Math.floor(gy) + 0.5;
    ctx.beginPath();
    ctx.moveTo(0, py);
    ctx.lineTo(cssW, py);
    ctx.stroke();
  }

  const def = WEAPONS[weaponId] || WEAPONS.g36;
  const st = def.visualStyle;
  const ink = '#16202c';

  ctx.save();
  ctx.translate(cssW / 2, cssH / 2 - 8);
  ctx.scale(0.95, 0.95);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.6;

  if (st === 'f2000') {
    ctx.fillStyle = '#475569';
    ctx.beginPath();
    ctx.moveTo(-62, -6);
    ctx.lineTo(-15, -10);
    ctx.lineTo(15, -20);
    ctx.lineTo(35, -10);
    ctx.lineTo(48, -6);
    ctx.lineTo(48, 8);
    ctx.lineTo(12, 12);
    ctx.lineTo(-10, 20);
    ctx.lineTo(-22, 8);
    ctx.lineTo(-62, 12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(-15, -22, 36, 9);
    ctx.strokeRect(-15, -22, 36, 9);
    ctx.fillRect(36, -5, 32, 6);
    ctx.strokeRect(36, -5, 32, 6);
    ctx.fillRect(-35, 8, 12, 16);
    ctx.strokeRect(-35, 8, 12, 16);
  } else if (st === 'g36') {
    ctx.fillStyle = '#334155';
    ctx.fillRect(-64, -5, 28, 12);
    ctx.strokeRect(-64, -5, 28, 12);
    ctx.fillRect(-36, -9, 68, 14);
    ctx.strokeRect(-36, -9, 68, 14);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(-26, -18, 48, 6);
    ctx.strokeRect(-26, -18, 48, 6);
    ctx.fillRect(32, -4, 34, 4);
    ctx.strokeRect(32, -4, 34, 4);
    ctx.fillStyle = '#475569';
    ctx.fillRect(-6, 5, 12, 20);
    ctx.strokeRect(-6, 5, 12, 20);
    ctx.fillRect(-28, 5, 9, 16);
    ctx.strokeRect(-28, 5, 9, 16);
  } else if (st === 'mp7') {
    ctx.fillStyle = '#475569';
    ctx.fillRect(-46, -8, 72, 13);
    ctx.strokeRect(-46, -8, 72, 13);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(-10, 5, 11, 24);
    ctx.strokeRect(-10, 5, 11, 24);
    ctx.fillRect(14, 5, 8, 16);
    ctx.strokeRect(14, 5, 8, 16);
    ctx.fillRect(26, -4, 18, 5);
    ctx.strokeRect(26, -4, 18, 5);
    ctx.fillRect(-56, -4, 14, 4);
    ctx.strokeRect(-56, -4, 14, 4);
  } else if (st === 'shotgun' || st === 'sawed_off') {
    const short = st === 'sawed_off';
    ctx.fillStyle = short ? '#92400e' : '#334155';
    ctx.fillRect(-60, -2, 28, 12);
    ctx.strokeRect(-60, -2, 28, 12);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(-34, -8, short ? 68 : 96, 7);
    ctx.strokeRect(-34, -8, short ? 68 : 96, 7);
    ctx.fillStyle = '#64748b';
    ctx.fillRect(-10, -1, short ? 38 : 62, 6);
    ctx.strokeRect(-10, -1, short ? 38 : 62, 6);
  } else if (st === 'lmg') {
    ctx.fillStyle = '#334155';
    ctx.fillRect(-66, -6, 30, 14);
    ctx.strokeRect(-66, -6, 30, 14);
    ctx.fillRect(-36, -10, 74, 16);
    ctx.strokeRect(-36, -10, 74, 16);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(38, -5, 30, 5);
    ctx.strokeRect(38, -5, 30, 5);
    ctx.fillStyle = '#4d7c0f';
    ctx.fillRect(-12, 6, 26, 20);
    ctx.strokeRect(-12, 6, 26, 20);
    ctx.fillStyle = '#facc15';
    ctx.fillRect(-4, 0, 10, 6);
    ctx.strokeRect(-4, 0, 10, 6);
  } else if (st === 'sniper') {
    ctx.fillStyle = '#92400e';
    ctx.fillRect(-72, -4, 34, 13);
    ctx.strokeRect(-72, -4, 34, 13);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(-38, -8, 58, 11);
    ctx.strokeRect(-38, -8, 58, 11);
    ctx.fillRect(20, -5, 54, 4);
    ctx.strokeRect(20, -5, 54, 4);
    ctx.fillStyle = '#334155';
    ctx.fillRect(-26, -17, 34, 6);
    ctx.strokeRect(-26, -17, 34, 6);
    ctx.fillRect(-8, 3, 12, 15);
    ctx.strokeRect(-8, 3, 12, 15);
  } else if (st === 'tesla') {
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(-58, -10, 92, 20);
    ctx.strokeRect(-58, -10, 92, 20);
    ctx.fillStyle = '#38bdf8';
    for (let cx = -24; cx <= 24; cx += 14) {
      ctx.fillRect(cx, -13, 8, 26);
      ctx.strokeRect(cx, -13, 8, 26);
    }
    ctx.fillStyle = '#bae6fd';
    ctx.beginPath();
    ctx.arc(42, 0, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (st === 'pistol_heavy' || st === 'akimbo') {
    const drawPistol = (ox, oy) => {
      ctx.fillStyle = st === 'pistol_heavy' ? '#cbd5e1' : '#334155';
      ctx.fillRect(ox - 24, oy - 10, 52, 12);
      ctx.strokeRect(ox - 24, oy - 10, 52, 12);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(ox - 20, oy + 2, 13, 20);
      ctx.strokeRect(ox - 20, oy + 2, 13, 20);
    };
    if (st === 'akimbo') {
      drawPistol(-18, -6);
      drawPistol(14, 6);
    } else {
      drawPistol(0, 0);
    }
  } else if (st?.startsWith('grenade')) {
    const col = def.color || '#4d7c0f';
    const offsets = [
      [-26, 4],
      [-8, -4],
      [10, 4],
      [26, -2],
    ];
    for (const [gx, gy] of offsets) {
      ctx.fillStyle = col;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.ellipse(gx, gy + 4, 11, 14, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#64748b';
      ctx.fillRect(gx - 4, gy - 14, 8, 5);
      ctx.strokeRect(gx - 4, gy - 14, 8, 5);
      ctx.strokeStyle = '#eab308';
      ctx.beginPath();
      ctx.arc(gx + 5, gy - 12, 4, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (st === 'rpg') {
    ctx.fillStyle = '#92400e';
    ctx.fillRect(-62, -4, 84, 8);
    ctx.strokeRect(-62, -4, 84, 8);
    ctx.fillStyle = '#4d7c0f';
    ctx.beginPath();
    ctx.moveTo(22, -12);
    ctx.lineTo(58, 0);
    ctx.lineTo(22, 12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(-18, 4, 9, 16);
    ctx.strokeRect(-18, 4, 9, 16);
  } else if (st === 'm79') {
    ctx.fillStyle = '#92400e';
    ctx.fillRect(-52, -2, 34, 13);
    ctx.strokeRect(-52, -2, 34, 13);
    ctx.fillStyle = '#334155';
    ctx.fillRect(-18, -9, 64, 13);
    ctx.strokeRect(-18, -9, 64, 13);
  } else if (st === 'flamer') {
    ctx.fillStyle = '#4d7c0f';
    ctx.fillRect(-54, -12, 32, 24);
    ctx.strokeRect(-54, -12, 32, 24);
    ctx.fillStyle = '#334155';
    ctx.fillRect(-22, -5, 68, 9);
    ctx.strokeRect(-22, -5, 68, 9);
    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.arc(52, -1, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (st === 'blade') {
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.moveTo(-48, 8);
    ctx.lineTo(48, -10);
    ctx.lineTo(58, -4);
    ctx.lineTo(-42, 14);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(-62, 6, 22, 8);
    ctx.strokeRect(-62, 6, 22, 8);
  }

  ctx.restore();
}
