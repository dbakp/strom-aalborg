# How the car drives

Goal: as good as Need for Speed Underground 2 on a PC (grip first, arcade). One model for races (js/sim.js) and free drive (js/roamsim.js); the numbers and the maths are in js/tilt.js. Vehicles differ by their stats only. Measured by `node test/nfs.mjs` (add a folder to measure another version).

The site https://nfsu2.xyz could not be opened from the build machine. The targets come from a written description, not from measuring that game.

| | target | before (9a0d25d) | now |
|---|---|---|---|
| Key or held side to full lock, and back | 0.25 to 0.35 s, 0.15 to 0.2 s | 0.43 and 0.33 s (Raw), 0.37 and 0.37 s (free); Easy and Sporty gave no lock at all, the key set an angle to the street | 0.28 and 0.17 s everywhere |
| Tilt: dead zone, full lock, exponent | 1.5 to 2, 28 to 32 degrees, 1.5 to 1.8 | 0.9, 32 to 35, 1.25 to 1.55 | 1.75, 30.4 to 31.4, 1.56 to 1.72 |
| Full lock at 200 km/h | a lane change, no spin | 26 deg/s Easy, 43 Raw, 57 Sporty, 32 free | 22 deg/s everywhere |
| Step steer, 60% of the turn | under 0.15 s | 0.18 to 0.23 s | 0.12 to 0.13 s |
| Swing past it, and after letting go | under 8% | 0% | 0% |
| The front starts to wash wide at | 1.1 to 1.25 g | never; full lock 2.5 g Easy, 4.2 Raw, 5.5 Sporty, 3.1 free | 1.15 to 1.23 g by car |
| Full lock | washes wide, squeals, scrubs | no wash, no squeal | 2.0 to 2.1 g, squeal, 0.6 m/s2 |
| Lifting the gas in a bend | a little tighter | the car only slowed | nose goes in, 12% with the speed that is lost |
| Handbrake: rear out | about 0.2 s | 0.16 to 0.19 s | 0.15 to 0.16 s |
| Handbrake: 90 degrees at 100 km/h | loses 15 to 25% | 19 to 20%, free 13 to 14% | 18% in 1.7 s |
| Let go and steer against it | straight in under 0.6 s | 0.68 to 0.92 s | 0.41 to 0.43 s |
| 100 to 0 km/h | 2.4 to 2.8 s | 2.84 s, free with keys 1.69 s | 2.65 s |
| Braking in a bend | nose goes in | 6 to 7% more turn | 13% more |
| Gear changes | felt | none | 4, each a short gap, the note drops |
| Boost at 120 km/h | surge at once | 9.9 to 16.4 m/s2 | 9.9 to 19.8 m/s2 |
| Camera: view wider at speed | 10 to 14 degrees | 10.6 in races, 14 in free drive | 12.5 |
| Camera: height, distance | lower, closer | 1.95 m, 5.7 m | 1.68 m, 5.2 m |
| Camera: follows a turn | 0.12 to 0.2 s late | 0.06 s in races, 0.14 s in free drive | 0.15 s |
| Wall at 10, 15, 20 degrees | keeps 55 to 75% | 70, 60, 50% Raw; 77, 52, 30% free | 72, 65, 59% |

## Chosen on purpose
- The tyres are not cut off at 1.2 g. Up to there the car follows the wheel exactly. Past it, every further bit of wheel gives less and less turn, up to 2.1 g at full lock. A hard stop at 1.2 g would make laps 9 to 13% slower still, on streets that are 6 to 12 m wide with corners of 12 to 15 m radius. The numbers: STEER.limit, give, more in js/tilt.js.
- A bend costs at most about 3% of the speed with the foot down, and never gives any (test/bendspeed.mjs, test/bends.mjs).
- Steering help Easy turns the same wheel as Raw. It only adds wheel when he has begun to follow the street, and holds the street's curve when the hands have been level for half a second. It no longer turns the nose back along the street, and a tilt is no longer an angle to the street that stops the turn by itself. Those two were the "self corrections".
- Brake only brakes, also in a bend. The slide has its own button (Drift), which brakes when the wheel is straight. A finger anywhere on a tilted phone is the brake.
- A drift event keeps its own rules (a tap latches the slide, the motor pushes more).
- Free drive has 10% more top speed with Boost, races 17%: the town has to load in time.

- With Easy a beginner touches walls more than before when he does not brake; a driver who brakes before the bend hardly touches any (test/bends.mjs).
- Brake (13 m/s2) is also what the rivals have; they had 17.5.

## Laps, rivals, medals
Every car holds less sideways than before, so a lap takes 17 to 30% longer. Gold on Easy: harbour 123 to 144 s, bridge 66.5 to 79, oldtown 99 to 116, hills 101.5 to 122.5, vestby 100 to 133, ostby 136 to 170.5 (test/goals.mjs: the same hands, as hard to win as before). Rivals refitted (test/fairfit.mjs, then the lowest level a little slower). test/fair.mjs on Easy: a beginner comes in 2.2 on average, 0.3 s ahead of the best rival over all tracks (bridge is the hardest: 4.7), an average driver wins everywhere by 2.1 s.
Records and ghosts driven with the old car stay saved and are out of reach now.

## Done
All steps are done. To measure again: nfs, bends, bendspeed, steer, steady, freesteady, brake, easy (FHELP=1), drive, fair without a browser; pedals, horizon, freetouch, hudbox, hold, title with one.
