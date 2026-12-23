(function () {
  'use strict';

  const P = window.RampPhysics;
  const T = window.RampTheory;
  const SimClass = window.RampCanvasSimulator;

  const state = {
    rise: 0.65,
    run: 5.20,
    mass: 90,
    surface: 'concrete',
    assistMode: 'manual',
    motorAssistPct: 65,
    pulleyMA: 2,
    direction: 'ascent',
    autoEffort: true,
    appliedForce: 130,
    units: 'metric',
    showNormal: false,
    activeTheoryId: 'ramp-trick'
  };

  const dyn = {
    posMeters: 1.8,
    vel: 0,
    accel: 0,
    wheelAngle: 0,
    playing: false
  };

  let phys = P.computePhysicsState(state);
  let sim = null;
  let lastTime = 0;

  // DOM References
  const el = {
    simCanvas: document.getElementById('simCanvas'),
    canvasWrap: document.getElementById('canvasWrap'),
    canvasCallout: document.getElementById('canvasCallout'),
    calloutTag: document.getElementById('calloutTag'),
    calloutTitle: document.getElementById('calloutTitle'),
    calloutPlain: document.getElementById('calloutPlain'),
    calloutAnalogy: document.getElementById('calloutAnalogy'),
    calloutLive: document.getElementById('calloutLive'),

    safetyBadge: document.getElementById('safetyBadge'),
    safetyText: document.getElementById('safetyText'),
    topSlopeRatio: document.getElementById('topSlopeRatio'),
    topSlopeDeg: document.getElementById('topSlopeDeg'),
    topSlopeGrade: document.getElementById('topSlopeGrade'),

    motionStatusChip: document.getElementById('motionStatusChip'),
    btnPlayPause: document.getElementById('btnPlayPause'),
    playIcon: document.getElementById('playIcon'),
    playLabel: document.getElementById('playLabel'),
    btnReset: document.getElementById('btnReset'),

    rngRise: document.getElementById('rngRise'),
    valRise: document.getElementById('valRise'),
    rngRun: document.getElementById('rngRun'),
    valRun: document.getElementById('valRun'),
    rngMass: document.getElementById('rngMass'),
    valMass: document.getElementById('valMass'),
    selSurface: document.getElementById('selSurface'),

    assistManualNote: document.getElementById('assistManualNote'),
    assistPowerControls: document.getElementById('assistPowerControls'),
    rngMotorPct: document.getElementById('rngMotorPct'),
    valMotorPct: document.getElementById('valMotorPct'),
    motorPowerReadout: document.getElementById('motorPowerReadout'),

    assistPulleyControls: document.getElementById('assistPulleyControls'),
    valPulleyCable: document.getElementById('valPulleyCable'),
    pulleyNote: document.getElementById('pulleyNote'),

    btnAutoEffort: document.getElementById('btnAutoEffort'),
    btnCustomEffort: document.getElementById('btnCustomEffort'),
    customEffortWrap: document.getElementById('customEffortWrap'),
    autoEffortHint: document.getElementById('autoEffortHint'),
    rngAppliedEffort: document.getElementById('rngAppliedEffort'),
    valAppliedEffort: document.getElementById('valAppliedEffort'),
    customEffortFeedback: document.getElementById('customEffortFeedback'),
    chkShowNormal: document.getElementById('chkShowNormal'),

    lblEffortTitle: document.getElementById('lblEffortTitle'),
    readEffort: document.getElementById('readEffort'),
    readEffortFeel: document.getElementById('readEffortFeel'),
    chipGravity: document.getElementById('chipGravity'),
    chipFriction: document.getElementById('chipFriction'),
    readSlope: document.getElementById('readSlope'),
    readSlopeSub: document.getElementById('readSlopeSub'),
    chipBalance: document.getElementById('chipBalance'),
    readMA: document.getElementById('readMA'),
    readMASub: document.getElementById('readMASub'),
    chipWork: document.getElementById('chipWork'),

    barLiftVal: document.getElementById('barLiftVal'),
    barRampStack: document.getElementById('barRampStack'),
    barHuman: document.getElementById('barHuman'),
    barAssist: document.getElementById('barAssist'),
    barDrag: document.getElementById('barDrag'),
    barRampTotal: document.getElementById('barRampTotal'),

    theoryList: document.getElementById('theoryList'),
    theorySpotlight: document.getElementById('theorySpotlight'),

    theoryPopover: document.getElementById('theoryPopover'),
    popTag: document.getElementById('popTag'),
    popTitle: document.getElementById('popTitle'),
    popPlain: document.getElementById('popPlain'),
    popAnalogy: document.getElementById('popAnalogy'),
    popLive: document.getElementById('popLive'),
    popFormula: document.getElementById('popFormula'),

    btnHighlightHoverables: document.getElementById('btnHighlightHoverables')
  };

  function clamp(v, min, max) {
    return Math.min(max, Math.max(min, v));
  }

  function recompute(opts = {}) {
    phys = P.computePhysicsState(state);

    // Keep wheelchair inside ramp bounds (leaving room for front caster)
    const maxPos = Math.max(0.55, phys.length - 0.62);
    dyn.posMeters = clamp(dyn.posMeters, 0.28, maxPos);

    el.rngAppliedEffort.max = Math.max(400, Math.ceil(phys.totalRequiredForce * 1.35));
    if (state.autoEffort) {
      state.appliedForce = Math.round(phys.humanRequiredForce);
      el.rngAppliedEffort.value = state.appliedForce;
    }

    syncUI();
    if (!opts.skipTheoryRefresh) {
      renderTheorySpotlight();
    }
    if (activeTermEl && !el.theoryPopover.classList.contains('hidden')) {
      showTermPopover(activeTermEl);
    }
  }

  function syncUI() {
    const u = state.units;

    // Top Stage Status
    el.safetyBadge.className = `safety-badge ${phys.safetyTier}`;
    el.safetyText.textContent = phys.safetyLabel;
    el.topSlopeRatio.textContent = `1 : ${phys.slopeRatio.toFixed(1)}`;
    el.topSlopeDeg.textContent = `${phys.thetaDeg.toFixed(1)}°`;
    el.topSlopeGrade.textContent = `${phys.gradePct.toFixed(1)}%`;

    // Playback Button & Status
    if (dyn.playing) {
      el.playIcon.textContent = '❚❚';
      el.playLabel.textContent = 'Pause';
    } else {
      el.playIcon.textContent = '▶';
      el.playLabel.textContent =
        state.direction === 'descent'
          ? 'Simulate Descent'
          : state.direction === 'hold'
            ? 'Test Balance'
            : 'Simulate Climb';
    }

    if (!state.autoEffort && phys.netForceAlongRamp < -1.5 && state.direction !== 'descent') {
      el.motionStatusChip.textContent = 'Rolling back — add more effort!';
      el.motionStatusChip.className = 'motion-chip warning';
    } else if (!state.autoEffort && state.direction === 'descent' && phys.netForceAlongRamp < -1.5) {
      el.motionStatusChip.textContent = 'Accelerating downhill — brake more!';
      el.motionStatusChip.className = 'motion-chip warning';
    } else if (dyn.playing) {
      el.motionStatusChip.textContent =
        Math.abs(dyn.vel) < 0.03 ? 'Holding steady' : dyn.vel > 0 ? 'Climbing ramp' : 'Descending safely';
      el.motionStatusChip.className = 'motion-chip';
    } else {
      el.motionStatusChip.textContent = 'Ready on ramp';
      el.motionStatusChip.className = 'motion-chip';
    }

    // Sliders & Values
    el.rngRise.value = state.rise.toFixed(2);
    el.valRise.textContent = T.fmtLen(state.rise, u);
    el.rngRun.value = state.run.toFixed(2);
    el.valRun.textContent = T.fmtLen(state.run, u);
    el.rngMass.value = Math.round(state.mass);
    el.valMass.textContent = T.fmtMass(state.mass, u);
    el.selSurface.value = state.surface;

    // Preset highlight
    document.querySelectorAll('.preset-btn').forEach((btn) => {
      const targetRatio = Number(btn.dataset.ratio);
      btn.classList.toggle('active', Math.abs(phys.slopeRatio - targetRatio) < 0.35);
    });

    // Assistance Mode UI
    document.querySelectorAll('.mode-segmented .seg-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.mode === state.assistMode);
    });
    el.assistManualNote.classList.toggle('hidden', state.assistMode !== 'manual');
    el.assistPowerControls.classList.toggle('hidden', state.assistMode !== 'power');
    el.assistPulleyControls.classList.toggle('hidden', state.assistMode !== 'pulley');

    el.rngMotorPct.value = state.motorAssistPct;
    el.valMotorPct.textContent = `${state.motorAssistPct}%`;
    el.motorPowerReadout.textContent = `Hub motors handle ${T.fmtForce(phys.assistContribution, u)} (~${Math.round(phys.motorPowerWatts)} W at walking pace).`;

    document.querySelectorAll('#assistPulleyControls .seg-btn').forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.ma) === state.pulleyMA);
    });
    el.valPulleyCable.textContent = `${T.fmtLen(phys.cablePullLength, u)} rope`;
    el.pulleyNote.textContent =
      state.pulleyMA === 1
        ? '1:1 redirects pull direction without reducing force.'
        : `Pull ${(1 / state.pulleyMA * 100).toFixed(0)}% as hard, across ${state.pulleyMA}× more rope.`;

    // Direction & Effort Test
    document.querySelectorAll('[data-dir]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.dir === state.direction);
    });
    el.btnAutoEffort.classList.toggle('active', state.autoEffort);
    el.btnCustomEffort.classList.toggle('active', !state.autoEffort);
    el.customEffortWrap.classList.toggle('hidden', state.autoEffort);
    el.autoEffortHint.classList.toggle('hidden', !state.autoEffort);

    el.valAppliedEffort.textContent = T.fmtForce(state.appliedForce, u);
    if (!state.autoEffort) {
      if (Math.abs(phys.netForceAlongRamp) <= 1.5) {
        el.customEffortFeedback.textContent = 'Balanced in equilibrium — friction holds steady.';
      } else if (phys.netForceAlongRamp > 1.5) {
        el.customEffortFeedback.textContent =
          state.direction === 'descent'
            ? 'Braking comfortably — chair stays controlled.'
            : `Strong push (+${T.fmtForce(phys.netForceAlongRamp, u)} extra) — climbs briskly!`;
      } else {
        el.customEffortFeedback.textContent = `Too light (${T.fmtForce(Math.abs(phys.netForceAlongRamp), u)} short) — gravity pulls backward!`;
      }
    }

    // 3 Readout Cards
    el.lblEffortTitle.textContent =
      state.direction === 'descent'
        ? 'Your Braking Effort'
        : state.direction === 'hold'
          ? 'Holding Force'
          : 'Your Push Effort';

    el.readEffort.textContent = T.fmtForce(phys.humanRequiredForce, u);
    const feel = P.describeEffortFeel(phys.humanRequiredForce, u);
    if (phys.assistContribution > 0.5) {
      el.readEffortFeel.textContent = `${feel.short} · Assist covers ${T.fmtForce(phys.assistContribution, u)}`;
    } else {
      el.readEffortFeel.textContent = feel.short;
    }
    el.chipGravity.textContent = `Gravity: ${T.fmtForce(phys.gravityPull, u)}`;
    el.chipFriction.textContent = `Drag: ${T.fmtForce(phys.rollingResistance, u)}`;

    el.readSlope.textContent = `1 : ${phys.slopeRatio.toFixed(1)}`;
    el.readSlopeSub.textContent = `${phys.thetaDeg.toFixed(1)}° angle · ${phys.gradePct.toFixed(1)}% grade`;
    el.chipBalance.textContent = phys.isTippingRisk
      ? 'Tip-back warning: front wheels unloading!'
      : `Front load: ${T.fmtForce(phys.frontWheelLoad, u)} (stable)`;

    const maDisplay = phys.effectiveSystemMA > 50 ? '50+×' : `${phys.effectiveSystemMA.toFixed(1)}×`;
    el.readMA.textContent = maDisplay;
    el.readMASub.textContent = `Easier than lifting ${T.fmtForce(phys.weight, u)} straight up`;
    el.chipWork.textContent = `Climb energy: ${T.fmtWork(phys.verticalWorkJ)}`;

    // Visual Comparison Bar
    el.barLiftVal.textContent = T.fmtForce(phys.weight, u);
    const rampSpanPct = clamp((phys.totalRequiredForce / phys.weight) * 100, 5, 100);
    el.barRampStack.style.width = `${rampSpanPct}%`;

    if (phys.totalRequiredForce < 0.5) {
      el.barHuman.style.display = 'flex';
      el.barHuman.style.width = '100%';
      el.barHuman.textContent = '';
      el.barAssist.style.display = 'none';
      el.barDrag.style.display = 'none';
      el.barRampTotal.textContent = '0 N needed (friction holds)';
    } else {
      // Inside ramp bar: in Manual mode split Gravity vs Rolling Drag; in Assist mode split Your Effort vs Assist Relief
      const totalBarForce = Math.max(1, phys.totalRequiredForce);
      let vHuman = 0;
      let vAssist = 0;
      let vDrag = 0;

      if (phys.assistContribution > 0.5) {
        vHuman = phys.humanRequiredForce;
        vAssist = phys.assistContribution;
      } else {
        vHuman = Math.max(0, phys.totalRequiredForce - phys.rollingResistance);
        vDrag = Math.min(phys.totalRequiredForce, phys.rollingResistance);
      }

      const wHuman = (vHuman / totalBarForce) * 100;
      const wAssist = (vAssist / totalBarForce) * 100;
      const wDrag = (vDrag / totalBarForce) * 100;

      el.barHuman.style.display = wHuman > 0.5 ? 'flex' : 'none';
      el.barHuman.style.width = `${wHuman}%`;
      el.barHuman.textContent = wHuman > 16 ? T.fmtForce(vHuman, u) : '';

      el.barAssist.dataset.term = state.assistMode === 'pulley' ? 'pulleyAssist' : 'powerAssist';
      el.barAssist.style.display = wAssist > 0.5 ? 'flex' : 'none';
      el.barAssist.style.width = `${wAssist}%`;
      el.barAssist.textContent = wAssist > 16 ? T.fmtForce(vAssist, u) : '';

      el.barDrag.style.display = wDrag > 0.5 ? 'flex' : 'none';
      el.barDrag.style.width = `${wDrag}%`;
      el.barDrag.textContent = wDrag > 16 ? T.fmtForce(vDrag, u) : '';

      el.barRampTotal.textContent =
        phys.assistContribution > 0.5
          ? `${T.fmtForce(phys.humanRequiredForce, u)} you + ${T.fmtForce(phys.assistContribution, u)} assist`
          : `${T.fmtForce(phys.totalRequiredForce, u)} total`;
    }
  }

  // ---- Canvas Hover Callout ----
  function handleCanvasHover(hover) {
    if (!hover) {
      el.canvasCallout.classList.add('hidden');
      return;
    }
    const card = T.getCanvasHotspotCard(hover.id, phys, state.units);
    if (!card) {
      el.canvasCallout.classList.add('hidden');
      return;
    }

    el.calloutTag.textContent = card.tag;
    el.calloutTitle.textContent = card.title;
    el.calloutPlain.textContent = card.plain;
    el.calloutAnalogy.textContent = card.analogy;
    el.calloutLive.textContent = card.live;

    el.canvasCallout.classList.remove('hidden');

    // Smart positioning inside canvasWrap avoiding cursor/element
    const wrapW = el.canvasWrap.clientWidth;
    const wrapH = el.canvasWrap.clientHeight;
    const boxW = el.canvasCallout.offsetWidth || 290;
    const boxH = el.canvasCallout.offsetHeight || 190;

    let left = hover.x + 20;
    if (left + boxW > wrapW - 14) {
      left = hover.x - boxW - 20;
    }
    left = clamp(left, 12, Math.max(12, wrapW - boxW - 12));

    let top = hover.y - boxH * 0.5;
    top = clamp(top, 12, Math.max(12, wrapH - boxH - 36));

    el.canvasCallout.style.left = `${left}px`;
    el.canvasCallout.style.top = `${top}px`;
  }

  // ---- Global Inline Term Hover Popover ----
  let popHideTimer = null;
  let activeTermEl = null;

  function showTermPopover(target) {
    const termId = target.dataset.term;
    if (!termId) return;
    const card = T.getTermCard(termId, phys, state.units);
    if (!card) return;

    clearTimeout(popHideTimer);
    if (activeTermEl) activeTermEl.classList.remove('is-highlighted');
    activeTermEl = target;
    activeTermEl.classList.add('is-highlighted');

    el.popTag.textContent = card.tag;
    el.popTitle.textContent = card.title;
    el.popPlain.textContent = card.plain;
    el.popAnalogy.textContent = card.analogy;
    el.popLive.textContent = card.live;
    el.popFormula.textContent = card.formula;

    el.theoryPopover.classList.remove('hidden');
    el.theoryPopover.setAttribute('aria-hidden', 'false');

    // Measure & place cleanly above or below trigger without clipping viewport
    const rect = target.getBoundingClientRect();
    const popW = el.theoryPopover.offsetWidth || 320;
    const popH = el.theoryPopover.offsetHeight || 220;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    let left = rect.left + rect.width * 0.5 - popW * 0.5;
    left = clamp(left, 12, vw - popW - 12);

    let top = rect.bottom + 10;
    if (top + popH > vh - 12 && rect.top - popH - 10 > 12) {
      top = rect.top - popH - 10;
    }

    el.theoryPopover.style.left = `${left}px`;
    el.theoryPopover.style.top = `${top}px`;
  }

  function scheduleHidePopover() {
    clearTimeout(popHideTimer);
    popHideTimer = setTimeout(() => {
      el.theoryPopover.classList.add('hidden');
      el.theoryPopover.setAttribute('aria-hidden', 'true');
      if (activeTermEl) {
        activeTermEl.classList.remove('is-highlighted');
        activeTermEl = null;
      }
    }, 130);
  }

  function setupHoverPopovers() {
    document.querySelectorAll('[data-term]').forEach((node) => {
      node.addEventListener('mouseenter', () => showTermPopover(node));
      node.addEventListener('focus', () => showTermPopover(node));
      node.addEventListener('mouseleave', scheduleHidePopover);
      node.addEventListener('blur', scheduleHidePopover);
      node.addEventListener('click', (e) => {
        // Helpful on touchscreens
        if (window.matchMedia('(hover: none)').matches) {
          e.preventDefault();
          showTermPopover(node);
        }
      });
    });

    el.theoryPopover.addEventListener('mouseenter', () => clearTimeout(popHideTimer));
    el.theoryPopover.addEventListener('mouseleave', scheduleHidePopover);

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') scheduleHidePopover();
    });
  }

  // ---- Interactive Theory Deck (Hover to Reveal) ----
  function renderTheoryList() {
    const topics = T.getTheoryTopics(phys, state.units);
    el.theoryList.innerHTML = '';

    topics.forEach((topic) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `theory-item${topic.id === state.activeTheoryId ? ' active' : ''}`;
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', topic.id === state.activeTheoryId ? 'true' : 'false');
      btn.dataset.topicId = topic.id;

      btn.innerHTML = `
        <span class="theory-num">${topic.index}</span>
        <span class="theory-item-text">
          <span class="theory-item-title">${topic.title}</span>
          <span class="theory-item-hook">${topic.hook}</span>
        </span>
        <span class="theory-arrow" aria-hidden="true">→</span>
      `;

      const activate = () => {
        if (state.activeTheoryId !== topic.id) {
          state.activeTheoryId = topic.id;
          document.querySelectorAll('.theory-item').forEach((item) => {
            const isSel = item.dataset.topicId === topic.id;
            item.classList.toggle('active', isSel);
            item.setAttribute('aria-selected', isSel ? 'true' : 'false');
          });
          renderTheorySpotlight();
        }
      };

      btn.addEventListener('mouseenter', activate);
      btn.addEventListener('focus', activate);
      btn.addEventListener('click', activate);

      el.theoryList.appendChild(btn);
    });
  }

  function renderTheorySpotlight() {
    const topics = T.getTheoryTopics(phys, state.units);
    const topic = topics.find((t) => t.id === state.activeTheoryId) || topics[0];
    if (!topic) return;

    el.theorySpotlight.innerHTML = `
      <div class="spot-head">
        <span class="spot-tag">${topic.tag}</span>
        <span class="mono-val" style="color: var(--ink-muted);">${topic.index} / 06</span>
      </div>
      <h3 class="spot-title">${topic.title}</h3>
      <div class="spot-diagram">${topic.svg}</div>
      <p class="spot-plain">${topic.plain}</p>
      <p class="spot-analogy"><strong>Everyday feel:</strong> ${topic.analogy}</p>
      <div class="spot-math-box">
        <div class="spot-live">${topic.liveStat}</div>
        <div class="spot-eq">${topic.equation}</div>
      </div>
      <div class="spot-actions">
        <button type="button" class="btn btn-primary" id="btnApplyTheoryDemo">${topic.demoLabel} ↑</button>
      </div>
    `;

    const demoBtn = document.getElementById('btnApplyTheoryDemo');
    if (demoBtn) {
      demoBtn.addEventListener('click', () => {
        Object.assign(state, topic.demoPreset);
        dyn.playing = false;
        dyn.vel = 0;
        dyn.posMeters = state.direction === 'descent' ? Math.max(1.2, Math.hypot(state.rise, state.run) - 0.8) : 0.9;
        recompute();
        document.getElementById('simulator').scrollIntoView({ behavior: 'smooth' });
      });
    }
  }

  // ---- Event Wiring ----
  function bindControls() {
    el.rngRise.addEventListener('input', () => {
      state.rise = Number(el.rngRise.value);
      recompute();
    });

    el.rngRun.addEventListener('input', () => {
      state.run = Number(el.rngRun.value);
      recompute();
    });

    el.rngMass.addEventListener('input', () => {
      state.mass = Number(el.rngMass.value);
      recompute();
    });

    el.selSurface.addEventListener('change', () => {
      state.surface = el.selSurface.value;
      recompute();
    });

    document.querySelectorAll('.preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const ratio = Number(btn.dataset.ratio);
        // Keep current rise comfortable, adjust run to match exact ratio (clamped cleanly)
        const desiredRun = clamp(state.rise * ratio, 1.5, 9.5);
        if (state.rise * ratio > 9.5) {
          state.rise = Number((9.5 / ratio).toFixed(2));
          state.run = 9.5;
        } else {
          state.run = Number(desiredRun.toFixed(2));
        }
        recompute();
      });
    });

    document.querySelectorAll('.mode-segmented .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.assistMode = btn.dataset.mode;
        recompute();
      });
    });

    el.rngMotorPct.addEventListener('input', () => {
      state.motorAssistPct = Number(el.rngMotorPct.value);
      recompute();
    });

    document.querySelectorAll('#assistPulleyControls .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.pulleyMA = Number(btn.dataset.ma);
        recompute();
      });
    });

    document.querySelectorAll('[data-dir]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.direction = btn.dataset.dir;
        dyn.vel = 0;
        if (state.direction === 'ascent' && dyn.posMeters > phys.length - 0.8) {
          dyn.posMeters = 0.7;
        } else if (state.direction === 'descent' && dyn.posMeters < 0.9) {
          dyn.posMeters = Math.max(0.9, phys.length - 0.7);
        }
        recompute();
      });
    });

    el.btnAutoEffort.addEventListener('click', () => {
      state.autoEffort = true;
      recompute();
    });

    el.btnCustomEffort.addEventListener('click', () => {
      state.autoEffort = false;
      state.appliedForce = Math.round(phys.humanRequiredForce);
      el.rngAppliedEffort.value = state.appliedForce;
      dyn.playing = true;
      recompute();
    });

    el.rngAppliedEffort.addEventListener('input', () => {
      state.autoEffort = false;
      state.appliedForce = Number(el.rngAppliedEffort.value);
      if (!dyn.playing) dyn.playing = true;
      recompute();
    });

    el.chkShowNormal.addEventListener('change', () => {
      state.showNormal = el.chkShowNormal.checked;
    });

    // Playback buttons
    el.btnPlayPause.addEventListener('click', () => {
      if (!dyn.playing) {
        const maxPos = Math.max(0.55, phys.length - 0.62);
        if (state.direction === 'ascent' && dyn.posMeters >= maxPos - 0.08) {
          dyn.posMeters = 0.35;
        } else if (state.direction === 'descent' && dyn.posMeters <= 0.4) {
          dyn.posMeters = maxPos - 0.1;
        }
        dyn.playing = true;
      } else {
        dyn.playing = false;
      }
      syncUI();
    });

    el.btnReset.addEventListener('click', () => {
      dyn.playing = false;
      dyn.vel = 0;
      dyn.posMeters = state.direction === 'descent' ? Math.max(0.8, phys.length - 0.7) : 1.0;
      syncUI();
    });

    // Unit toggle
    document.querySelectorAll('.unit-toggle .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.units = btn.dataset.unit;
        document.querySelectorAll('.unit-toggle .seg-btn').forEach((b) => {
          b.classList.toggle('active', b.dataset.unit === state.units);
        });
        recompute();
      });
    });

    // "Hover to learn" guide pulse toggle
    el.btnHighlightHoverables.addEventListener('click', () => {
      const isActive = document.body.classList.toggle('pulse-hoverables');
      el.btnHighlightHoverables.classList.toggle('active', isActive);
    });
  }

  function animate(now) {
    if (!lastTime) lastTime = now;
    const dt = (now - lastTime) / 1000;
    lastTime = now;

    if (dyn.playing) {
      const next = P.stepDynamics(dyn, phys, dt);
      const wasPlaying = dyn.playing;
      Object.assign(dyn, next);
      if (wasPlaying !== dyn.playing) {
        syncUI();
      }
    }

    sim.draw(phys, dyn, {
      units: state.units,
      showNormal: state.showNormal
    });

    requestAnimationFrame(animate);
  }

  function init() {
    sim = new SimClass(el.simCanvas, {
      onHoverChange: handleCanvasHover,
      onDragRise: (newRise) => {
        state.rise = Number(clamp(newRise, 0.20, 1.20).toFixed(2));
        recompute();
      },
      onDragRun: (newRun) => {
        state.run = Number(clamp(newRun, 1.50, 9.50).toFixed(2));
        recompute();
      },
      onDragChair: (newPos) => {
        dyn.playing = false;
        dyn.vel = 0;
        const maxPos = Math.max(0.55, phys.length - 0.62);
        const prev = dyn.posMeters;
        dyn.posMeters = clamp(newPos, 0.28, maxPos);
        dyn.wheelAngle += (dyn.posMeters - prev) / P.WHEEL_RADIUS;
        syncUI();
      }
    });

    window.addEventListener('resize', () => sim.resize());

    bindControls();
    setupHoverPopovers();
    renderTheoryList();
    recompute();

    requestAnimationFrame(animate);
  }

  init();
})();
