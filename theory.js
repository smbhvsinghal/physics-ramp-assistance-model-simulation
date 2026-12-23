(function (global) {
  'use strict';

  const N_TO_LBF = 0.2248089;
  const M_TO_FT = 3.28084;
  const M_TO_IN = 39.3701;
  const KG_TO_LB = 2.20462;

  function fmtForce(n, units) {
    if (units === 'imperial') {
      return `${(n * N_TO_LBF).toFixed(1)} lbf`;
    }
    return `${n.toFixed(1)} N`;
  }

  function fmtLen(m, units) {
    if (units === 'imperial') {
      const totalIn = m * M_TO_IN;
      if (totalIn < 36) return `${totalIn.toFixed(1)} in`;
      const ft = Math.floor(totalIn / 12);
      const remIn = Math.round(totalIn % 12);
      return remIn === 12 ? `${ft + 1} ft 0 in` : `${ft} ft ${remIn} in`;
    }
    return `${m.toFixed(2)} m`;
  }

  function fmtMass(kg, units) {
    if (units === 'imperial') {
      return `${Math.round(kg * KG_TO_LB)} lb`;
    }
    return `${Math.round(kg)} kg`;
  }

  function fmtWork(j) {
    if (j >= 1000) return `${(j / 1000).toFixed(2)} kJ`;
    return `${Math.round(j)} J`;
  }

  /**
   * Builds dynamic plain-English + live-math theory cards for hover popovers
   * across UI terms, readouts, controls, and canvas hotspots.
   */
  function getTermCard(termId, phys, units) {
    const feel =
      global.RampPhysics && global.RampPhysics.describeEffortFeel
        ? global.RampPhysics.describeEffortFeel(phys.humanRequiredForce, units)
        : phys.effortFeel;
    const cards = {
      slopeRatio: {
        tag: 'Geometry',
        title: 'Slope Ratio (1 : N)',
        plain:
          'Tells you how long the ramp runs horizontally for every 1 unit it climbs vertically. Bigger second numbers mean gentler, easier ramps.',
        analogy:
          'A 1:12 slope means climbing a 1-foot step requires a 12-foot horizontal ramp—roughly the length of a small car.',
        live: `Right now: 1 : ${phys.slopeRatio.toFixed(1)} (${phys.gradePct.toFixed(1)}% grade · ${phys.thetaDeg.toFixed(1)}°)`,
        formula: `Ratio = Run (${fmtLen(phys.run, units)}) ÷ Rise (${fmtLen(phys.rise, units)})`
      },
      adaStandard: {
        tag: 'Accessibility',
        title: 'ADA 1:12 Standard',
        plain:
          'The accessibility benchmark used in building codes for independent manual wheelchair use. Slopes 1:12 (4.8°) or gentler keep push effort and rollback risk safe.',
        analogy:
          'Think of 1:12 as the "speed limit" for ramp steepness—steeper than this, most people need a helper or motor assist.',
        live: `Current status: ${phys.safetyLabel}`,
        formula: `Your slope: 1 : ${phys.slopeRatio.toFixed(1)} vs. 1 : 12.0 benchmark`
      },
      gradePct: {
        tag: 'Geometry',
        title: 'Percent Grade',
        plain:
          'Measures steepness as vertical rise divided by horizontal run, expressed as a percentage. 0% is flat ground; 100% would be a 45° slope.',
        analogy:
          'Highway steepness signs use the exact same measure—an 8.3% ADA ramp is as steep as a steep mountain road!',
        live: `Right now: ${phys.gradePct.toFixed(1)}% grade`,
        formula: `Grade = (${fmtLen(phys.rise, units)} ÷ ${fmtLen(phys.run, units)}) × 100`
      },
      rise: {
        tag: 'Geometry',
        title: 'Step Height (Rise h)',
        plain:
          'The vertical height between the ground and the doorway or platform. Climbing this height always requires the same base gravitational energy, no matter the ramp.',
        analogy:
          'Whether you walk straight up 3 stairs or take a long ramp, your vertical climb is identical.',
        live: `Right now: ${fmtLen(phys.rise, units)} vertical climb`,
        formula: `Energy against gravity = m·g·h = ${fmtWork(phys.verticalWorkJ)}`
      },
      run: {
        tag: 'Geometry',
        title: 'Horizontal Run (d)',
        plain:
          'How far the ramp stretches along the ground. Stretching the run spreads the exact same vertical climb across more distance, dramatically lowering push force.',
        analogy:
          'Like mountain switchbacks—roads zigzag across more distance so cars don’t have to drive straight up a cliff.',
        live: `Right now: ${fmtLen(phys.run, units)} horizontal footprint (board length ${fmtLen(phys.length, units)})`,
        formula: `Angle θ = arctan(Rise ÷ Run) = ${phys.thetaDeg.toFixed(1)}°`
      },
      theta: {
        tag: 'Geometry',
        title: 'Ramp Angle (θ)',
        plain:
          'The tilt angle between flat ground and the ramp surface. Even a few extra degrees noticeably multiply how hard gravity pulls backward.',
        analogy:
          'Doubling a shallow angle from 5° to 10° nearly doubles the backward pull on the wheelchair.',
        live: `Right now: ${phys.thetaDeg.toFixed(1)}° above horizontal`,
        formula: `sin(${phys.thetaDeg.toFixed(1)}°) = ${Math.sin(phys.thetaRad).toFixed(3)}`
      },
      gravityPull: {
        tag: 'Force',
        title: 'Downhill Gravity Pull (mg sin θ)',
        plain:
          'Earth’s gravity pulls straight downward, but the tilted ramp splits that weight into two parts: one pressing into the floor, and this part pulling the wheelchair backward down the slope.',
        analogy:
          'Like placing a marble on a tilted tray—the steeper the tilt, the faster gravity wants to roll it downhill.',
        live: `Right now: ${fmtForce(phys.gravityPull, units)} pulling downhill`,
        formula: `F_gravity = ${fmtMass(phys.mass, units)} × g × sin(${phys.thetaDeg.toFixed(1)}°)`
      },
      normalForce: {
        tag: 'Force',
        title: 'Support / Normal Force (F_N)',
        plain:
          'How hard the ramp pushes upward perpendicular to its surface to hold up the wheelchair. On steeper ramps, slightly less weight presses into the ramp because more pulls downhill.',
        analogy:
          'It’s the firmness of the floor under your feet; on a slide you press less firmly against the surface than on flat ground.',
        live: `Right now: ${fmtForce(phys.normalForce, units)} perpendicular support`,
        formula: `F_N = m·g·cos(${phys.thetaDeg.toFixed(1)}°) = ${fmtForce(phys.normalForce, units)}`
      },
      rollingResistance: {
        tag: 'Surface',
        title: 'Rolling Resistance (μ_r · F_N)',
        plain:
          'Every tire slightly flattens and squishes into the surface as it rolls, creating a gentle drag force that always opposes whichever way the chair is moving.',
        analogy:
          'Notice how pushing a cart across smooth tile feels effortless, while pushing the same cart across thick carpet takes real work.',
        live: `Right now on ${phys.surface.name}: ${fmtForce(phys.rollingResistance, units)} drag (μ_r = ${phys.surface.muRoll.toFixed(3)})`,
        formula: `F_roll = μ_r (${phys.surface.muRoll.toFixed(3)}) × F_N (${fmtForce(phys.normalForce, units)})`
      },
      humanEffort: {
        tag: 'Result',
        title: 'Your Push / Brake Effort',
        plain:
          'The actual continuous force a person (or caregiver) must exert along the ramp after accounting for any motor or pulley help.',
        analogy:
          `${feel.detail}.`,
        live:
          phys.assistContribution > 0.5
            ? `Total needed: ${fmtForce(phys.totalRequiredForce, units)} · You supply ${fmtForce(phys.humanRequiredForce, units)}, Assist handles ${fmtForce(phys.assistContribution, units)}`
            : `Right now: ${fmtForce(phys.humanRequiredForce, units)} (${feel.short})`,
        formula:
          phys.direction === 'ascent'
            ? `Climb Force = Gravity (${fmtForce(phys.gravityPull, units)}) + Friction (${fmtForce(phys.rollingResistance, units)}) − Assist`
            : `Brake Force = max(0, Gravity (${fmtForce(phys.gravityPull, units)}) − Friction (${fmtForce(phys.rollingResistance, units)}))`
      },
      mechanicalAdvantage: {
        tag: 'Core Principle',
        title: 'Mechanical Advantage (MA)',
        plain:
          'Measures how many times lighter the effort feels compared to lifting the wheelchair straight up off the ground. Ramps trade longer travel distance for smaller peak force.',
        analogy:
          'Instead of lifting a 90 kg box straight onto a porch in one heave, you roll 12 meters gently at 1/12th the effort.',
        live: `Ramp MA: ${phys.actualRampMA.toFixed(1)}× · With current assist: ${phys.effectiveSystemMA > 50 ? '50+×' : phys.effectiveSystemMA.toFixed(1) + '×'} easier than lifting`,
        formula: `Ideal Ramp MA = Length (${fmtLen(phys.length, units)}) ÷ Rise (${fmtLen(phys.rise, units)}) = ${phys.idealRampMA.toFixed(1)}×`
      },
      powerAssist: {
        tag: 'Assist Tech',
        title: 'Power-Assist Wheel Hubs',
        plain:
          'Compact electric motors inside the wheel hubs sense each hand push (or caregiver nudge) and instantly add motorized torque, slashing shoulder and wrist strain.',
        analogy:
          'Exactly like an e-bike for a wheelchair: you stay in control, while the motor flattens out steep hills.',
        live:
          phys.mode === 'power'
            ? `Motor helping ${phys.motorAssistPct}% (${fmtForce(phys.assistContribution, units)}, ~${Math.round(phys.motorPowerWatts)} W at walking pace)`
            : 'Switch Assistance Mode to Power-Assist Wheels to test motorized boost.',
        formula: `Your Effort = Total Ramp Force × (1 − Assist %)`
      },
      pulleyAssist: {
        tag: 'Assist Tech',
        title: 'Pulley Mechanical Advantage',
        plain:
          'Routing a winch or counterweight cable through movable pulley blocks multiplies your pulling force (2:1 or 3:1), at the cost of pulling more rope.',
        analogy:
          'Just like shifting a bicycle into low gear—your hands travel twice as far, so each pull takes half the strength.',
        live:
          phys.mode === 'pulley'
            ? `${phys.pulleyMA}:1 pulley active · Pull force ${fmtForce(phys.humanRequiredForce, units)} across ${fmtLen(phys.cablePullLength, units)} of cable`
            : 'Switch Assistance Mode to Pulley Assist to see how rope blocks divide effort.',
        formula: `Cable Pull = Ramp Force ÷ (${phys.pulleyMA} × ${(phys.pulleyEfficiency * 100).toFixed(0)}% eff.)`
      },
      centerOfMass: {
        tag: 'Stability',
        title: 'Center of Mass & Tipping',
        plain:
          'The average balance point of rider + chair. As the ramp tilts upward, this point shifts closer to the rear axle; if it crosses behind the rear wheels, the chair tips backward.',
        analogy:
          'Why hikers lean forward walking uphill—shifting weight forward keeps front wheels firmly planted on the ramp.',
        live: phys.isTippingRisk
          ? `Warning: Front wheel load dropped to ${fmtForce(phys.frontWheelLoad, units)} — tip-back hazard!`
          : `Stable: Front casters carry ${fmtForce(phys.frontWheelLoad, units)}, Rear wheels carry ${fmtForce(phys.rearWheelLoad, units)}`,
        formula: `Tipping threshold around ${phys.tipAngleDeg.toFixed(1)}° upright posture`
      },
      brakingControl: {
        tag: 'Motion',
        title: 'Controlled Descent & Braking',
        plain:
          'Going downhill reverses friction’s role: rolling friction actually helps slow you down, so your braking force only needs to absorb the leftover gravity pull.',
        analogy:
          'On thick carpet with a gentle ramp, friction alone stops you; on smooth concrete down a steep ramp, you must grip the rims steadily.',
        live: `Descent brake needed: ${fmtForce(Math.max(0, phys.gravityPull - phys.rollingResistance), units)}`,
        formula: `Brake Needed = Gravity (${fmtForce(phys.gravityPull, units)}) − Friction (${fmtForce(phys.rollingResistance, units)})`
      },
      effortTest: {
        tag: 'Interactive Test',
        title: 'Custom Effort vs. Auto-Match',
        plain:
          'Auto-Match applies the exact smooth effort needed. Switching to Custom Effort lets you under-push or over-push to watch real acceleration, static balance, or rollback!',
        analogy:
          'Try pushing with less force than gravity pulls—you will physically watch the chair roll back down the slope.',
        live: phys.isAutoEffort
          ? 'Currently auto-matching steady speed.'
          : `Testing ${fmtForce(phys.appliedHumanForce, units)} applied · Net along ramp: ${phys.netForceAlongRamp >= 0 ? '+' : ''}${fmtForce(phys.netForceAlongRamp, units)}`,
        formula: `Acceleration a = Net Force ÷ Mass (${fmtMass(phys.mass, units)})`
      }
    };

    return cards[termId] || null;
  }

  /**
   * Maps canvas hotspot keys to theory cards (sharing or enriching core cards).
   */
  function getCanvasHotspotCard(hotspotId, phys, units) {
    const map = {
      'vec-gravity': 'gravityPull',
      'vec-friction': 'rollingResistance',
      'vec-normal': 'normalForce',
      'vec-effort': 'humanEffort',
      'vec-assist': phys.mode === 'pulley' ? 'pulleyAssist' : 'powerAssist',
      'angle-arc': 'theta',
      'rise-dim': 'rise',
      'run-dim': 'run',
      'ramp-surface': 'rollingResistance',
      'com-point': 'centerOfMass',
      'wheelchair': 'centerOfMass',
      'pulley-hub': 'pulleyAssist',
      'motor-hub': 'powerAssist',
      'handle-height': 'rise',
      'handle-length': 'run'
    };

    const key = map[hotspotId];
    if (!key) return null;
    const base = getTermCard(key, phys, units);
    if (!base) return null;

    if (hotspotId === 'handle-height') {
      return Object.assign({}, base, {
        tag: 'Drag Handle',
        title: 'Drag to Change Step Height (Rise)',
        plain: 'Pull up or down directly on this edge to change the doorway height and watch slope steepness and effort respond live.'
      });
    }
    if (hotspotId === 'handle-length') {
      return Object.assign({}, base, {
        tag: 'Drag Handle',
        title: 'Drag to Change Ramp Length (Run)',
        plain: 'Drag left or right to stretch or shorten the ramp. Stretching it lowers the angle and cuts your push effort!'
      });
    }
    if (hotspotId === 'wheelchair') {
      return Object.assign({}, base, {
        tag: 'Drag or Inspect',
        title: 'Wheelchair & Rider Balance',
        plain: 'Drag the chair anywhere along the ramp, or hover its arrows to inspect each force. Front/rear load shifts with slope!',
        live: `Total mass: ${fmtMass(phys.mass, units)} · Front load: ${fmtForce(phys.frontWheelLoad, units)} · Rear load: ${fmtForce(phys.rearWheelLoad, units)}`
      });
    }
    return base;
  }

  /**
   * Generates crisp bespoke SVG mini-diagrams for the 6 Theory Deck topics.
   */
  function getTheoryTopics(phys, units) {
    return [
      {
        id: 'ramp-trick',
        index: '01',
        title: 'Why Longer Ramps Feel Effortless',
        hook: 'The trade-off between distance and force',
        tag: 'Mechanical Advantage',
        plain:
          'Climbing a porch step requires lifting your combined weight against gravity. A ramp cannot shrink that total energy—instead, it spreads the climb over a longer path so each second needs only a small fraction of the force.',
        analogy:
          'Lifting 90 kg straight onto a 60 cm porch takes 883 N (virtually impossible by hand). Rolling up a 7.2 m ramp takes just 87 N—about 10× lighter!',
        liveStat: `Current ramp gives you a ${phys.actualRampMA.toFixed(1)}× force reduction (${fmtForce(phys.weight, units)} weight → ${fmtForce(phys.totalRequiredForce, units)} ramp push)`,
        equation: 'Work = Force × Distance  →  Smaller Force × Longer Ramp',
        demoLabel: 'Compare Gentle 1:20 vs Steep 1:6',
        demoPreset: { rise: 0.60, run: 9.0, surface: 'concrete', assistMode: 'manual', direction: 'ascent', autoEffort: true },
        svg: `
          <svg viewBox="0 0 360 155" class="theory-svg" aria-hidden="true">
            <line x1="20" y1="126" x2="340" y2="126" stroke="#D5CFC3" stroke-width="2" />
            <polygon points="34,126 248,126 248,66" fill="#E8F3F1" stroke="#0D6E6E" stroke-width="2" />
            <rect x="248" y="66" width="76" height="60" fill="#EFECE4" stroke="#C5BFB2" stroke-width="1.5" />
            <path d="M 288 120 L 288 76" stroke="#C93B2B" stroke-width="2.5" stroke-dasharray="4 3" />
            <polygon points="288,68 283,79 293,79" fill="#C93B2B" />
            <line x1="88" y1="100" x2="188" y2="72" stroke="#0D6E6E" stroke-width="3" />
            <polygon points="196,70 185,68 188,78" fill="#0D6E6E" />
            <circle cx="88" cy="105" r="10" fill="#FFFFFF" stroke="#171614" stroke-width="2" />
            <text x="130" y="64" font-size="11" font-weight="600" fill="#0D6E6E" text-anchor="middle">Long path = small force</text>
            <text x="286" y="56" font-size="10.5" font-weight="600" fill="#C93B2B" text-anchor="middle">Lift = huge force</text>
            <text x="34" y="143" font-size="10.5" fill="#615E57">Same height h, far gentler push</text>
          </svg>`
      },
      {
        id: 'ada-ratio',
        index: '02',
        title: 'Understanding the 1:12 Slope Rule',
        hook: 'How ratios, angles, and percent grade relate',
        tag: 'ADA & Accessibility',
        plain:
          'Accessibility standards use a 1:12 ratio: 1 unit of vertical rise needs at least 12 units of horizontal run (4.76° or 8.3% grade). Beyond 1:12, backward pull rises sharply and manual self-propulsion quickly causes shoulder fatigue.',
        analogy:
          'Think of 1:12 like building a steady staircase ramp where one normal curb step (15 cm) needs a 1.8 m ramp.',
        liveStat: `Your ramp is 1 : ${phys.slopeRatio.toFixed(1)} (${phys.thetaDeg.toFixed(1)}° / ${phys.gradePct.toFixed(1)}%) — ${phys.safetyLabel}`,
        equation: 'Slope Ratio = Run ÷ Rise  |  1:12 = 8.3% = 4.76°',
        demoLabel: 'Load Exact 1:12 ADA Standard',
        demoPreset: { rise: 0.60, run: 7.20, surface: 'concrete', assistMode: 'manual', direction: 'ascent', autoEffort: true },
        svg: `
          <svg viewBox="0 0 360 155" class="theory-svg" aria-hidden="true">
            <line x1="24" y1="122" x2="336" y2="122" stroke="#D5CFC3" stroke-width="2" />
            <polygon points="36,122 308,122 308,96" fill="#EAF7EE" stroke="#15803D" stroke-width="2" />
            <line x1="36" y1="122" x2="308" y2="44" stroke="#C93B2B" stroke-width="1.8" stroke-dasharray="5 4" />
            <text x="172" y="142" font-size="11" font-weight="600" fill="#15803D" text-anchor="middle">12 units horizontal run</text>
            <text x="317" y="113" font-size="11" font-weight="600" fill="#15803D">1</text>
            <text x="200" y="60" font-size="10.5" fill="#C93B2B">1:4 (Too steep)</text>
            <text x="186" y="106" font-size="10.5" font-weight="600" fill="#15803D">1:12 ADA Safe (4.8°)</text>
          </svg>`
      },
      {
        id: 'gravity-split',
        index: '03',
        title: 'How Tilting Splits Gravity in Two',
        hook: 'Why mg sin θ pulls backward while mg cos θ presses down',
        tag: 'Vector Physics',
        plain:
          'Gravity always pulls straight toward Earth’s center. Relative to the tilted ramp, that single weight arrow splits into a normal part pressing tires into the surface (mg cos θ) and a downhill pull fighting your climb (mg sin θ).',
        analogy:
          'On flat ground (0°), 100% of weight presses down and 0% pulls sideways. Tilt to 30° and half your entire weight pulls backward!',
        liveStat: `Weight ${fmtForce(phys.weight, units)} → ${fmtForce(phys.gravityPull, units)} backward pull + ${fmtForce(phys.normalForce, units)} surface press`,
        equation: 'Downhill Pull = m · g · sin(θ)   |   Surface Load = m · g · cos(θ)',
        demoLabel: 'Test Steep 1:5 Gravity Pull',
        demoPreset: { rise: 0.90, run: 4.50, surface: 'concrete', assistMode: 'manual', direction: 'ascent', autoEffort: true },
        svg: `
          <svg viewBox="0 0 360 155" class="theory-svg" aria-hidden="true">
            <line x1="36" y1="130" x2="312" y2="48" stroke="#8C887F" stroke-width="3" stroke-linecap="round" />
            <circle cx="178" cy="70" r="14" fill="#FFFFFF" stroke="#171614" stroke-width="2" />
            <line x1="178" y1="70" x2="178" y2="128" stroke="#171614" stroke-width="2" stroke-dasharray="3 3" />
            <polygon points="178,136 173,125 183,125" fill="#171614" />
            <line x1="178" y1="70" x2="195" y2="124" stroke="#2E5A88" stroke-width="2.5" />
            <polygon points="197,132 189,122 199,119" fill="#2E5A88" />
            <line x1="178" y1="70" x2="122" y2="87" stroke="#C93B2B" stroke-width="3" />
            <polygon points="113,90 125,92 122,82" fill="#C93B2B" />
            <text x="178" y="149" font-size="10.5" fill="#171614" text-anchor="middle">mg (straight down)</text>
            <text x="206" y="114" font-size="10.5" font-weight="600" fill="#2E5A88">mg cos θ</text>
            <text x="95" y="75" font-size="10.5" font-weight="600" fill="#C93B2B" text-anchor="middle">mg sin θ</text>
          </svg>`
      },
      {
        id: 'rolling-friction',
        index: '04',
        title: 'Concrete vs. Carpet: Rolling Resistance',
        hook: 'Why the ramp surface changes push effort dramatically',
        tag: 'Materials & Friction',
        plain:
          'Even though wheels roll instead of slide, tires and soft surfaces flex slightly at every turn. Indoor carpet absorbs over 3× more energy than brushed concrete—acting like a hidden extra uphill slope.',
        analogy:
          'Riding a bike on smooth asphalt vs. riding through grass: same hill, completely different leg effort.',
        liveStat: `On ${phys.surface.name}: rolling drag adds ${fmtForce(phys.rollingResistance, units)} (μ_r = ${phys.surface.muRoll.toFixed(3)})`,
        equation: 'Rolling Drag = μ_r × m · g · cos(θ)',
        demoLabel: 'Test Indoor Carpet Drag',
        demoPreset: { rise: 0.60, run: 7.20, surface: 'carpet', assistMode: 'manual', direction: 'ascent', autoEffort: true },
        svg: `
          <svg viewBox="0 0 360 155" class="theory-svg" aria-hidden="true">
            <rect x="28" y="58" width="132" height="8" rx="3" fill="#CBD5E1" />
            <circle cx="94" cy="40" r="17" fill="#FFFFFF" stroke="#171614" stroke-width="2" />
            <text x="94" y="88" font-size="10.5" font-weight="600" fill="#0D6E6E" text-anchor="middle">Concrete (μ_r = 0.015)</text>
            <rect x="200" y="56" width="132" height="12" rx="4" fill="#FDE68A" stroke="#D97706" stroke-width="1.2" />
            <ellipse cx="266" cy="42" rx="18" ry="15" fill="#FFFFFF" stroke="#171614" stroke-width="2" />
            <text x="266" y="88" font-size="10.5" font-weight="600" fill="#B45309" text-anchor="middle">Carpet (μ_r = 0.048)</text>
            <text x="180" y="122" font-size="11" fill="#615E57" text-anchor="middle">Surface deformation steals push energy every wheel turn</text>
          </svg>`
      },
      {
        id: 'assist-systems',
        index: '05',
        title: 'Power-Assist Hubs & Pulley Systems',
        hook: 'How mechanical and electric assistance cut human strain',
        tag: 'Assistive Mechanisms',
        plain:
          'When space forces a steeper ramp (like a portable 1:8 van ramp), assistive tech bridges the gap. Power-assist wheel hubs amplify your push electrically; 2:1 or 3:1 pulleys divide cable force by looping rope across sheaves.',
        analogy:
          'Power-assist feels like a silent tailwind pushing with you; a 2:1 pulley works like a crane block cutting weight in half.',
        liveStat:
          phys.mode === 'manual'
            ? `Currently Manual (${fmtForce(phys.humanRequiredForce, units)}). Try Power-Assist or Pulley to cut human effort by 50–70%!`
            : `Assist active: reduces your effort from ${fmtForce(phys.totalRequiredForce, units)} down to ${fmtForce(phys.humanRequiredForce, units)}!`,
        equation: 'Power Assist: F_you = (1 − %) · F_req   |   Pulley: F_you = F_req ÷ MA',
        demoLabel: 'Activate Power-Assist on 1:8 Slope',
        demoPreset: { rise: 0.65, run: 5.20, surface: 'concrete', assistMode: 'power', motorAssistPct: 65, direction: 'ascent', autoEffort: true },
        svg: `
          <svg viewBox="0 0 360 155" class="theory-svg" aria-hidden="true">
            <line x1="28" y1="124" x2="328" y2="58" stroke="#D5CFC3" stroke-width="3" stroke-linecap="round" />
            <circle cx="132" cy="80" r="21" fill="#EEF2FF" stroke="#4338CA" stroke-width="2.5" />
            <circle cx="132" cy="80" r="9" fill="#4338CA" />
            <path d="M 102 62 A 34 34 0 0 1 160 58" fill="none" stroke="#4338CA" stroke-width="2.5" stroke-dasharray="4 3" />
            <line x1="155" y1="75" x2="220" y2="61" stroke="#4338CA" stroke-width="3" />
            <polygon points="228,59 216,56 218,66" fill="#4338CA" />
            <line x1="229" y1="59" x2="275" y2="49" stroke="#0D6E6E" stroke-width="3" />
            <polygon points="283,47 271,44 273,54" fill="#0D6E6E" />
            <text x="190" y="45" font-size="10.5" font-weight="600" fill="#4338CA" text-anchor="middle">Motor Boost</text>
            <text x="275" y="76" font-size="10.5" font-weight="600" fill="#0D6E6E" text-anchor="middle">Light Human Push</text>
          </svg>`
      },
      {
        id: 'descent-stability',
        index: '06',
        title: 'Going Down & Tip-Back Stability',
        hook: 'Why braking downhill and leaning forward uphill matter',
        tag: 'Safety & Balance',
        plain:
          'On descent, gravity switches sides to speed you up while friction tries to hold you back—meaning slippery wet wood lowers safe braking grip. Meanwhile on very steep climbs, your center of mass can shift behind the rear axle, causing a backward tip.',
        analogy:
          'Leaning slightly forward climbing stairs—and using slow controlled braking walking downhill—keeps balance centered between your wheels.',
        liveStat: `Front caster carries ${fmtForce(phys.frontWheelLoad, units)} · Braking needed downhill: ${fmtForce(Math.max(0, phys.gravityPull - phys.rollingResistance), units)}`,
        equation: 'Descent Brake = Gravity − Friction  |  Tipping when Front Load → 0',
        demoLabel: 'Simulate Controlled Descent',
        demoPreset: { rise: 0.60, run: 5.40, surface: 'wet_wood', assistMode: 'manual', direction: 'descent', autoEffort: true },
        svg: `
          <svg viewBox="0 0 360 155" class="theory-svg" aria-hidden="true">
            <line x1="42" y1="46" x2="318" y2="124" stroke="#D5CFC3" stroke-width="3" stroke-linecap="round" />
            <circle cx="164" cy="60" r="14" fill="#FFFFFF" stroke="#171614" stroke-width="2" />
            <circle cx="197" cy="79" r="5" fill="#FFFFFF" stroke="#171614" stroke-width="2" />
            <line x1="177" y1="44" x2="177" y2="85" stroke="#B45309" stroke-width="2" stroke-dasharray="3 3" />
            <line x1="164" y1="54" x2="112" y2="39" stroke="#0D6E6E" stroke-width="3" />
            <polygon points="104,37 116,35 113,45" fill="#0D6E6E" />
            <line x1="164" y1="66" x2="220" y2="82" stroke="#C93B2B" stroke-width="3" />
            <polygon points="228,84 217,76 214,86" fill="#C93B2B" />
            <text x="108" y="27" font-size="10.5" font-weight="600" fill="#0D6E6E" text-anchor="middle">Brake restraint</text>
            <text x="262" y="77" font-size="10.5" font-weight="600" fill="#C93B2B" text-anchor="middle">Gravity pull</text>
            <text x="180" y="142" font-size="10.5" fill="#615E57" text-anchor="middle">Keep Center of Mass inside the wheelbase</text>
          </svg>`
      }
    ];
  }

  const exported = {
    fmtForce,
    fmtLen,
    fmtMass,
    fmtWork,
    getTermCard,
    getCanvasHotspotCard,
    getTheoryTopics
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  }
  global.RampTheory = exported;
})(typeof globalThis !== 'undefined' ? globalThis : window);
