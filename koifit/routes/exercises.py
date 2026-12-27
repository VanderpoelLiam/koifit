"""
Routes for exercise history.
"""

import json

from fastapi import APIRouter, Request, HTTPException
from fastapi.responses import HTMLResponse

from koifit.models import SaveDescriptionRequest, SaveExerciseResponse
from koifit.templates import TITLE_QUALIFIER, templates, title_qualifier

router = APIRouter()


@router.get("/slots/{slot_id}/history", response_class=HTMLResponse)
async def slot_history(slot_id: int, request: Request, exercise_id: int | None = None):
    """
    History page with 1RM chart for one exercise in one slot.

    Scoped to the exercise as well as the slot, so an exercise swapped in for a
    session keeps its own progression instead of joining the slot's line.
    "(Heavy)" and "(Back off)" slots of the same lift share one page.
    """
    db = request.app.state.db

    cursor = await db.execute(
        "SELECT id, day_id, title, preferred_exercise_id FROM slot WHERE id = ?",
        (slot_id,),
    )
    slot = await cursor.fetchone()
    if not slot:
        raise HTTPException(status_code=404, detail="Slot not found")

    if exercise_id is None:
        exercise_id = slot["preferred_exercise_id"]

    cursor = await db.execute("SELECT name FROM exercise WHERE id = ?", (exercise_id,))
    exercise = await cursor.fetchone()
    if not exercise:
        raise HTTPException(status_code=404, detail="Exercise not found")

    slot_labels = {slot_id: None}
    if title_qualifier(slot["title"]):
        cursor = await db.execute(
            "SELECT id, title FROM slot WHERE day_id = ?", (slot["day_id"],)
        )
        base_title = TITLE_QUALIFIER.sub("", slot["title"])
        slot_labels = {
            s["id"]: qualifier.strip("()")
            for s in await cursor.fetchall()
            if (qualifier := title_qualifier(s["title"]))
            and TITLE_QUALIFIER.sub("", s["title"]) == base_title
        }

    # Get all finished sessions for this exercise in these slots, with their sets
    placeholders = ", ".join("?" * len(slot_labels))
    cursor = await db.execute(
        f"""SELECT s.id as session_id, s.date,
                  se.slot_id, se.effort_tag, se.next_time_note,
                  st.set_number, st.weight_kg, st.reps, st.is_drop
           FROM session_exercise se
           JOIN session s ON se.session_id = s.id
           JOIN set_entry st ON st.session_exercise_id = se.id
           JOIN slot sl ON se.slot_id = sl.id
           WHERE se.slot_id IN ({placeholders}) AND se.exercise_id = ?
                 AND s.is_finished = 1 AND st.is_done = 1
           ORDER BY s.date ASC, s.id ASC, sl.ordinal ASC, st.set_number ASC""",
        (*slot_labels, exercise_id),
    )
    rows = await cursor.fetchall()

    # Group by session and compute best Epley 1RM
    sessions = {}
    for row in rows:
        sid = row["session_id"]
        if sid not in sessions:
            sessions[sid] = {
                "session_id": sid,
                "date": row["date"],
                "parts": {},
                "best_1rm": 0.0,
                "volume": 0.0,
            }
        weight = row["weight_kg"]
        reps = row["reps"]
        is_drop = row["is_drop"]
        part = sessions[sid]["parts"].setdefault(
            row["slot_id"],
            {
                "label": slot_labels[row["slot_id"]],
                "effort_tag": row["effort_tag"],
                "next_time_note": row["next_time_note"],
                "sets": [],
            },
        )
        part["sets"].append(
            {
                "set_number": row["set_number"],
                "weight_kg": weight,
                "reps": reps,
                "is_drop": bool(is_drop),
            }
        )
        # Epley 1RM from working sets only
        if not is_drop and weight > 0:
            estimated_1rm = weight * (1 + reps / 30.0)
            if estimated_1rm > sessions[sid]["best_1rm"]:
                sessions[sid]["best_1rm"] = round(estimated_1rm, 1)
        # Total volume (working sets only)
        if not is_drop and weight > 0:
            sessions[sid]["volume"] = round(sessions[sid]["volume"] + weight * reps, 1)

    history = [{**s, "parts": list(s["parts"].values())} for s in sessions.values()]

    template = templates.get_template("pages/exercise_history.html")
    return HTMLResponse(
        template.render(
            slot_title=exercise["name"],
            history_json=json.dumps(history),
        )
    )


@router.post("/exercises/{exercise_id}/notes", response_model=SaveExerciseResponse)
async def save_description(
    exercise_id: int, data: SaveDescriptionRequest, request: Request
):
    """Save an exercise's description, shared by every day that uses it."""
    db = request.app.state.db
    cursor = await db.execute(
        "UPDATE exercise SET notes = ? WHERE id = ?",
        (data.notes.strip() or None, exercise_id),
    )
    await db.commit()
    if cursor.rowcount == 0:
        raise HTTPException(status_code=404, detail="Exercise not found")

    return SaveExerciseResponse(status="ok")
