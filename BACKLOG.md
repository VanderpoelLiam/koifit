# KoiFit backlog

Add comments under any item. Delete what you don't want.

## Easy fixes, do first

- [ ] **6. Show when to increase weight.** Lost when history replaced the "Last time" panel, along with last session's notes.
- [ ] **12. Rename Koifit to KoiFit.**

## Bigger, later

- [ ] **1. Fix the rest timer.** The beep never plays because its audio is never set up. The background timer never starts because the service worker only covers `/assets/`. Reliable iPhone alerts probably also need push notifications from the server.
  - Liam: I think this is hard, I want to do easy fixes first.
- [ ] **5. Back up workout data.** No backup found in nix-config.
- [ ] **7. Combine heavy and back-off sets in history**, including notes.
- [ ] **8. Edit exercise descriptions in the app**, also mid-workout.
- [ ] **9. Reorder exercises permanently in the app**, also mid-workout. Could cover sets, reps and rest too.
- [ ] **10. Record machine and settings per slot.**
- [ ] **11. Warmups at the start of upper and lower days.** McGill big 3 twice a week with timers, leg day warmup, calf stretch.

## Program changes

Changes to `seed.sql` don't reach an existing database, so these need 8 and 9 or manual database edits.

- [ ] **13. Squats and Romanian deadlifts: 2 sets of 8-12.**
- [ ] **14. Roman chair / back extension:** 1 min rest, no warmup, no dropset, add GHD machine.
  - Question: same exercise? Added weight or holds?
- [ ] **15. Dumbbell cable curl: BRA and EUR versions.**
- [ ] **16. Upper 1 overhead triceps: default to BRA.**
  - Question: it's in Lower 1 in the seed. Did you mean Lower 1, or add it to Upper 1?
- [ ] **17. New exercises:** dumbbell rows, Y raises, ab spoon stirring, leg extensions on a ball.
- [ ] **18. Descriptions:**
  - Triceps pressdown: close to body, 90°.
  - Triceps extension: tuck chin back towards the wall, decrease weight if you feel it in your neck.
  - Romanian deadlift: lower until your back is no longer straight, push from the lower body, activate abs, tuck chin. Keep the weight until 2x12 is easy.

## Last, once the rest is done

- [ ] **21. Hunt for edge cases.** Use the app the way you would in the gym and add what breaks to this list.
  - Skip an exercise, or stop halfway through one
  - Swap an exercise after logging sets
  - Reload or close the app mid-workout
  - Lose signal while logging
  - Lock the phone during a rest
  - Change or clear a set after ticking it
  - Start another day with a workout unfinished

## Done

- [x] Swap exercises for one session, with separate history
- [x] BRA and EUR versions of both triceps exercises
- [x] Highlight the next workout day
- [x] Stop git pull overwriting workout data
- [x] **2. Don't start the timer after the last set**
- [x] **3. Block marking a set done with weight or reps blank**
- [x] **19. Keep last weights after skipping an exercise**
- [x] **4. Added sets copy weight and reps from the set above**
- [x] **20. Keep a tick made right after typing**
