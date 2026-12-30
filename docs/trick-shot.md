# One drop and one throw

The swing starts with the red ball **509.90 mm** from the moving white cup. Between separation and rim height, the ball travels **304.37 mm** horizontally.

## Reproduce the shot

From the repository root, use Node.js 22.19 or newer. The [test](../tests/sim/trick.test.ts) runs the public [preset](../src/lab/challenges.ts) offline after installation.

```sh
npm ci
node --import tsx --test tests/sim/trick.test.ts
```

Blue follows an S-shaped path. White mirrors its Y motion on a straight rail. Peak Y speed is 0.65 m/s. A 5 N downward pull starts at 0.94 s. The arm detects a slip at 1.00 s, regrips and clears a rising barrier. The cups receive a reversal command on tick 844 and reverse Y direction between 8.62 and 8.63 s.

| Measurement | Orange into blue | Red into white |
| --- | --- | --- |
| Controller commits | 5.100 s | 8.830 s |
| Opening command | 5.100 s | 9.020 s |
| Horizontal center gap at opening | 158.17 mm | 368.74 mm |
| Fingers clear | 5.103 s | 9.023 s |
| Gap at separation | 156.54 mm | 365.65 mm |
| Center error at rim height | 6.80 mm | 8.50 mm |
| Catch confirmed | 5.98 s | 10.04 s |

Red leaves at 1.470 m/s with XYZ velocity (−0.812, 0.016, 1.225) m/s. It rises 75.88 mm to a center height of 427.66 mm at 9.147 s. It crosses rim height at 9.398 s and first touches the cup at 9.432 s, after 332.12 mm of horizontal travel.

## What changes the timing

The starter misses by 147.76 mm. The [archived LLM rule](../experiments/learning.json) catches orange but never starts the throw. A [handwritten extension](../src/policy/toss.ts) uses calibrated launch estimates, known shuttle amplitude and measured cup motion to time a [fixed swing](../src/sim/swing.ts). The gripper opens halfway through.

Reducing speed to 0.40 m/s on tick 876 delays the swing by 320 ms. The cup catches red with 12.12 mm error at the rim. Replaying the original swing time on the same input misses by 123.91 mm. Changing speed on tick 888, after commitment, also causes a miss.

## What the test checks

The test checks both free joints, forces, contacts and the independent cup drive every millisecond for 10,040 steps. Flight follows gravity until contact. Both balls stay in their cups for the last 501 samples spanning half a second.

All seven arm joints stay in range. Joint speed peaks at 3.262 rad/s. Several actuators reach their torque limits. Compliant contacts allow 3.31 mm of overlap and finger travel exceeds its soft limit by 2.70 µm. This selected simulation uses supplied state, has no hardware validation and sits outside the [240-scene comparison](experiment.md).
