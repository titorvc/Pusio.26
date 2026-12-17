"""Modelos Pydantic v2 para Pusio.26."""

from __future__ import annotations

from typing import Any, Literal
from pydantic import BaseModel, Field

RoleType = Literal["admin", "member", "restricted_voter"]
AttendanceType = Literal["confirmed", "seen", "pending", "declined"]
StageType = Literal["stage0", "stage1", "stage2", "stage2b", "stage3"]
DecisionStatusType = Literal["proposed", "confirmed", "cancelled"]
VoteType = Literal["up", "down"]
ExpenseType = Literal["community", "personal"]


class SupplyInput(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    qty_hint: str = Field(default="", max_length=80)
    target_qty: int = Field(default=1, ge=1, le=20)
    is_non_edible: bool = False
    estimated_cost_mxn: int = Field(default=150, ge=0, le=50000)


class CreateActivityRequest(BaseModel):
    title: str = Field(..., min_length=2, max_length=120)
    category: str = Field(default="Dinámica y Juegos", max_length=60)
    stage: StageType = "stage2"
    approx_time: str = Field(default="19:00", max_length=10)
    supplies: list[SupplyInput] = Field(default_factory=list)


class VoteActivityRequest(BaseModel):
    vote_type: VoteType


class UpdateActivityStatusRequest(BaseModel):
    decision_status: DecisionStatusType


class UpdateActivityScheduleRequest(BaseModel):
    stage: StageType | None = None
    approx_time: str | None = Field(default=None, max_length=10)
    sort_order: int | None = None


class SuggestSuppliesRequest(BaseModel):
    title: str = Field(..., min_length=2, max_length=120)
    category: str = Field(default="Comida y Bebida", max_length=60)
    guest_count: int = Field(default=11, ge=2, le=40)


class CreateSupplyRequest(SupplyInput):
    activity_id: int | None = None


class UpdateSupplyRequest(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    qty_hint: str | None = Field(default=None, max_length=80)
    target_qty: int | None = Field(default=None, ge=1, le=20)
    is_non_edible: bool | None = None
    estimated_cost_mxn: int | None = Field(default=None, ge=0, le=50000)


class CreateBoardGameRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=80)
    bring_it: bool = True


class UpsertCarRequest(BaseModel):
    seats: int = Field(..., ge=1, le=10)
    vehicle_name: str = Field(default="Auto", max_length=60)
    departure_zone: str = Field(default="Mérida", max_length=80)
    departure_time: str = Field(default="Por confirmar", max_length=40)
    notes: str = Field(default="", max_length=200)


class CreateExpenseRequest(BaseModel):
    title: str = Field(..., min_length=2, max_length=100)
    amount_mxn: float = Field(..., ge=0.01, le=100000)
    expense_type: ExpenseType = "community"
    category: str = Field(default="basics", max_length=40)
    linked_supply_id: int | None = None
    notes: str = Field(default="", max_length=120)


class UpdateAttendanceRequest(BaseModel):
    attendance: AttendanceType


class UpdateRobotRequest(BaseModel):
    robot_config: dict[str, Any] | None = None
    custom_title: str | None = Field(default=None, max_length=60)
    aura_color: str | None = Field(default=None, max_length=20)


class ContestSubmissionRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=60)
    robot_config: dict[str, Any]


class ContestVoteRequest(BaseModel):
    submission_id: int


class AdminChangeRoleRequest(BaseModel):
    role: RoleType
    reason: str = Field(default="", max_length=200)


VotingOverrideType = Literal["auto", "open", "closed"]


class AdminUpdateEventConfigRequest(BaseModel):
    voting_deadline_iso: str | None = Field(default=None, max_length=64)
    event_start_iso: str | None = Field(default=None, max_length=64)
    voting_override: VotingOverrideType | None = None
    super_checked_ids: list[int] | None = None


class ScanReceiptRequest(BaseModel):
    image_base64: str = Field(..., min_length=20, max_length=12_000_000)
    mime_type: str = Field(default="image/jpeg", max_length=40)


class MarkSuperBoughtRequest(BaseModel):
    supply_ids: list[int] = Field(..., min_length=1, max_length=100)
    bought: bool = True



