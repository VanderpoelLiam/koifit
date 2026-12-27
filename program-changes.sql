-- One-time program changes for an existing database. Delete once run on hyperion.
.bail on
BEGIN;

-- Stops here if a workout is in progress or this has already run
CREATE TEMP TABLE safe_to_run (
    unfinished_workouts INTEGER CHECK (unfinished_workouts = 0),
    already_run INTEGER CHECK (already_run = 0)
);
INSERT INTO safe_to_run SELECT
    (SELECT count(*) FROM session WHERE is_finished = 0),
    (SELECT count(*) FROM exercise WHERE name = 'Dumbbell Row');

-- Exercises. Curls logged so far stay under BRA
UPDATE exercise SET name = 'Dumbbell Cable Curl (BRA)' WHERE name = 'Dumbbell Cable Curl';
INSERT INTO exercise (name, min_increment, muscle_group, notes)
SELECT 'Dumbbell Cable Curl (EUR)', min_increment, muscle_group, notes
FROM exercise WHERE name = 'Dumbbell Cable Curl (BRA)';
INSERT INTO exercise (name, min_increment, muscle_group) VALUES
('GHD Back Extension', 1.25, 'Hamstrings'),
('Dumbbell Row', 2.5, 'Back'),
('Y Raise', 1.25, 'Shoulders'),
('Leg Extension on Ball', 2.5, 'Quads');

-- Descriptions
UPDATE exercise SET notes = coalesce(notes, '') || '. Tuck chin back towards the wall. Decrease weight if you feel it in your neck'
WHERE name LIKE 'Overhead Cable Triceps Extension (%';
UPDATE exercise SET notes = coalesce(notes, '') || '. Close to body, 90°'
WHERE name LIKE 'Triceps Pressdown (%';
UPDATE exercise SET notes = coalesce(notes, '') || '. Lower until your back is about to round, push from the lower body. Activate abs, tuck chin. Keep the weight until 2x12 is easy'
WHERE name = 'Romanian Deadlift';

-- Slots
UPDATE slot SET warmup_sets = '0', rest_minutes = 1.0, has_dropset = 0 WHERE title = 'Roman Chair';
UPDATE slot SET rep_target = '8-12', working_sets_count = 2 WHERE title = 'Romanian Deadlift';
UPDATE slot SET preferred_exercise_id =
    (SELECT id FROM exercise WHERE name = 'Overhead Cable Triceps Extension (BRA)')
WHERE title = 'Overhead Cable Triceps Extension';
INSERT INTO slot (day_id, ordinal, title, preferred_exercise_id, warmup_sets, working_sets_count, rep_target, rpe_range, rest_minutes, has_dropset)
SELECT d.id, (SELECT max(ordinal) + 1 FROM slot WHERE day_id = d.id), 'Dumbbell Row', e.id, '1', 2, '10-12', '9-10', 2.0, 0
FROM day d, exercise e WHERE d.label = 'Upper 1' AND e.name = 'Dumbbell Row';

-- Squat: back off sets follow the heavy sets of the same workout
CREATE TEMP TABLE pair AS
SELECT h.id AS heavy, b.id AS back_off,
       (SELECT coalesce(max(set_number), 0) FROM set_entry WHERE session_exercise_id = h.id) AS heavy_sets
FROM session_exercise h
JOIN slot hs ON hs.id = h.slot_id AND hs.title = 'Barbell Squat (Heavy)'
JOIN slot bs ON bs.title = 'Barbell Squat (Back off)'
JOIN session_exercise b ON b.session_id = h.session_id AND b.slot_id = bs.id AND b.exercise_id = h.exercise_id;

UPDATE set_entry SET
    set_number = set_number + (SELECT heavy_sets FROM pair WHERE back_off = session_exercise_id),
    session_exercise_id = (SELECT heavy FROM pair WHERE back_off = session_exercise_id)
WHERE session_exercise_id IN (SELECT back_off FROM pair);

-- The back off reps are closest to the new target, so its weight change wins
UPDATE session_exercise AS h SET
    effort_tag = coalesce(b.effort_tag, h.effort_tag),
    next_time_note = nullif(trim(coalesce(h.next_time_note, '') || char(10) || coalesce(b.next_time_note, ''), char(10)), ''),
    working_sets_count = NULL
FROM pair p JOIN session_exercise b ON b.id = p.back_off
WHERE h.id = p.heavy;
DELETE FROM session_exercise WHERE id IN (SELECT back_off FROM pair);

-- Workouts where only one of the two was swapped keep both exercises
UPDATE session_exercise SET slot_id = (SELECT id FROM slot WHERE title = 'Barbell Squat (Heavy)')
WHERE slot_id = (SELECT id FROM slot WHERE title = 'Barbell Squat (Back off)');
DELETE FROM slot WHERE title = 'Barbell Squat (Back off)';
UPDATE slot SET title = 'Barbell Squat', rep_target = '8-12', working_sets_count = 2
WHERE title = 'Barbell Squat (Heavy)';

COMMIT;
