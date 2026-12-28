"""
Routes for sessions: start, view, autosave, and finish.
"""

from datetime import date

from fastapi import APIRouter, Request, HTTPException
from fastapi.responses import HTMLResponse, RedirectResponse

from koifit.templates import TITLE_QUALIFIER, templates, title_qualifier
from koifit.models import (
    FinishSessionResponse,
    SaveExerciseRequest,
    SaveExerciseResponse,
)

router = APIRouter()

MIN_WORKING_SETS = 1
MAX_WORKING_SETS = 10


async def delete_session(db, session_id):
    """Delete a session and everything logged in it."""
    await db.execute(
        """DELETE FROM set_entry WHERE session_exercise_id IN
           (SELECT id FROM session_exercise WHERE session_id = ?)""",
        (session_id,),
    )
    await db.execute("DELETE FROM session_exercise WHERE session_id = ?", (session_id,))
    await db.execute("DELETE FROM session WHERE id = ?", (session_id,))
    await db.commit()


async def require_unfinished(db, session_id):
    """Refuse changes to a finished workout."""
    cursor = await db.execute(
        "SELECT 1 FROM session WHERE id = ? AND is_finished = 1", (session_id,)
    )
    if await cursor.fetchone():
        raise HTTPException(status_code=409, detail="Session already finished")


@router.post("/sessions/start/{day_id}")
async def start_session(day_id: int, request: Request, discard: bool = False):
    """Create a new session, asking before discarding an unfinished one."""
    db = request.app.state.db

    cursor = await db.execute("SELECT id FROM day WHERE id = ?", (day_id,))
    if not await cursor.fetchone():
        raise HTTPException(status_code=404, detail="Day not found")

    cursor = await db.execute("SELECT id FROM session WHERE is_finished = 0")
    unfinished_sessions = await cursor.fetchall()
    if unfinished_sessions and not discard:
        return RedirectResponse(url=f"/days?start={day_id}", status_code=303)

    for unfinished in unfinished_sessions:
        await delete_session(db, unfinished["id"])

    today = date.today().isoformat()
    cursor = await db.execute(
        "INSERT INTO session (day_id, date, is_finished) VALUES (?, ?, 0)",
        (day_id, today),
    )
    session_id = cursor.lastrowid
    await db.commit()

    return RedirectResponse(url=f"/sessions/{session_id}", status_code=303)


@router.get("/sessions/{session_id}", response_class=HTMLResponse)
async def session_page(session_id, request: Request):
    """Workout session page."""
    db = request.app.state.db
    cursor = await db.execute(
        "SELECT id, day_id, date, is_finished FROM session WHERE id = ?",
        (session_id,),
    )
    session = await cursor.fetchone()
    # Swiping back can lead to a finished or discarded workout
    if not session or session["is_finished"]:
        return RedirectResponse(url="/", status_code=303)

    cursor = await db.execute(
        "SELECT id, label FROM day WHERE id = ?", (session["day_id"],)
    )
    day = await cursor.fetchone()

    # The exercise is resolved per session_exercise, not from the slot, so an
    # exercise swapped in for today does not touch the underlying program.
    cursor = await db.execute(
        """SELECT s.id, s.ordinal, s.title, s.preferred_exercise_id, s.warmup_sets,
                  s.working_sets_count, s.rep_target, s.rpe_range, s.rest_minutes, s.has_dropset
           FROM slot s
           WHERE s.day_id = ?
           ORDER BY s.ordinal""",
        (session["day_id"],),
    )
    slots = await cursor.fetchall()

    cursor = await db.execute(
        "SELECT id, name, muscle_group FROM exercise WHERE active = 1 ORDER BY name"
    )
    all_exercises = [dict(e) for e in await cursor.fetchall()]

    session_exercises = []
    for slot in slots:
        cursor = await db.execute(
            """SELECT id FROM session_exercise WHERE session_id = ? AND slot_id = ?
               ORDER BY id LIMIT 1""",
            (session_id, slot["id"]),
        )
        se = await cursor.fetchone()

        if not se:
            cursor = await db.execute(
                """INSERT INTO session_exercise (session_id, slot_id, exercise_id, dropset_done)
                   VALUES (?, ?, ?, 0)""",
                (session_id, slot["id"], slot["preferred_exercise_id"]),
            )
            se_id = cursor.lastrowid
            await db.commit()
        else:
            se_id = se["id"]

        cursor = await db.execute(
            """SELECT id, effort_tag, next_time_note, dropset_done, exercise_id,
                      working_sets_count
               FROM session_exercise WHERE id = ?""",
            (se_id,),
        )
        se_data = await cursor.fetchone()

        # NULL means follow the program; a value means sets were added or
        # dropped for today only.
        working_sets = se_data["working_sets_count"] or slot["working_sets_count"]

        exercise_id = se_data["exercise_id"]
        cursor = await db.execute(
            "SELECT name, notes, muscle_group FROM exercise WHERE id = ?",
            (exercise_id,),
        )
        exercise = await cursor.fetchone()

        # Only offer substitutes from the same muscle group. If the group is
        # unknown, offer everything rather than an empty picker.
        muscle_group = exercise["muscle_group"] if exercise else None
        if muscle_group:
            swap_options = [
                e for e in all_exercises if e["muscle_group"] == muscle_group
            ]
        else:
            swap_options = all_exercises

        qualifier = title_qualifier(slot["title"])

        cursor = await db.execute(
            """SELECT set_number, weight_kg, reps, is_done, is_drop
               FROM set_entry WHERE session_exercise_id = ?
               ORDER BY set_number""",
            (se_id,),
        )
        sets = await cursor.fetchall()

        cursor = await db.execute(
            """SELECT se.next_time_note, se.effort_tag, se.id as prev_se_id
               FROM session_exercise se
               JOIN session s ON se.session_id = s.id
               WHERE se.slot_id = ? AND se.exercise_id = ? AND s.is_finished = 1
                     AND EXISTS (SELECT 1 FROM set_entry st
                                 WHERE st.session_exercise_id = se.id AND st.is_done = 1)
               ORDER BY s.date DESC, s.id DESC
               LIMIT 1""",
            (slot["id"], exercise_id),
        )
        prev_session = await cursor.fetchone()

        prev_sets = []
        if prev_session:
            cursor = await db.execute(
                """SELECT set_number, weight_kg, reps
                   FROM set_entry
                   WHERE session_exercise_id = ? AND is_drop = 0
                   ORDER BY set_number""",
                (prev_session["prev_se_id"],),
            )
            prev_sets = await cursor.fetchall()

        session_exercises.append(
            {
                "id": se_id,
                "slot": dict(slot),
                "exercise_id": exercise_id,
                "exercise_name": exercise["name"] if exercise else None,
                "exercise_notes": exercise["notes"] if exercise else None,
                "is_swapped": exercise_id != slot["preferred_exercise_id"],
                "swap_options": swap_options,
                "title_qualifier": qualifier,
                "lift": TITLE_QUALIFIER.sub("", slot["title"]) if qualifier else None,
                "working_sets": working_sets,
                "sets_changed": working_sets != slot["working_sets_count"],
                "effort_tag": se_data["effort_tag"] if se_data else None,
                "next_time_note": se_data["next_time_note"] if se_data else None,
                "dropset_done": se_data["dropset_done"] if se_data else 0,
                "sets": [dict(s) for s in sets],
                "previous": {
                    "next_time_note": prev_session["next_time_note"]
                    if prev_session
                    else None,
                    "effort_tag": prev_session["effort_tag"] if prev_session else None,
                    "sets": [dict(s) for s in prev_sets],
                }
                if prev_session
                else None,
            }
        )

    template = templates.get_template("pages/session.html")
    return HTMLResponse(
        template.render(
            session={"id": session["id"], "date": session["date"]},
            day=dict(day),
            session_exercises=session_exercises,
            push_key=request.app.state.rest_push.public_key,
        ),
        # Swiping back must not show an outdated copy
        headers={"Cache-Control": "no-store"},
    )


async def swap_logged(db, current, exercise_id):
    """Put aside what is logged for the current exercise, then load the new one's."""
    # Empty sets would hide the new exercise's last weights
    await db.execute(
        """DELETE FROM set_entry
           WHERE session_exercise_id = ? AND weight_kg = 0 AND reps = 0""",
        (current["id"],),
    )
    cursor = await db.execute(
        """SELECT id FROM session_exercise
           WHERE session_id = (SELECT session_id FROM session_exercise WHERE id = ?)
                 AND slot_id = ? AND exercise_id = ?""",
        (current["id"], current["slot_id"], exercise_id),
    )
    earlier = await cursor.fetchone()

    cursor = await db.execute(
        """INSERT INTO session_exercise
           (session_id, slot_id, exercise_id, effort_tag, next_time_note,
            dropset_done, working_sets_count)
           SELECT session_id, slot_id, exercise_id, effort_tag, next_time_note,
                  dropset_done, working_sets_count
           FROM session_exercise WHERE id = ?""",
        (current["id"],),
    )
    move_sets = (
        "UPDATE set_entry SET session_exercise_id = ? WHERE session_exercise_id = ?"
    )
    await db.execute(move_sets, (cursor.lastrowid, current["id"]))

    if earlier:
        await db.execute(
            """UPDATE session_exercise
               SET (exercise_id, effort_tag, next_time_note, dropset_done,
                    working_sets_count) =
                   (SELECT exercise_id, effort_tag, next_time_note, dropset_done,
                           working_sets_count
                    FROM session_exercise WHERE id = ?)
               WHERE id = ?""",
            (earlier["id"], current["id"]),
        )
        await db.execute(move_sets, (current["id"], earlier["id"]))
        await db.execute("DELETE FROM session_exercise WHERE id = ?", (earlier["id"],))
    else:
        await db.execute(
            """UPDATE session_exercise
               SET exercise_id = ?, effort_tag = NULL, next_time_note = NULL,
                   dropset_done = 0
               WHERE id = ?""",
            (exercise_id, current["id"]),
        )


@router.post("/sessions/{session_id}/exercises/{session_exercise_id}/swap")
async def swap_exercise(session_id, session_exercise_id, request: Request):
    """
    Swap the exercise for this session only.

    The page shows a slot's first session_exercise. What is logged on it moves
    to a row of its own, so it stays with the old exercise and comes back when
    swapping back. The program is unchanged next time.
    """
    db = request.app.state.db
    await require_unfinished(db, session_id)

    cursor = await db.execute(
        """SELECT id, slot_id, exercise_id FROM session_exercise
           WHERE id = ? AND session_id = ?""",
        (session_exercise_id, session_id),
    )
    current = await cursor.fetchone()
    if not current:
        raise HTTPException(status_code=404, detail="Session exercise not found")

    form = await request.form()
    try:
        exercise_id = int(form["exercise_id"])
    except (KeyError, ValueError):
        raise HTTPException(status_code=400, detail="Invalid exercise_id")

    cursor = await db.execute(
        "SELECT id FROM exercise WHERE id = ? AND active = 1", (exercise_id,)
    )
    if not await cursor.fetchone():
        raise HTTPException(status_code=400, detail="Unknown exercise")

    if exercise_id != current["exercise_id"]:
        await swap_logged(db, current, exercise_id)
        await db.commit()

    return RedirectResponse(url=f"/sessions/{session_id}", status_code=303)


@router.post("/sessions/{session_id}/exercises/{session_exercise_id}/sets")
async def change_set_count(session_id, session_exercise_id, request: Request):
    """
    Add or drop a working set for this session only.

    Writes session_exercise.working_sets_count, leaving the slot alone, so the
    next workout is back to the programmed number of sets.
    """
    db = request.app.state.db
    await require_unfinished(db, session_id)

    cursor = await db.execute(
        """SELECT se.id, se.working_sets_count, s.working_sets_count AS slot_sets
           FROM session_exercise se
           JOIN slot s ON se.slot_id = s.id
           WHERE se.id = ? AND se.session_id = ?""",
        (session_exercise_id, session_id),
    )
    se = await cursor.fetchone()
    if not se:
        raise HTTPException(status_code=404, detail="Session exercise not found")

    form = await request.form()
    delta = {"add": 1, "remove": -1}.get(form.get("action"))
    if delta is None:
        raise HTTPException(status_code=400, detail="action must be add or remove")

    current = se["working_sets_count"] or se["slot_sets"]
    new_count = current + delta
    if not MIN_WORKING_SETS <= new_count <= MAX_WORKING_SETS:
        raise HTTPException(
            status_code=400,
            detail=f"Sets must stay between {MIN_WORKING_SETS} and {MAX_WORKING_SETS}",
        )

    await db.execute(
        "UPDATE session_exercise SET working_sets_count = ? WHERE id = ?",
        (new_count, session_exercise_id),
    )
    # Drop entries for sets that no longer exist, so they cannot linger in the
    # history and volume totals.
    await db.execute(
        "DELETE FROM set_entry WHERE session_exercise_id = ? AND set_number > ?",
        (session_exercise_id, new_count),
    )
    await db.commit()

    # Anchor back to the card so the reload does not jump to the top of the page.
    return RedirectResponse(
        url=f"/sessions/{session_id}#se-{session_exercise_id}", status_code=303
    )


@router.post(
    "/sessions/{session_id}/exercises/{session_exercise_id}/save",
    response_model=SaveExerciseResponse,
)
async def save_exercise(
    session_id,
    session_exercise_id,
    data: SaveExerciseRequest,
    request: Request,
):
    """Auto-save endpoint for exercise data."""
    db = request.app.state.db
    await require_unfinished(db, session_id)

    cursor = await db.execute(
        "SELECT id FROM session_exercise WHERE id = ? AND session_id = ?",
        (session_exercise_id, session_id),
    )
    se = await cursor.fetchone()
    if not se:
        raise HTTPException(status_code=404, detail="Session exercise not found")

    updates = []
    params = []
    if data.notes is not None:
        updates.append("next_time_note = ?")
        params.append(data.notes or None)
    if data.effort_tag is not None:
        updates.append("effort_tag = ?")
        params.append(data.effort_tag)
    if data.dropset_done is not None:
        updates.append("dropset_done = ?")
        params.append(data.dropset_done)

    if updates:
        params.append(session_exercise_id)
        query = f"UPDATE session_exercise SET {', '.join(updates)} WHERE id = ?"
        await db.execute(query, params)
        await db.commit()

    if data.sets:
        await db.executemany(
            """INSERT INTO set_entry
               (session_exercise_id, set_number, weight_kg, reps, is_done, is_drop)
               VALUES (?, ?, ?, ?, ?, 0)
               ON CONFLICT (session_exercise_id, set_number) DO UPDATE SET
               weight_kg = excluded.weight_kg, reps = excluded.reps,
               is_done = excluded.is_done""",
            [
                (session_exercise_id, s.set_number, s.weight_kg, s.reps, s.is_done)
                for s in data.sets
            ],
        )
        await db.commit()

    return SaveExerciseResponse(status="ok")


@router.post("/sessions/{session_id}/finish", response_model=FinishSessionResponse)
async def finish_session(session_id, request: Request):
    """Mark session as finished."""
    db = request.app.state.db
    cursor = await db.execute(
        "SELECT id, is_finished FROM session WHERE id = ?", (session_id,)
    )
    session = await cursor.fetchone()
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")
    # Finishing again is fine, the first answer may have got lost on the way
    if session["is_finished"]:
        return FinishSessionResponse(status="ok", redirect="/")

    cursor = await db.execute(
        """SELECT 1 FROM set_entry st
           JOIN session_exercise se ON st.session_exercise_id = se.id
           WHERE se.session_id = ? AND st.is_done = 1 LIMIT 1""",
        (session_id,),
    )
    if not await cursor.fetchone():
        raise HTTPException(status_code=400, detail="No sets done")

    await db.execute("UPDATE session SET is_finished = 1 WHERE id = ?", (session_id,))
    await db.commit()

    return FinishSessionResponse(status="ok", redirect="/")


@router.post("/sessions/{session_id}/discard", response_model=FinishSessionResponse)
async def discard_session(session_id, request: Request):
    """Discard (delete) an unfinished session."""
    db = request.app.state.db
    cursor = await db.execute(
        "SELECT id, is_finished FROM session WHERE id = ?", (session_id,)
    )
    session = await cursor.fetchone()
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")
    if session["is_finished"]:
        raise HTTPException(status_code=400, detail="Cannot discard finished session")

    await delete_session(db, session_id)

    return FinishSessionResponse(status="ok", redirect="/")
