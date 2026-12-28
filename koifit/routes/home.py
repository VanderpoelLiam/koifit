"""
Routes for the home and day selection pages.
"""

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import HTMLResponse

from koifit.models import SaveExerciseResponse, SaveOrderRequest
from koifit.templates import templates

router = APIRouter()


async def get_next_day_id(db):
    """
    The day due next: the one after the most recently dated finished session,
    wrapping back to the first. Falls back to the first day if nothing is
    finished yet.
    """
    cursor = await db.execute("SELECT id, ordinal FROM day ORDER BY ordinal")
    days = await cursor.fetchall()
    if not days:
        return None

    cursor = await db.execute(
        """SELECT d.ordinal
           FROM session s
           JOIN day d ON s.day_id = d.id
           WHERE s.is_finished = 1
           ORDER BY s.date DESC, s.id DESC
           LIMIT 1"""
    )
    last = await cursor.fetchone()
    if not last:
        return days[0]["id"]

    for day in days:
        if day["ordinal"] > last["ordinal"]:
            return day["id"]
    return days[0]["id"]


async def get_unfinished_session(db):
    """The workout in progress with something logged, or None."""
    cursor = await db.execute(
        """SELECT s.id, d.label
           FROM session s
           JOIN day d ON s.day_id = d.id
           WHERE s.is_finished = 0 AND EXISTS (
               SELECT 1 FROM session_exercise se
               LEFT JOIN set_entry st ON st.session_exercise_id = se.id
               WHERE se.session_id = s.id
                     AND (st.weight_kg > 0 OR st.reps > 0 OR st.is_done = 1
                          OR se.next_time_note != '' OR se.effort_tag != ''
                          OR se.dropset_done = 1)
           )
           LIMIT 1"""
    )
    return await cursor.fetchone()


@router.get("/", response_class=HTMLResponse)
async def home(request: Request):
    """Home page - shows resume option or day selection."""
    db = request.app.state.db
    unfinished = await get_unfinished_session(db)

    template = templates.get_template("pages/index.html")

    if unfinished:
        return HTMLResponse(
            template.render(
                has_unfinished_session=True,
                session_id=unfinished["id"],
                day_label=unfinished["label"],
            )
        )

    cursor = await db.execute("SELECT id, label, ordinal FROM day ORDER BY ordinal")
    days = await cursor.fetchall()
    return HTMLResponse(
        template.render(
            has_unfinished_session=False,
            days=[dict(day) for day in days],
            next_day_id=await get_next_day_id(db),
        )
    )


@router.get("/days", response_class=HTMLResponse)
async def days_page(request: Request, start: int | None = None):
    """Day selection page, asking first when start would discard a workout."""
    db = request.app.state.db
    cursor = await db.execute("SELECT id, label, ordinal FROM day ORDER BY ordinal")
    days = [dict(day) for day in await cursor.fetchall()]
    template = templates.get_template("pages/days.html")
    return HTMLResponse(
        template.render(
            days=days,
            next_day_id=await get_next_day_id(db),
            start_day=next((day for day in days if day["id"] == start), None),
            unfinished=await get_unfinished_session(db),
        )
    )


@router.post("/days/{day_id}/order", response_model=SaveExerciseResponse)
async def save_order(day_id: int, data: SaveOrderRequest, request: Request):
    """Reorder a day's exercises for good, including any workout in progress."""
    db = request.app.state.db
    cursor = await db.execute("SELECT id FROM slot WHERE day_id = ?", (day_id,))
    if sorted(data.slot_ids) != sorted(s["id"] for s in await cursor.fetchall()):
        raise HTTPException(status_code=400, detail="Order must list every exercise")

    # Ordinals are unique per day, so clear the way before setting the new ones
    await db.execute("UPDATE slot SET ordinal = -ordinal WHERE day_id = ?", (day_id,))
    await db.executemany(
        "UPDATE slot SET ordinal = ? WHERE id = ?",
        list(enumerate(data.slot_ids, 1)),
    )
    await db.commit()

    return SaveExerciseResponse(status="ok")
