# KoiFit backlog

Add comments under any item. Delete what you don't want.

## Bugs

- [ ] **1. Swiping back after "Add set" loses ticks.** The old page comes back without them, and the next change saves it that way.
- [ ] **2. Swapping after logging moves your sets.** 100 kg squats, their note and weight change end up in the leg press history.
- [ ] **3. A finished workout can still be changed.** Swipe back after finishing and it's editable, and Finish then blames the signal.
- [ ] **4. Finish works with nothing ticked.** It saves an empty workout and moves you on to the next day.
- [ ] **5. "Add set" clears warmup ticks**, on every exercise. So does any reload.
- [ ] **6. The rest timer keeps running** after you untick a set, or discard a workout and start another.
- [ ] **7. "(BRA)" and "(EUR)" are cut off** on long exercise names.
- [ ] **8. Try on your iPhone:** airplane mode during a workout, locking the phone during a rest, closing the app halfway.

## Bigger, later

- [ ] **9. Fix the rest timer.** The beep never plays because its audio is never set up. The background timer never starts because the service worker only covers `/assets/`. Reliable iPhone alerts probably also need push notifications from the server.
  - Liam: I think this is hard, I want to do easy fixes first.
- [ ] **10. Warmups at the start of upper and lower days.** McGill big 3 twice a week with timers, leg day warmup, calf stretch, ab spoon stirring.
