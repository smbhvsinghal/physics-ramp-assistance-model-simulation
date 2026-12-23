(function (global) {
  'use strict';

  const GRAVITY = 9.81; // m/s^2
  const WHEEL_RADIUS = 0.30; // m (standard 24-inch rear drive wheel)
  const WHEELBASE = 0.44; // m (distance from rear axle to front caster contact)
  const COM_HEIGHT = 0.56; // m perpendicular to ramp surface
  const COM_FROM_REAR = 0.17; // m forward of rear axle along ramp

  const SURFACES = {
    concrete: {
      id: 'concrete',
      name: 'Smooth Concrete',
      muRoll: 0.015,
      muTraction: 0.80,
      note: 'Standard brushed sidewalk concrete. Low rolling drag and dependable tire grip.'
    },
    aluminum: {
      id: 'aluminum',
      name: 'Grip Aluminum',
      muRoll: 0.024,
      muTraction: 0.92,
      note: 'Textured portable or modular ramp. High grip ribs add slight rolling resistance.'
    },
    carpet: {
      id: 'carpet',
      name: 'Indoor Carpet',
      muRoll: 0.048,
      muTraction: 0.70,
      note: 'Soft carpet absorbs wheel energy, more than tripling rolling resistance compared to concrete.'
    },
    wet_wood: {
      id: 'wet_wood',
      name: 'Wet Wood Deck',
      muRoll: 0.028,
      muTraction: 0.34,
      note: 'Damp timber reduces tire traction significantly—steep slopes become slip hazards.'
    }
  };

  const SLOPE_PRESETS = [
    { id: 'gentle', label: '1:20 Gentle', ratio: 20, desc: 'Effortless commercial & residential access' },
    { id: 'ada', label: '1:12 ADA Max', ratio: 12, desc: 'Maximum slope for independent manual use' },
    { id: 'steep', label: '1:8 Steep', ratio: 8, desc: 'Requires caregiver push or power-assist' },
    { id: 'hazard', label: '1:5 Very Steep', ratio: 5, desc: 'Unsafe for unassisted chairs; high tip/rollback risk' }
  ];

  const ASSIST_MODES = {
    manual: {
      id: 'manual',
      name: 'Manual Push',
      short: 'Human force only'
    },
    power: {
      id: 'power',
      name: 'Power-Assist Wheels',
      short: 'Hub motor boost'
    },
    pulley: {
      id: 'pulley',
      name: 'Pulley Assist',
      short: 'Cable mechanical advantage'
    }
  };

  function clamp(val, min, max) {
    return Math.min(max, Math.max(min, val));
  }

  /**
   * Formats a human-relatable force intuition label.
   */
  function describeEffortFeel(forceN, units) {
    const absF = Math.abs(forceN);
    const kgEquiv = absF / GRAVITY;
    const massDisplay =
      units === 'imperial'
        ? `${(kgEquiv * 2.20462).toFixed(1)} lb`
        : `${kgEquiv.toFixed(1)} kg`;
    if (absF < 15) {
      return {
        tier: 'effortless',
        short: 'Nearly effortless',
        detail: 'Lighter than pushing an empty stroller'
      };
    }
    if (absF < 65) {
      return {
        tier: 'light',
        short: `Light (~${massDisplay} push)`,
        detail: 'Similar to pushing a lightly loaded shopping cart'
      };
    }
    if (absF < 130) {
      return {
        tier: 'moderate',
        short: `Manageable (~${massDisplay} push)`,
        detail: 'Within typical independent manual propulsion range'
      };
    }
    if (absF < 220) {
      return {
        tier: 'heavy',
        short: `Strenuous (~${massDisplay} push)`,
        detail: 'Fatiguing solo; helper push or motor assist recommended'
      };
    }
    return {
      tier: 'extreme',
      short: `Very heavy (~${massDisplay} push)`,
      detail: 'Exceeds safe ergonomic push limits without mechanical help'
    };
  }

  /**
   * Computes complete static, mechanical-advantage, stability, and assistance metrics.
   */
  function computePhysicsState(rawParams) {
    const rise = clamp(Number(rawParams.rise) || 0.60, 0.15, 1.40);
    const run = clamp(Number(rawParams.run) || 5.40, 1.20, 10.00);
    const mass = clamp(Number(rawParams.mass) || 90, 45, 160);
    const surfaceKey = SURFACES[rawParams.surface] ? rawParams.surface : 'concrete';
    const surface = SURFACES[surfaceKey];
    const mode = ASSIST_MODES[rawParams.assistMode] ? rawParams.assistMode : 'manual';
    const direction = ['ascent', 'hold', 'descent'].includes(rawParams.direction)
      ? rawParams.direction
      : 'ascent';

    const motorAssistPct = clamp(
      rawParams.motorAssistPct === undefined ? 65 : Number(rawParams.motorAssistPct),
      10,
      85
    );
    const pulleyMA = [1, 2, 3].includes(Number(rawParams.pulleyMA)) ? Number(rawParams.pulleyMA) : 2;

    // Geometry
    const length = Math.hypot(rise, run);
    const thetaRad = Math.atan2(rise, run);
    const thetaDeg = (thetaRad * 180) / Math.PI;
    const slopeRatio = run / rise; // 1 : slopeRatio
    const gradePct = (rise / run) * 100;

    // Fundamental Forces
    const weight = mass * GRAVITY;
    const normalForce = weight * Math.cos(thetaRad);
    const gravityPull = weight * Math.sin(thetaRad);
    const rollingResistance = surface.muRoll * normalForce;

    // Required total ramp-parallel assist/restraint force depending on task
    let totalRequiredForce = 0;
    if (direction === 'ascent') {
      totalRequiredForce = gravityPull + rollingResistance;
    } else if (direction === 'hold') {
      // Minimum uphill force needed so gravity doesn't overcome rolling friction
      totalRequiredForce = Math.max(0, gravityPull - rollingResistance);
    } else {
      // Controlled descent: braking force required to prevent accelerating downhill
      totalRequiredForce = Math.max(0, gravityPull - rollingResistance);
    }

    // Assistance split
    let humanRequiredForce = totalRequiredForce;
    let assistContribution = 0;
    let pulleyEfficiency = 1;
    let cablePullLength = length;
    let motorPowerWatts = 0;
    const designSpeed = 0.80; // m/s comfortable ramp speed

    if (mode === 'power') {
      // Hub motor supplies up to motorAssistPct of required uphill/braking effort, capped at 320 N
      const desiredAssist = totalRequiredForce * (motorAssistPct / 100);
      assistContribution = Math.min(desiredAssist, 320);
      humanRequiredForce = Math.max(0, totalRequiredForce - assistContribution);
      motorPowerWatts = assistContribution * designSpeed;
    } else if (mode === 'pulley') {
      // Realistic block efficiency decreases slightly with more sheaves
      pulleyEfficiency = pulleyMA === 1 ? 0.97 : pulleyMA === 2 ? 0.93 : 0.89;
      humanRequiredForce = totalRequiredForce / (pulleyMA * pulleyEfficiency);
      assistContribution = Math.max(0, totalRequiredForce - humanRequiredForce);
      cablePullLength = length * pulleyMA;
    }

    // Mechanical Advantage
    const idealRampMA = length / rise; // L / h = 1 / sin(theta)
    const rampOnlyReq = Math.max(1e-6, gravityPull + rollingResistance);
    const actualRampMA = weight / rampOnlyReq;
    const effectiveSystemMA =
      humanRequiredForce > 0.5 ? weight / humanRequiredForce : 999;

    // Energy / Work comparison for ascent
    const verticalWorkJ = weight * rise; // mgh
    const frictionWorkJ = rollingResistance * length;
    const totalRampWorkJ = verticalWorkJ + frictionWorkJ;

    // Wheel normal load & tip-back stability check (quasi-static at equilibrium)
    // Torque balance around rear axle contact point along ramp:
    // N_front * WHEELBASE = W*cos(theta)*COM_FROM_REAR - W*sin(theta)*COM_HEIGHT
    // Note: if pushed via rear handle or braking, horizontal effort through axle/handle slightly affects distribution;
    // using gravitational tipping threshold cleanly illustrates center-of-mass geometry:
    const frontWheelLoad =
      (normalForce * COM_FROM_REAR - gravityPull * COM_HEIGHT) / WHEELBASE;
    const rearWheelLoad = normalForce - frontWheelLoad;
    const isTippingRisk = frontWheelLoad <= 0.05 * normalForce;
    const tipAngleDeg = (Math.atan2(COM_FROM_REAR, COM_HEIGHT) * 180) / Math.PI;

    // Traction check: needed parallel grip vs available mu_s * N
    const maxTractionForce = surface.muTraction * normalForce;
    const tractionRatio = maxTractionForce > 0 ? totalRequiredForce / maxTractionForce : 999;
    const isSlippingRisk = tractionRatio > 0.85;

    // Safety & ADA Tier
    let safetyTier = 'safe';
    let safetyLabel = 'ADA Accessible (Independent)';
    let safetyDetail = 'Gentle slope (1:12 or flatter). Meets ADA guidelines for solo manual propulsion.';

    if (slopeRatio < 6 || isTippingRisk) {
      safetyTier = 'danger';
      safetyLabel = isTippingRisk ? 'Tip-Back Hazard' : 'Steep Hazard (> 1:6)';
      safetyDetail = isTippingRisk
        ? 'Center of mass has shifted behind the rear axle—high risk of tipping backward!'
        : 'Extremely steep slope. Unassisted wheelchairs face runaway rollback and tipping risks.';
    } else if (slopeRatio < 11.95) {
      safetyTier = 'caution';
      safetyLabel = slopeRatio >= 8 ? 'Steep — Assistance Advised' : 'Very Steep — Caregiver/Motor Needed';
      safetyDetail =
        'Steeper than ADA 1:12 standard. Difficult for independent manual users; caregiver or power-assist strongly advised.';
    }

    if (isSlippingRisk && safetyTier === 'safe') {
      safetyTier = 'caution';
      safetyLabel = 'Low Surface Traction';
      safetyDetail = 'Wet or slick surface limits wheel grip under braking or heavy push.';
    }

    const isAutoEffort = rawParams.autoEffort !== false;
    const appliedHumanForce =
      !isAutoEffort && rawParams.appliedForce !== undefined
        ? clamp(Number(rawParams.appliedForce), 0, 500)
        : humanRequiredForce;

    // Convert user's applied human force into total ramp-parallel assist force
    let totalAppliedRampForce = appliedHumanForce;
    if (mode === 'power') {
      if (!isAutoEffort) {
        // Motor amplifies or supplements up to assist ratio while human pushes
        const motorBoost = Math.min(totalRequiredForce * (motorAssistPct / 100), 320);
        totalAppliedRampForce = appliedHumanForce + motorBoost;
      } else {
        totalAppliedRampForce = appliedHumanForce + assistContribution;
      }
    } else if (mode === 'pulley') {
      totalAppliedRampForce = appliedHumanForce * pulleyMA * pulleyEfficiency;
    }

    // Net force diagnostics for static/dynamic status
    let netForceAlongRamp = 0; // + uphill, - downhill
    if (direction === 'ascent') {
      // Trying to go uphill: gravity pulls down, friction opposes motion (down if moving up)
      if (totalAppliedRampForce > gravityPull + rollingResistance + 0.5) {
        netForceAlongRamp = totalAppliedRampForce - (gravityPull + rollingResistance);
      } else if (totalAppliedRampForce < gravityPull - rollingResistance - 0.5) {
        netForceAlongRamp = totalAppliedRampForce - (gravityPull - rollingResistance); // negative = rolls back
      } else {
        netForceAlongRamp = 0; // Held steady by rolling/static resistance
      }
    } else if (direction === 'hold') {
      if (totalAppliedRampForce > gravityPull + rollingResistance + 0.5) {
        netForceAlongRamp = totalAppliedRampForce - (gravityPull + rollingResistance);
      } else if (totalAppliedRampForce < gravityPull - rollingResistance - 0.5) {
        netForceAlongRamp = totalAppliedRampForce - (gravityPull - rollingResistance);
      } else {
        netForceAlongRamp = 0;
      }
    } else {
      // Controlled descent: user applies braking uphill (+), gravity pulls downhill (-).
      // Positive net means brake stops chair; negative net means accelerating downhill.
      const downhillDrive = Math.max(0, gravityPull - rollingResistance);
      netForceAlongRamp = totalAppliedRampForce - downhillDrive;
    }

    const units = rawParams.units === 'imperial' ? 'imperial' : 'metric';
    const effortFeel = describeEffortFeel(humanRequiredForce, units);

    return {
      rise,
      run,
      length,
      mass,
      surfaceKey,
      surface,
      mode,
      direction,
      motorAssistPct,
      pulleyMA,
      pulleyEfficiency,
      cablePullLength,
      motorPowerWatts,
      thetaRad,
      thetaDeg,
      slopeRatio,
      gradePct,
      weight,
      normalForce,
      gravityPull,
      rollingResistance,
      totalRequiredForce,
      humanRequiredForce,
      assistContribution,
      isAutoEffort,
      appliedHumanForce,
      totalAppliedRampForce,
      netForceAlongRamp,
      idealRampMA,
      actualRampMA,
      effectiveSystemMA,
      verticalWorkJ,
      frictionWorkJ,
      totalRampWorkJ,
      frontWheelLoad: Math.max(0, frontWheelLoad),
      rearWheelLoad,
      isTippingRisk,
      tipAngleDeg,
      maxTractionForce,
      tractionRatio,
      isSlippingRisk,
      safetyTier,
      safetyLabel,
      safetyDetail,
      effortFeel
    };
  }

  /**
   * Advances wheelchair motion along the ramp [0, length] in meters.
   */
  function stepDynamics(dyn, phys, dt) {
    const clampedDt = Math.min(dt, 0.05);
    let { posMeters, vel, wheelAngle, playing } = dyn;

    if (!playing) {
      return dyn;
    }

    let accel = 0;
    const m = phys.mass;
    const fApp = phys.totalAppliedRampForce;
    const fGrav = phys.gravityPull;
    const fFric = phys.rollingResistance;

    if (phys.direction === 'ascent') {
      if (phys.isAutoEffort) {
        // Cruise smoothly uphill at 0.85 m/s
        const targetVel = 0.85;
        vel += (targetVel - vel) * Math.min(1, clampedDt * 6);
      } else {
        // Real Newtonian test with user's custom effort slider
        if (Math.abs(vel) < 0.02) {
          if (fApp > fGrav + fFric + 0.5) {
            accel = (fApp - fGrav - fFric) / m;
          } else if (fApp < fGrav - fFric - 0.5) {
            accel = (fApp - fGrav + fFric) / m; // rolls downhill
          } else {
            vel = 0;
            accel = 0;
          }
        } else {
          const fricDir = vel > 0 ? -fFric : fFric;
          accel = (fApp - fGrav + fricDir) / m;
        }
        vel += accel * clampedDt;
        vel = clamp(vel, -2.5, 2.0);
      }
    } else if (phys.direction === 'descent') {
      if (phys.isAutoEffort) {
        // Controlled safe descent downhill at -0.75 m/s
        const targetVel = -0.75;
        vel += (targetVel - vel) * Math.min(1, clampedDt * 6);
      } else {
        // Braking force fApp acts uphill (+); gravity pulls downhill (-)
        // Friction opposes downhill motion (+)
        const downhillNet = -(fGrav - fFric - fApp);
        if (downhillNet < 0) {
          accel = downhillNet / m;
          vel += accel * clampedDt;
          vel = clamp(vel, -3.5, 0);
        } else {
          // Brakes are stronger than gravity, slow smoothly to stop
          vel += (0 - vel) * Math.min(1, clampedDt * 8);
          if (Math.abs(vel) < 0.01) vel = 0;
        }
      }
    } else {
      // Hold steady
      if (phys.isAutoEffort) {
        vel += (0 - vel) * Math.min(1, clampedDt * 10);
        if (Math.abs(vel) < 0.005) vel = 0;
      } else {
        if (fApp > fGrav + fFric + 0.5) {
          accel = (fApp - fGrav - fFric) / m;
        } else if (fApp < fGrav - fFric - 0.5) {
          accel = (fApp - fGrav + fFric) / m;
        } else {
          accel = 0;
          vel *= 0.85;
        }
        vel += accel * clampedDt;
        vel = clamp(vel, -2.5, 2.0);
      }
    }

    const prevPos = posMeters;
    posMeters += vel * clampedDt;

    const minPos = 0.28;
    const maxPos = Math.max(0.55, phys.length - 0.62);

    if (posMeters >= maxPos) {
      posMeters = maxPos;
      vel = 0;
      playing = false;
    } else if (posMeters <= minPos) {
      posMeters = minPos;
      vel = 0;
      playing = false;
    }

    const ds = posMeters - prevPos;
    wheelAngle += ds / WHEEL_RADIUS;

    return {
      posMeters,
      vel,
      accel,
      wheelAngle,
      playing
    };
  }

  const exported = {
    GRAVITY,
    WHEEL_RADIUS,
    SURFACES,
    SLOPE_PRESETS,
    ASSIST_MODES,
    computePhysicsState,
    stepDynamics,
    describeEffortFeel
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  }
  global.RampPhysics = exported;
})(typeof globalThis !== 'undefined' ? globalThis : window);
