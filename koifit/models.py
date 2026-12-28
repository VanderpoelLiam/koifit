"""
Pydantic models for request/response validation
"""

from pydantic import BaseModel, Field


class SetEntryInput(BaseModel):
    """Set entry input for auto-save."""

    set_number: int
    weight_kg: float
    reps: int
    is_done: int


class SaveExerciseRequest(BaseModel):
    """Request body for saving exercise data."""

    notes: str | None = None
    effort_tag: str | None = None
    dropset_done: int | None = None
    sets: list[SetEntryInput] | None = None


class SaveDescriptionRequest(BaseModel):
    """Request body for saving an exercise's description."""

    notes: str


class SaveOrderRequest(BaseModel):
    """Request body for reordering a day's exercises."""

    slot_ids: list[int]


class PushSubscription(BaseModel):
    """Where to push, as given by the browser."""

    endpoint: str
    keys: dict[str, str]


class StartRestRequest(BaseModel):
    """Request body for starting a rest."""

    seconds: float = Field(ge=0, le=3600)
    subscription: PushSubscription


class SaveExerciseResponse(BaseModel):
    """Response for save exercise endpoint."""

    status: str


class FinishSessionResponse(BaseModel):
    """Response for finish session endpoint."""

    status: str
    redirect: str
