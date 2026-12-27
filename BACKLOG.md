# KoiFit backlog

Add comments under any item. Delete what you don't want.

## Bigger, later

- [ ] **1. Fix the rest timer.** The beep never plays because its audio is never set up. The background timer never starts because the service worker only covers `/assets/`. Reliable iPhone alerts probably also need push notifications from the server.
  - Liam: I think this is hard, I want to do easy fixes first.
- [ ] **11. Warmups at the start of upper and lower days.** McGill big 3 twice a week with timers, leg day warmup, calf stretch.
  - Ab spoon stirring (from 17) would fit here.

## Last, once the rest is done

- [ ] **21. Hunt for edge cases.** Use the app the way you would in the gym and add what breaks to this list.
  - Skip an exercise, or stop halfway through one
  - Swap an exercise after logging sets
  - Reload or close the app mid-workout
  - Lose signal while logging
  - Lock the phone during a rest
  - Change or clear a set after ticking it
  - Start another day with a workout unfinished
  - "(BRA)" and "(EUR)" are cut off on long exercise names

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
- [x] **6. Show when to increase or decrease weight**
- [x] **12. Rename Koifit to KoiFit**
- [x] **7. Combine heavy and back-off sets in history**, including notes
- [x] **8. Edit exercise descriptions during a workout**
- [x] **9. Reorder exercises permanently during a workout**, order only
- [x] **10. Record machine and settings**, in the description (8)
- [x] **13 to 18. Program changes.** Run `program-changes.sql` on hyperion's database, then delete it
