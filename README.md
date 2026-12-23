# Physics Ramp Assistance Model Simulation

An interactive, minimal physics simulation exploring wheelchair ramp geometry, rolling resistance, ADA `1:12` slope standards, and assistive mechanisms (manual push, power-assist wheel hubs, and mechanical-advantage pulleys).

## Features
- **Direct Canvas Interaction**: Drag the ramp landing edge to change step height, drag the bottom toe to adjust ramp length, or drag the wheelchair along the slope.
- **Hover-to-Learn Theory**: Hover over any force arrow, angle arc, dimension label, or dotted term in the interface to reveal a plain-English explanation, everyday analogy, and live calculation.
- **Assistance & Motion Modes**: Compare **Manual Push**, **Power-Assist Wheels**, and **1:1 / 2:1 / 3:1 Pulleys** across ascending, holding, and controlled descent scenarios, or test custom effort levels to observe real rollback and acceleration.
- **Metric & Imperial Units**: Instant conversion across `N`/`lbf`, `m`/`ft·in`, and `kg`/`lb`.

## Run Locally
Open `index.html` directly in any modern browser, or start a local static server:

```bash
python3 -m http.server 8765
```

## Verification
Run the physics unit tests on macOS with JavaScriptCore:

```bash
/System/Library/Frameworks/JavaScriptCore.framework/Versions/A/Helpers/jsc test_physics.js
```

## Live Demo
https://smbhvsinghal.github.io/physics-ramp-assistance-model-simulation/

## Contributors
- **Sambhav Singhal** ([@smbhvsinghal](https://github.com/smbhvsinghal))
- **Vanshika Sharma** ([@vnshiksharma](https://github.com/vnshiksharma))
