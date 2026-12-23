(function (global) {
  'use strict';

  function distToSegment(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq < 1e-6) return Math.hypot(px - x1, py - y1);
    const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }

  function drawArrow(ctx, x1, y1, x2, y2, color, lineWidth, headSize, alpha) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    if (len < 6) return;

    const angle = Math.atan2(dy, dx);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = lineWidth;
    ctx.lineCap = 'round';

    const trim = headSize * 0.72;
    const ex = x2 - Math.cos(angle) * trim;
    const ey = y2 - Math.sin(angle) * trim;

    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(ex, ey);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(
      x2 - headSize * Math.cos(angle - Math.PI / 6.5),
      y2 - headSize * Math.sin(angle - Math.PI / 6.5)
    );
    ctx.lineTo(
      x2 - headSize * Math.cos(angle + Math.PI / 6.5),
      y2 - headSize * Math.sin(angle + Math.PI / 6.5)
    );
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawPillLabel(ctx, text, x, y, bgColor, textColor, borderColor, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = '600 11.5px -apple-system, BlinkMacSystemFont, "SF Pro Text", sans-serif';
    const metrics = ctx.measureText(text);
    const padX = 8;
    const w = metrics.width + padX * 2;
    const h = 22;
    const rx = x - w / 2;
    const ry = y - h / 2;

    ctx.beginPath();
    ctx.roundRect(rx, ry, w, h, 6);
    ctx.fillStyle = bgColor;
    ctx.fill();
    if (borderColor) {
      ctx.strokeStyle = borderColor;
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    ctx.fillStyle = textColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x, y + 0.5);
    ctx.restore();

    return { x: rx, y: ry, w, h };
  }

  function scaleForcePx(forceN) {
    if (forceN <= 0.5) return 0;
    // Smooth perceptual scaling so tiny 12 N drag and 240 N pulls are both readable
    return Math.min(118, Math.max(30, 18 + Math.sqrt(forceN) * 5.2));
  }

  class RampCanvasSimulator {
    constructor(canvas, callbacks) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.callbacks = callbacks || {};

      this.width = 900;
      this.height = 410;
      this.dpr = 1;

      this.hitTargets = [];
      this.hoveredId = null;
      this.dragState = null;
      this.layout = null;

      this.latestPhys = null;
      this.latestDyn = null;
      this.latestOpts = { units: 'metric', showNormal: false };

      this._bindEvents();
      this.resize();
    }

    resize() {
      const rect = this.canvas.parentElement.getBoundingClientRect();
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.width = Math.max(320, rect.width);
      this.height = Math.max(280, rect.height);
      this.canvas.width = Math.round(this.width * this.dpr);
      this.canvas.height = Math.round(this.height * this.dpr);
      this.canvas.style.width = `${this.width}px`;
      this.canvas.style.height = `${this.height}px`;
    }

    _getPointerPos(e) {
      const rect = this.canvas.getBoundingClientRect();
      return {
        x: e.clientX - rect.left,
        y: e.clientY - rect.top
      };
    }

    _hitTest(px, py) {
      // Iterate in reverse registration order (highest priority / top-most last drawn)
      for (let i = this.hitTargets.length - 1; i >= 0; i--) {
        const t = this.hitTargets[i];
        if (t.type === 'circle') {
          if (Math.hypot(px - t.x, py - t.y) <= t.r) return t;
        } else if (t.type === 'rect') {
          if (px >= t.x && px <= t.x + t.w && py >= t.y && py <= t.y + t.h) return t;
        } else if (t.type === 'segment') {
          if (distToSegment(px, py, t.x1, t.y1, t.x2, t.y2) <= t.tol) return t;
        }
      }
      return null;
    }

    _bindEvents() {
      this.canvas.addEventListener('pointerdown', (e) => {
        if (!this.layout || !this.latestPhys) return;
        const pt = this._getPointerPos(e);
        const hit = this._hitTest(pt.x, pt.y);
        if (!hit) return;

        if (hit.draggable) {
          this.canvas.setPointerCapture(e.pointerId);
          this.dragState = {
            id: hit.id,
            startX: pt.x,
            startY: pt.y,
            initRise: this.latestPhys.rise,
            initRun: this.latestPhys.run,
            initPos: this.latestDyn.posMeters
          };
          this.canvas.style.cursor = 'grabbing';
          if (this.callbacks.onHoverChange) this.callbacks.onHoverChange(null);
        } else if (hit.hotspot && this.callbacks.onHoverChange) {
          // Support tap-to-inspect on touch devices
          this.hoveredId = hit.id;
          this.callbacks.onHoverChange({
            id: hit.hotspot,
            x: hit.anchorX ?? pt.x,
            y: hit.anchorY ?? pt.y
          });
        }
      });

      this.canvas.addEventListener('pointermove', (e) => {
        if (!this.layout || !this.latestPhys) return;
        const pt = this._getPointerPos(e);

        if (this.dragState) {
          const { pxPerM, thetaRad } = this.layout;
          const dxPx = pt.x - this.dragState.startX;
          const dyPx = pt.y - this.dragState.startY;

          if (this.dragState.id === 'handle-height') {
            const newRise = this.dragState.initRise - dyPx / pxPerM;
            if (this.callbacks.onDragRise) this.callbacks.onDragRise(newRise);
          } else if (this.dragState.id === 'handle-length') {
            const newRun = this.dragState.initRun - dxPx / pxPerM;
            if (this.callbacks.onDragRun) this.callbacks.onDragRun(newRun);
          } else if (this.dragState.id === 'wheelchair') {
            // Project drag along ramp direction
            const cosT = Math.cos(thetaRad);
            const sinT = Math.sin(thetaRad);
            const alongPx = dxPx * cosT - dyPx * sinT;
            const newPos = this.dragState.initPos + alongPx / pxPerM;
            if (this.callbacks.onDragChair) this.callbacks.onDragChair(newPos);
          }
          return;
        }

        const hit = this._hitTest(pt.x, pt.y);
        if (hit) {
          this.canvas.style.cursor = hit.cursor || 'help';
          if (this.hoveredId !== hit.id) {
            this.hoveredId = hit.id;
          }
          if (this.callbacks.onHoverChange && hit.hotspot) {
            this.callbacks.onHoverChange({
              id: hit.hotspot,
              x: hit.anchorX ?? pt.x,
              y: hit.anchorY ?? pt.y
            });
          }
        } else {
          this.canvas.style.cursor = 'default';
          if (this.hoveredId !== null) {
            this.hoveredId = null;
            if (this.callbacks.onHoverChange) this.callbacks.onHoverChange(null);
          }
        }
      });

      const endDrag = (e) => {
        if (this.dragState) {
          try {
            this.canvas.releasePointerCapture(e.pointerId);
          } catch (_) {
            // ignore if not captured
          }
          this.dragState = null;
          this.canvas.style.cursor = 'default';
        }
      };

      this.canvas.addEventListener('pointerup', endDrag);
      this.canvas.addEventListener('pointercancel', endDrag);
      this.canvas.addEventListener('pointerleave', () => {
        if (!this.dragState) {
          this.hoveredId = null;
          if (this.callbacks.onHoverChange) this.callbacks.onHoverChange(null);
        }
      });
    }

    draw(phys, dyn, opts) {
      this.latestPhys = phys;
      this.latestDyn = dyn;
      this.latestOpts = opts;
      this.hitTargets = [];

      const ctx = this.ctx;
      const W = this.width;
      const H = this.height;

      ctx.save();
      ctx.scale(this.dpr, this.dpr);
      ctx.clearRect(0, 0, W, H);

      // Compute isotropic scale so ramp + landing + rider always fit cleanly
      const padLeft = Math.min(82, W * 0.09);
      const padRight = Math.max(122, Math.min(148, W * 0.16));
      const availW = Math.max(240, W - padLeft - padRight);
      const availH = Math.max(180, H - 125);

      const scaleByWidth = availW / Math.max(phys.run, 3.2);
      const scaleByHeight = availH / Math.max(phys.rise + 1.35, 2.0);
      const pxPerM = Math.max(48, Math.min(110, Math.min(scaleByWidth, scaleByHeight)));

      const groundY = H - 64;
      const topX = W - padRight;
      const baseX = topX - phys.run * pxPerM;
      const topY = groundY - phys.rise * pxPerM;

      this.layout = {
        pxPerM,
        groundY,
        baseX,
        topX,
        topY,
        thetaRad: phys.thetaRad
      };

      // Helper: convert ramp-local coordinates (s along slope from toe, n perp upward) to screen XY
      const cosT = Math.cos(phys.thetaRad);
      const sinT = Math.sin(phys.thetaRad);
      const toScreen = (s, n) => ({
        x: baseX + s * pxPerM * cosT - n * pxPerM * sinT,
        y: groundY - s * pxPerM * sinT - n * pxPerM * cosT
      });

      // 1. Subtle architectural grid
      this._drawGrid(ctx, W, H, groundY, pxPerM);

      // 2. Ground plane
      ctx.strokeStyle = '#CFC8B8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(16, groundY);
      ctx.lineTo(W - 16, groundY);
      ctx.stroke();

      // 3. Elevated landing & reference stairs showing what vertical height the ramp climbs
      this._drawLandingAndStairs(ctx, topX, topY, groundY, W, phys.rise, pxPerM);

      // 4. Ramp wedge & surface material
      this._drawRampBody(ctx, baseX, topX, groundY, topY, phys);

      // 5. Angle arc + Rise & Run dimension lines + drag handles
      this._drawDimensionsAndHandles(ctx, baseX, topX, groundY, topY, phys, opts);

      // 6. Pulley / Stanchion mechanism (when Pulley mode is active)
      if (phys.mode === 'pulley') {
        this._drawPulleySystem(ctx, toScreen, topX, topY, phys, dyn, pxPerM);
      }

      // 7. Wheelchair & rider
      const chairInfo = this._drawWheelchair(ctx, toScreen, phys, dyn, pxPerM);

      // 8. Clean, readable Force Arrows
      this._drawForceVectors(ctx, toScreen, chairInfo, phys, opts);

      ctx.restore();
    }

    _drawGrid(ctx, W, H, groundY, pxPerM) {
      const step = pxPerM * 0.5; // 0.5 m grid lines
      ctx.save();
      ctx.strokeStyle = 'rgba(140, 136, 127, 0.09)';
      ctx.lineWidth = 1;

      for (let x = 24; x < W - 16; x += step) {
        ctx.beginPath();
        ctx.moveTo(x, 12);
        ctx.lineTo(x, groundY);
        ctx.stroke();
      }
      for (let y = groundY - step; y > 12; y -= step) {
        ctx.beginPath();
        ctx.moveTo(16, y);
        ctx.lineTo(W - 16, y);
        ctx.stroke();
      }
      ctx.restore();
    }

    _drawLandingAndStairs(ctx, topX, topY, groundY, W, rise, pxPerM) {
      const slabW = W - topX - 18;
      ctx.save();

      // Solid porch landing block
      ctx.fillStyle = '#EAE6DC';
      ctx.strokeStyle = '#CCC5B5';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.rect(topX, topY, Math.max(40, slabW), groundY - topY);
      ctx.fill();
      ctx.stroke();

      // Architectural doorway frame above landing (visual context!)
      const doorW = Math.min(48, Math.max(30, slabW * 0.48));
      const doorH = Math.min(115, Math.max(70, 1.55 * pxPerM));
      const doorX = topX + Math.min(34, slabW * 0.25);
      ctx.strokeStyle = 'rgba(140, 136, 127, 0.45)';
      ctx.lineWidth = 1.4;
      ctx.strokeRect(doorX, topY - doorH, doorW, doorH);
      ctx.beginPath();
      ctx.arc(doorX + doorW - 8, topY - doorH * 0.46, 2, 0, Math.PI * 2);
      ctx.fillStyle = '#8C887F';
      ctx.fill();

      // Faint ghost stairs inside the landing edge to illustrate why a ramp replaces steps
      const stepCount = Math.max(2, Math.min(6, Math.round(rise / 0.17)));
      const stepH = (groundY - topY) / stepCount;
      const stepRun = Math.min(16, slabW * 0.18);
      ctx.strokeStyle = 'rgba(140, 136, 127, 0.32)';
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      for (let i = 0; i < stepCount; i++) {
        const sy = topY + i * stepH;
        const sx = topX + 10 + i * (stepRun * 0.45);
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + stepRun, sy);
        ctx.lineTo(sx + stepRun, sy + stepH);
      }
      ctx.stroke();
      ctx.restore();
    }

    _drawRampBody(ctx, baseX, topX, groundY, topY, phys) {
      const isHovered = this.hoveredId === 'ramp-surface';
      ctx.save();

      // Wedge fill
      ctx.beginPath();
      ctx.moveTo(baseX, groundY);
      ctx.lineTo(topX, groundY);
      ctx.lineTo(topX, topY);
      ctx.closePath();
      ctx.fillStyle = '#F2EFE8';
      ctx.fill();
      ctx.strokeStyle = '#D0C9B9';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Surface top deck stroke (tailored per material)
      const surfaceStyles = {
        concrete: { color: '#78746C', width: 5 },
        aluminum: { color: '#52606D', width: 5 },
        carpet: { color: '#B45309', width: 6 },
        wet_wood: { color: '#8C5E3C', width: 6 }
      };
      const st = surfaceStyles[phys.surfaceKey] || surfaceStyles.concrete;

      if (isHovered) {
        ctx.beginPath();
        ctx.moveTo(baseX, groundY);
        ctx.lineTo(topX, topY);
        ctx.strokeStyle = 'rgba(13, 110, 110, 0.25)';
        ctx.lineWidth = 14;
        ctx.lineCap = 'round';
        ctx.stroke();
      }

      ctx.beginPath();
      ctx.moveTo(baseX, groundY);
      ctx.lineTo(topX, topY);
      ctx.strokeStyle = st.color;
      ctx.lineWidth = st.width;
      ctx.lineCap = 'round';
      ctx.stroke();

      // Material texture cues along top deck
      const dx = topX - baseX;
      const dy = topY - groundY;
      const lenPx = Math.hypot(dx, dy);
      const ux = dx / lenPx;
      const uy = dy / lenPx;

      if (phys.surfaceKey === 'aluminum') {
        ctx.strokeStyle = '#CBD5E1';
        ctx.lineWidth = 1.5;
        for (let d = 14; d < lenPx - 14; d += 18) {
          const cx = baseX + ux * d;
          const cy = groundY + uy * d;
          ctx.beginPath();
          ctx.moveTo(cx - uy * 2, cy + ux * 2);
          ctx.lineTo(cx + uy * 2, cy - ux * 2);
          ctx.stroke();
        }
      } else if (phys.surfaceKey === 'wet_wood') {
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.75)';
        ctx.lineWidth = 2;
        ctx.setLineDash([7, 14]);
        ctx.beginPath();
        ctx.moveTo(baseX, groundY - 2);
        ctx.lineTo(topX, topY - 2);
        ctx.stroke();
      }

      ctx.restore();

      const midX = (baseX + topX) * 0.5;
      const midY = (groundY + topY) * 0.5;
      this.hitTargets.push({
        id: 'ramp-surface',
        hotspot: 'ramp-surface',
        type: 'segment',
        x1: baseX + 22,
        y1: groundY - (22 * (groundY - topY)) / Math.max(1, topX - baseX),
        x2: topX - 22,
        y2: topY + (22 * (groundY - topY)) / Math.max(1, topX - baseX),
        tol: 13,
        anchorX: midX,
        anchorY: midY,
        cursor: 'help'
      });
    }

    _drawDimensionsAndHandles(ctx, baseX, topX, groundY, topY, phys, opts) {
      const units = opts.units || 'metric';
      const fmtLen = global.RampTheory ? global.RampTheory.fmtLen : (v) => `${v.toFixed(2)} m`;

      // Angle Arc at bottom-left corner
      const arcR = Math.min(54, Math.max(28, (topX - baseX) * 0.16));
      ctx.save();
      ctx.beginPath();
      ctx.arc(baseX, groundY, arcR, -phys.thetaRad, 0);
      ctx.strokeStyle = this.hoveredId === 'angle-arc' ? '#0D6E6E' : '#8A857B';
      ctx.lineWidth = this.hoveredId === 'angle-arc' ? 2.5 : 1.6;
      ctx.stroke();

      const labelAngle = -phys.thetaRad * 0.5;
      const lx = baseX + (arcR + 22) * Math.cos(labelAngle);
      const ly = groundY + (arcR + 22) * Math.sin(labelAngle) - 3;
      const angleBox = drawPillLabel(
        ctx,
        `${phys.thetaDeg.toFixed(1)}°`,
        lx,
        ly,
        this.hoveredId === 'angle-arc' ? '#E6F2F1' : '#FFFFFF',
        this.hoveredId === 'angle-arc' ? '#095454' : '#171614',
        this.hoveredId === 'angle-arc' ? '#0D6E6E' : '#DDD7CA',
        1
      );
      ctx.restore();

      this.hitTargets.push({
        id: 'angle-arc',
        hotspot: 'angle-arc',
        type: 'rect',
        x: angleBox.x - 10,
        y: angleBox.y - 6,
        w: angleBox.w + 20,
        h: angleBox.h + 12,
        anchorX: lx,
        anchorY: ly,
        cursor: 'help'
      });

      // Horizontal Run Dimension Line (under ground)
      const dimY = groundY + 34;
      ctx.save();
      ctx.strokeStyle = this.hoveredId === 'run-dim' ? '#0D6E6E' : '#B5AFA2';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(baseX, groundY + 8);
      ctx.lineTo(baseX, dimY + 5);
      ctx.moveTo(topX, groundY + 8);
      ctx.lineTo(topX, dimY + 5);
      ctx.moveTo(baseX, dimY);
      ctx.lineTo(topX, dimY);
      ctx.stroke();
      ctx.restore();

      const runMidX = (baseX + topX) * 0.5;
      const runBox = drawPillLabel(
        ctx,
        `Run ${fmtLen(phys.run, units)}  (1:${phys.slopeRatio.toFixed(1)})`,
        runMidX,
        dimY,
        this.hoveredId === 'run-dim' ? '#E6F2F1' : '#F6F4EF',
        this.hoveredId === 'run-dim' ? '#095454' : '#5E5A52',
        this.hoveredId === 'run-dim' ? '#0D6E6E' : '#DFD9CC',
        1
      );

      this.hitTargets.push({
        id: 'run-dim',
        hotspot: 'run-dim',
        type: 'rect',
        x: runBox.x,
        y: runBox.y,
        w: runBox.w,
        h: runBox.h,
        anchorX: runMidX,
        anchorY: dimY,
        cursor: 'help'
      });

      // Vertical Rise Dimension Line (to right of landing edge)
      const riseDimX = topX + 16;
      const riseMidY = (topY + groundY) * 0.5;
      ctx.save();
      ctx.strokeStyle = this.hoveredId === 'rise-dim' ? '#0D6E6E' : '#9C9688';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(topX + 4, topY);
      ctx.lineTo(riseDimX + 5, topY);
      ctx.moveTo(topX + 4, groundY);
      ctx.lineTo(riseDimX + 5, groundY);
      ctx.moveTo(riseDimX, topY);
      ctx.lineTo(riseDimX, groundY);
      ctx.stroke();
      ctx.restore();

      const riseLabelX = riseDimX + 44;
      const riseBox = drawPillLabel(
        ctx,
        `Rise ${fmtLen(phys.rise, units)}`,
        riseLabelX,
        riseMidY,
        this.hoveredId === 'rise-dim' ? '#E6F2F1' : '#FFFFFF',
        this.hoveredId === 'rise-dim' ? '#095454' : '#5E5A52',
        this.hoveredId === 'rise-dim' ? '#0D6E6E' : '#DFD9CC',
        1
      );

      this.hitTargets.push({
        id: 'rise-dim',
        hotspot: 'rise-dim',
        type: 'rect',
        x: riseBox.x,
        y: riseBox.y,
        w: riseBox.w,
        h: riseBox.h,
        anchorX: riseLabelX,
        anchorY: riseMidY,
        cursor: 'help'
      });

      // Tactile Drag Handle 1: Bottom Toe (Drag Left/Right for Length)
      this._drawHandle(ctx, baseX, groundY, this.hoveredId === 'handle-length', '↔');
      this.hitTargets.push({
        id: 'handle-length',
        hotspot: 'handle-length',
        type: 'circle',
        x: baseX,
        y: groundY,
        r: 18,
        draggable: true,
        anchorX: baseX,
        anchorY: groundY,
        cursor: 'ew-resize'
      });

      // Tactile Drag Handle 2: Top Ramp Corner (Drag Up/Down for Step Height)
      this._drawHandle(ctx, topX, topY, this.hoveredId === 'handle-height', '↕');
      this.hitTargets.push({
        id: 'handle-height',
        hotspot: 'handle-height',
        type: 'circle',
        x: topX,
        y: topY,
        r: 18,
        draggable: true,
        anchorX: topX,
        anchorY: topY,
        cursor: 'ns-resize'
      });
    }

    _drawHandle(ctx, x, y, active, glyph) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, active ? 11 : 9, 0, Math.PI * 2);
      ctx.fillStyle = active ? '#0D6E6E' : '#FFFFFF';
      ctx.fill();
      ctx.strokeStyle = '#0D6E6E';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = active ? '#FFFFFF' : '#0D6E6E';
      ctx.font = '700 10px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(glyph, x, y + 0.5);
      ctx.restore();
    }

    _drawPulleySystem(ctx, toScreen, topX, topY, phys, dyn, pxPerM) {
      // Anchor stanchion at top of ramp
      const postX = topX - 4;
      const postTopY = topY - 46;
      const chairAttach = toScreen(dyn.posMeters + 0.14, 0.34);
      const isHovered = this.hoveredId === 'pulley-hub';

      ctx.save();
      // Stanchion post
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(postX, topY);
      ctx.lineTo(postX, postTopY);
      ctx.stroke();

      // Pulley cables (1, 2, or 3 strands)
      ctx.strokeStyle = isHovered ? '#312E81' : '#4338CA';
      ctx.lineWidth = isHovered ? 2.6 : 1.9;
      const strands = phys.pulleyMA;
      for (let i = 0; i < strands; i++) {
        const offset = (i - (strands - 1) / 2) * 5;
        ctx.beginPath();
        ctx.moveTo(chairAttach.x, chairAttach.y + offset);
        ctx.lineTo(postX, postTopY + 10 + offset);
        ctx.stroke();
      }

      // Sheave wheel
      ctx.beginPath();
      ctx.arc(postX, postTopY + 10, 10, 0, Math.PI * 2);
      ctx.fillStyle = '#EEF0FD';
      ctx.fill();
      ctx.strokeStyle = '#4338CA';
      ctx.lineWidth = 2.2;
      ctx.stroke();

      // Rotating spoke on pulley
      const pulleyAngle = (dyn.posMeters * phys.pulleyMA) / 0.15;
      ctx.beginPath();
      ctx.moveTo(postX - Math.cos(pulleyAngle) * 7, postTopY + 10 - Math.sin(pulleyAngle) * 7);
      ctx.lineTo(postX + Math.cos(pulleyAngle) * 7, postTopY + 10 + Math.sin(pulleyAngle) * 7);
      ctx.stroke();

      ctx.restore();

      this.hitTargets.push({
        id: 'pulley-hub',
        hotspot: 'pulley-hub',
        type: 'circle',
        x: postX,
        y: postTopY + 10,
        r: 22,
        anchorX: postX,
        anchorY: postTopY + 10,
        cursor: 'help'
      });
    }

    _drawWheelchair(ctx, toScreen, phys, dyn, pxPerM) {
      const s = dyn.posMeters;
      const cosT = Math.cos(phys.thetaRad);
      const sinT = Math.sin(phys.thetaRad);

      // Subtle tilt hint if tipping hazard is triggered
      const tipExtraRad = phys.isTippingRisk ? -0.07 : 0;

      const rearAxle = toScreen(s, 0.30);
      const comScreen = toScreen(s + 0.17, 0.56);

      ctx.save();
      // Draw chair in local coordinates rooted at rear wheel contact (s, 0) rotated by -(theta + tipExtra)
      const contactPt = toScreen(s, 0);
      ctx.translate(contactPt.x, contactPt.y);
      ctx.rotate(-(phys.thetaRad + tipExtraRad));

      const m = pxPerM;
      const rRear = 0.30 * m;
      const rFront = 0.085 * m;
      const wb = 0.44 * m;

      // Soft contact shadow
      ctx.fillStyle = 'rgba(23, 22, 20, 0.09)';
      ctx.beginPath();
      ctx.ellipse(wb * 0.45, 1, wb * 0.72, 3.5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Footrest & frame
      ctx.strokeStyle = '#1E1D1B';
      ctx.lineWidth = Math.max(2.2, 0.032 * m);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      ctx.beginPath();
      // Rear vertical backrest & handle
      ctx.moveTo(-0.08 * m, -0.92 * m);
      ctx.lineTo(-0.02 * m, -0.88 * m);
      ctx.lineTo(-0.02 * m, -0.42 * m);
      // Seat rail
      ctx.lineTo(0.36 * m, -0.40 * m);
      // Leg tube down to footrest
      ctx.lineTo(0.50 * m, -0.14 * m);
      ctx.lineTo(0.59 * m, -0.13 * m);
      ctx.stroke();

      // Lower cross-brace to front fork and rear axle
      ctx.beginPath();
      ctx.moveTo(0, -rRear);
      ctx.lineTo(wb, -rFront);
      ctx.moveTo(0, -rRear);
      ctx.lineTo(0.36 * m, -0.40 * m);
      ctx.stroke();

      // Seated Rider (Clean, dignified, warm minimalist silhouette)
      // Legs & shoes
      ctx.strokeStyle = '#2B4C59';
      ctx.lineWidth = Math.max(5, 0.11 * m);
      ctx.beginPath();
      ctx.moveTo(0.05 * m, -0.46 * m);
      ctx.lineTo(0.37 * m, -0.44 * m);
      ctx.lineTo(0.49 * m, -0.17 * m);
      ctx.stroke();

      // Torso
      ctx.strokeStyle = '#0D6E6E';
      ctx.lineWidth = Math.max(7, 0.15 * m);
      ctx.beginPath();
      ctx.moveTo(0.05 * m, -0.48 * m);
      ctx.lineTo(0.09 * m, -0.82 * m);
      ctx.stroke();

      // Head
      ctx.fillStyle = '#D9A78B';
      ctx.beginPath();
      ctx.arc(0.11 * m, -0.97 * m, 0.095 * m, 0, Math.PI * 2);
      ctx.fill();

      // Arm reaching comfortably toward handrim
      ctx.strokeStyle = '#095454';
      ctx.lineWidth = Math.max(4, 0.075 * m);
      ctx.beginPath();
      ctx.moveTo(0.09 * m, -0.78 * m);
      ctx.lineTo(0.16 * m, -0.58 * m);
      ctx.lineTo(0.08 * m, -0.44 * m);
      ctx.stroke();

      // Front Caster Wheel
      ctx.save();
      ctx.translate(wb, -rFront);
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#1E1D1B';
      ctx.lineWidth = Math.max(2, 0.03 * m);
      ctx.beginPath();
      ctx.arc(0, 0, rFront, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Rear Main Drive Wheel
      ctx.save();
      ctx.translate(0, -rRear);

      // Power-Assist electric hub indicator ring when in power mode
      if (phys.mode === 'power') {
        const isMotorHovered = this.hoveredId === 'motor-hub';
        ctx.beginPath();
        ctx.arc(0, 0, rRear + 7, -Math.PI * 0.78, -Math.PI * 0.15);
        ctx.strokeStyle = isMotorHovered ? '#312E81' : '#4338CA';
        ctx.lineWidth = isMotorHovered ? 3.5 : 2.5;
        ctx.setLineDash([5, 4]);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Outer tire
      ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.strokeStyle = '#1E1D1B';
      ctx.lineWidth = Math.max(3, 0.042 * m);
      ctx.beginPath();
      ctx.arc(0, 0, rRear, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Inner push-rim
      ctx.strokeStyle = '#8C887F';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(0, 0, rRear * 0.78, 0, Math.PI * 2);
      ctx.stroke();

      // Rotating Spokes
      ctx.strokeStyle = '#9E998E';
      ctx.lineWidth = 1.3;
      const spokeCount = 6;
      for (let i = 0; i < spokeCount; i++) {
        const ang = dyn.wheelAngle + (i * Math.PI) / spokeCount;
        ctx.beginPath();
        ctx.moveTo(Math.cos(ang) * rRear * 0.9, Math.sin(ang) * rRear * 0.9);
        ctx.lineTo(-Math.cos(ang) * rRear * 0.9, -Math.sin(ang) * rRear * 0.9);
        ctx.stroke();
      }

      // Hub
      ctx.beginPath();
      ctx.arc(0, 0, phys.mode === 'power' ? rRear * 0.28 : rRear * 0.13, 0, Math.PI * 2);
      ctx.fillStyle = phys.mode === 'power' ? '#4338CA' : '#1E1D1B';
      ctx.fill();
      ctx.restore();

      ctx.restore(); // end local chair frame

      // Center of Mass subtle target reticle
      const comHovered = this.hoveredId === 'com-point';
      ctx.save();
      ctx.beginPath();
      ctx.arc(comScreen.x, comScreen.y, comHovered ? 7 : 5, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.strokeStyle = phys.isTippingRisk ? '#C93B2B' : '#171614';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(comScreen.x, comScreen.y, 2, 0, Math.PI * 2);
      ctx.fillStyle = phys.isTippingRisk ? '#C93B2B' : '#171614';
      ctx.fill();
      ctx.restore();

      // Register chair drag target (behind small specific hotspots)
      this.hitTargets.push({
        id: 'wheelchair',
        hotspot: 'wheelchair',
        type: 'circle',
        x: rearAxle.x + 0.16 * pxPerM * cosT,
        y: rearAxle.y - 0.16 * pxPerM * sinT - 0.18 * pxPerM,
        r: Math.max(36, 0.56 * pxPerM),
        draggable: true,
        anchorX: comScreen.x,
        anchorY: comScreen.y,
        cursor: 'grab'
      });

      if (phys.mode === 'power') {
        this.hitTargets.push({
          id: 'motor-hub',
          hotspot: 'motor-hub',
          type: 'circle',
          x: rearAxle.x,
          y: rearAxle.y,
          r: Math.max(14, 0.17 * pxPerM),
          anchorX: rearAxle.x,
          anchorY: rearAxle.y,
          cursor: 'help'
        });
      }

      this.hitTargets.push({
        id: 'com-point',
        hotspot: 'com-point',
        type: 'circle',
        x: comScreen.x,
        y: comScreen.y,
        r: 12,
        anchorX: comScreen.x,
        anchorY: comScreen.y,
        cursor: 'help'
      });

      return {
        rearAxle,
        comScreen,
        handlePt: toScreen(s - 0.12, 0.85),
        wheelContact: contactPt
      };
    }

    _drawForceVectors(ctx, toScreen, chairInfo, phys, opts) {
      const units = opts.units || 'metric';
      const fmtForce = global.RampTheory ? global.RampTheory.fmtForce : (n) => `${n.toFixed(0)} N`;
      const activeHover = this.hoveredId;
      const isVectorHover =
        activeHover && activeHover.startsWith('vec-');
      const alphaFor = (id) => (!isVectorHover || activeHover === id ? 1 : 0.34);

      const cosT = Math.cos(phys.thetaRad);
      const sinT = Math.sin(phys.thetaRad);
      // Unit screen vector uphill along ramp: (cosT, -sinT)
      // Unit screen vector downhill along ramp: (-cosT, sinT)
      // Unit screen vector perpendicular into sky: (-sinT, -cosT)

      // 1. Optional Normal Support Force (perpendicular up from contact point)
      if (opts.showNormal || activeHover === 'vec-normal' || activeHover === 'ramp-surface') {
        const nLen = scaleForcePx(phys.normalForce) * 0.72;
        const sx = chairInfo.wheelContact.x + 12 * cosT;
        const sy = chairInfo.wheelContact.y - 12 * sinT;
        const ex = sx - sinT * nLen;
        const ey = sy - cosT * nLen;
        const a = alphaFor('vec-normal');
        drawArrow(ctx, sx, sy, ex, ey, '#2E5A88', 2.4, 8, a);
        drawPillLabel(ctx, `Support ${fmtForce(phys.normalForce, units)}`, ex - 10, ey - 14, '#FFFFFF', '#2E5A88', '#BFD3E8', a);
        this.hitTargets.push({
          id: 'vec-normal',
          hotspot: 'vec-normal',
          type: 'segment',
          x1: sx,
          y1: sy,
          x2: ex,
          y2: ey,
          tol: 12,
          anchorX: ex,
          anchorY: ey,
          cursor: 'help'
        });
      }

      // 2. Gravity Downhill Pull (red arrow pointing downhill from CoM)
      const gLen = scaleForcePx(phys.gravityPull);
      if (gLen > 0) {
        const sx = chairInfo.comScreen.x;
        const sy = chairInfo.comScreen.y;
        const ex = sx - cosT * gLen;
        const ey = sy + sinT * gLen;
        const a = alphaFor('vec-gravity');
        drawArrow(ctx, sx, sy, ex, ey, '#C93B2B', activeHover === 'vec-gravity' ? 4 : 3, 9, a);
        const lx = ex - 6;
        const ly = ey - 18;
        const box = drawPillLabel(
          ctx,
          `Gravity ${fmtForce(phys.gravityPull, units)}`,
          lx,
          ly,
          '#FDECEA',
          '#B91C1C',
          '#F4C3BE',
          a
        );
        this.hitTargets.push({
          id: 'vec-gravity',
          hotspot: 'vec-gravity',
          type: 'segment',
          x1: sx,
          y1: sy,
          x2: ex,
          y2: ey,
          tol: 13,
          anchorX: ex,
          anchorY: ey,
          cursor: 'help'
        });
        this.hitTargets.push({
          id: 'vec-gravity',
          hotspot: 'vec-gravity',
          type: 'rect',
          x: box.x,
          y: box.y,
          w: box.w,
          h: box.h,
          anchorX: lx,
          anchorY: ly,
          cursor: 'help'
        });
      }

      // 3. Rolling Resistance / Drag (amber arrow along surface level)
      const fLen = scaleForcePx(phys.rollingResistance);
      if (fLen > 0) {
        // Opposes travel direction: downhill on ascent, uphill on descent
        const dragSign = phys.direction === 'descent' ? 1 : -1; // +1 uphill, -1 downhill
        const sx = chairInfo.wheelContact.x;
        const sy = chairInfo.wheelContact.y + 8;
        const ex = sx + dragSign * cosT * fLen;
        const ey = sy - dragSign * sinT * fLen;
        const a = alphaFor('vec-friction');
        drawArrow(ctx, sx, sy, ex, ey, '#B45309', activeHover === 'vec-friction' ? 3.8 : 2.6, 8, a);
        const lx = ex + dragSign * 6;
        const ly = Math.min(this.layout.groundY + 5, ey + 16);
        const box = drawPillLabel(
          ctx,
          `Rolling Drag ${fmtForce(phys.rollingResistance, units)}`,
          lx,
          ly,
          '#FEF4E6',
          '#9A4D09',
          '#F5D6A8',
          a
        );
        this.hitTargets.push({
          id: 'vec-friction',
          hotspot: 'vec-friction',
          type: 'segment',
          x1: sx,
          y1: sy,
          x2: ex,
          y2: ey,
          tol: 12,
          anchorX: ex,
          anchorY: ey,
          cursor: 'help'
        });
        this.hitTargets.push({
          id: 'vec-friction',
          hotspot: 'vec-friction',
          type: 'rect',
          x: box.x,
          y: box.y,
          w: box.w,
          h: box.h,
          anchorX: lx,
          anchorY: ly,
          cursor: 'help'
        });
      }

      // 4. Human Effort & Assist Boost (pointing uphill from rear handle/axle)
      const humanForceShown = phys.isAutoEffort ? phys.humanRequiredForce : phys.appliedHumanForce;
      const eLen = scaleForcePx(humanForceShown);
      const startPt = chairInfo.handlePt;

      if (eLen > 0) {
        const ex = startPt.x + cosT * eLen;
        const ey = startPt.y - sinT * eLen;
        const a = alphaFor('vec-effort');
        const labelPrefix = phys.direction === 'descent' ? 'Your Brake' : 'Your Push';
        drawArrow(ctx, startPt.x, startPt.y, ex, ey, '#0D6E6E', activeHover === 'vec-effort' ? 4.2 : 3.2, 9.5, a);
        const lx = ex + 8;
        const ly = ey - 18;
        const box = drawPillLabel(
          ctx,
          `${labelPrefix} ${fmtForce(humanForceShown, units)}`,
          lx,
          ly,
          '#E6F2F1',
          '#095454',
          '#A7D7D5',
          a
        );
        this.hitTargets.push({
          id: 'vec-effort',
          hotspot: 'vec-effort',
          type: 'segment',
          x1: startPt.x,
          y1: startPt.y,
          x2: ex,
          y2: ey,
          tol: 13,
          anchorX: ex,
          anchorY: ey,
          cursor: 'help'
        });
        this.hitTargets.push({
          id: 'vec-effort',
          hotspot: 'vec-effort',
          type: 'rect',
          x: box.x,
          y: box.y,
          w: box.w,
          h: box.h,
          anchorX: lx,
          anchorY: ly,
          cursor: 'help'
        });
      }

      // 5. Motor / Pulley Assist Arrow (when assist active)
      if (phys.assistContribution > 0.5) {
        const boostStart = chairInfo.rearAxle;
        const bLen = scaleForcePx(phys.assistContribution);
        const bx = boostStart.x + cosT * bLen;
        const by = boostStart.y - sinT * bLen;
        const a = alphaFor('vec-assist');
        const boostLabel = phys.mode === 'power' ? 'Motor Boost' : `${phys.pulleyMA}:1 Pulley Help`;
        drawArrow(ctx, boostStart.x, boostStart.y, bx, by, '#4338CA', activeHover === 'vec-assist' ? 4.2 : 3.1, 9, a);
        const lx = bx + 10;
        const ly = by - 16;
        const box = drawPillLabel(
          ctx,
          `${boostLabel} ${fmtForce(phys.assistContribution, units)}`,
          lx,
          ly,
          '#EEF0FD',
          '#3730A3',
          '#C7CCF8',
          a
        );
        this.hitTargets.push({
          id: 'vec-assist',
          hotspot: 'vec-assist',
          type: 'segment',
          x1: boostStart.x,
          y1: boostStart.y,
          x2: bx,
          y2: by,
          tol: 13,
          anchorX: bx,
          anchorY: by,
          cursor: 'help'
        });
        this.hitTargets.push({
          id: 'vec-assist',
          hotspot: 'vec-assist',
          type: 'rect',
          x: box.x,
          y: box.y,
          w: box.w,
          h: box.h,
          anchorX: lx,
          anchorY: ly,
          cursor: 'help'
        });
      }
    }
  }

  global.RampCanvasSimulator = RampCanvasSimulator;
})(typeof globalThis !== 'undefined' ? globalThis : window);
