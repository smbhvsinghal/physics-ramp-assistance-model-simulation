load('/Users/smbhvsinghal/.gemini/antigravity/scratch/wheelchair-ramp-assistance/physics.js');

function assertClose(actual, expected, tol, msg) {
  if (Math.abs(actual - expected) > tol) {
    throw new Error(`${msg}: expected ${expected} ± ${tol}, got ${actual}`);
  }
}

function assert(cond, msg) {
  if (!cond) {
    throw new Error(`Assertion failed: ${msg}`);
  }
}

// 1. ADA 1:12 Standard on Smooth Concrete (90 kg)
const ada = RampPhysics.computePhysicsState({
  rise: 0.60,
  run: 7.20,
  mass: 90,
  surface: 'concrete',
  assistMode: 'manual',
  direction: 'ascent'
});

assertClose(ada.slopeRatio, 12.0, 0.001, 'ADA slope ratio');
assertClose(ada.gradePct, 8.333, 0.01, 'ADA grade %');
assertClose(ada.thetaDeg, 4.7636, 0.01, 'ADA angle deg');
assert(ada.safetyTier === 'safe', 'ADA 1:12 concrete should be safe');

// Expected gravity pull: 90 * 9.81 * sin(atan(1/12)) ≈ 73.32 N
// Expected rolling resistance: 0.015 * 90 * 9.81 * cos(atan(1/12)) ≈ 13.20 N
assertClose(ada.gravityPull, 73.32, 0.25, 'ADA gravity pull');
assertClose(ada.rollingResistance, 13.20, 0.15, 'ADA rolling resistance');
assertClose(ada.totalRequiredForce, 86.52, 0.35, 'ADA total push force');
assertClose(ada.idealRampMA, 12.0416, 0.01, 'ADA ideal mechanical advantage');

// 2. Power-Assist 65% reduces human push by 65%
const power = RampPhysics.computePhysicsState({
  rise: 0.60,
  run: 4.80, // 1:8 steep
  mass: 90,
  surface: 'concrete',
  assistMode: 'power',
  motorAssistPct: 65,
  direction: 'ascent'
});

assert(power.safetyTier === 'caution', '1:8 ramp should be caution tier');
assertClose(power.assistContribution, power.totalRequiredForce * 0.65, 0.2, 'Power assist 65%');
assertClose(power.humanRequiredForce, power.totalRequiredForce * 0.35, 0.2, 'Human remaining 35%');
assert(power.motorPowerWatts > 0, 'Motor power should be positive');

// 3. Pulley 2:1 cuts human pull force roughly in half (divided by 2 * 0.93) and doubles cable length
const pulley = RampPhysics.computePhysicsState({
  rise: 0.60,
  run: 4.80,
  mass: 90,
  surface: 'concrete',
  assistMode: 'pulley',
  pulleyMA: 2,
  direction: 'ascent'
});

assertClose(pulley.humanRequiredForce, pulley.totalRequiredForce / (2 * 0.93), 0.1, 'Pulley 2:1 effort');
assertClose(pulley.cablePullLength, pulley.length * 2, 0.001, 'Pulley 2:1 cable length');

// 4. Descent on flat carpet with high rolling friction needs 0 braking
const gentleCarpet = RampPhysics.computePhysicsState({
  rise: 0.20,
  run: 8.00, // 1:40 (tan = 0.025 < muRoll = 0.048)
  mass: 90,
  surface: 'carpet',
  assistMode: 'manual',
  direction: 'descent'
});
assertClose(gentleCarpet.totalRequiredForce, 0, 0.001, 'Gentle carpet self-stops on descent');

// 5. Extreme slope causes tip-back hazard
const extreme = RampPhysics.computePhysicsState({
  rise: 1.20,
  run: 2.00, // ~31 degrees
  mass: 90,
  surface: 'concrete',
  assistMode: 'manual',
  direction: 'ascent'
});
assert(extreme.isTippingRisk, '31 deg slope should trigger tip-back hazard');
assert(extreme.safetyTier === 'danger', 'Extreme slope must be danger tier');

// 6. Dynamics test: insufficient effort rolls wheelchair backward
const weakTest = RampPhysics.computePhysicsState({
  rise: 0.60,
  run: 4.00,
  mass: 90,
  surface: 'concrete',
  assistMode: 'manual',
  direction: 'ascent',
  autoEffort: false,
  appliedForce: 20 // Way below ~130 N needed
});
assert(weakTest.netForceAlongRamp < 0, 'Insufficient push should produce negative net force (rollback)');

let dyn = { posMeters: 2.0, vel: 0, accel: 0, wheelAngle: 0, playing: true };
for (let i = 0; i < 10; i++) {
  dyn = RampPhysics.stepDynamics(dyn, weakTest, 0.02);
}
assert(dyn.posMeters < 2.0 && dyn.vel < 0, 'Chair should roll downhill when effort is too low');

print('ALL PHYSICS TESTS PASSED');
