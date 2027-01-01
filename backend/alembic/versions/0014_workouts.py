"""workouts

Revision ID: 0014
Revises: 0013
Create Date: 2027-01-01 20:00:00

Módulo de treinos (spec 0101). Só cria tabelas: nada das finanças muda. Descer apaga os treinos.
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0014"
down_revision: str | Sequence[str] | None = "0013"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_KINDS = "kind IN ('strength', 'activity')"


def _timestamp(name: str, nullable: bool = False) -> sa.Column:
    return sa.Column(name, sa.DateTime(timezone=True), nullable=nullable)


def upgrade() -> None:
    op.create_table(
        "exercises",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.String(length=60), nullable=False),
        sa.Column("name_key", sa.Text(), nullable=False),
        _timestamp("archived_at", nullable=True),
        _timestamp("created_at"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("name_key"),
    )
    op.create_table(
        "workout_templates",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.String(length=60), nullable=False),
        sa.Column("name_key", sa.Text(), nullable=False),
        sa.Column("kind", sa.String(length=10), nullable=False),
        _timestamp("created_at"),
        sa.CheckConstraint(_KINDS, name="ck_workout_templates_kind"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("name_key"),
    )
    op.create_table(
        "workout_template_exercises",
        sa.Column("template_id", sa.Uuid(), nullable=False),
        sa.Column("exercise_id", sa.Uuid(), nullable=False),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.Column("sets", sa.Integer(), nullable=False),
        sa.Column("target_reps", sa.Integer(), nullable=True),
        sa.CheckConstraint("sets > 0", name="ck_workout_template_exercises_sets"),
        sa.CheckConstraint("target_reps > 0", name="ck_workout_template_exercises_reps"),
        sa.ForeignKeyConstraint(["template_id"], ["workout_templates.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["exercise_id"], ["exercises.id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("template_id", "exercise_id"),
        sa.UniqueConstraint(
            "template_id", "position", name="uq_workout_template_exercises_position"
        ),
    )
    op.create_table(
        "workout_schedule",
        sa.Column("weekday", sa.Integer(), autoincrement=False, nullable=False),
        sa.Column("template_id", sa.Uuid(), nullable=False),
        sa.CheckConstraint("weekday BETWEEN 0 AND 6", name="ck_workout_schedule_weekday"),
        sa.ForeignKeyConstraint(["template_id"], ["workout_templates.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("weekday"),
    )
    op.create_table(
        "workouts",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("template_id", sa.Uuid(), nullable=True),
        sa.Column("kind", sa.String(length=10), nullable=False),
        sa.Column("title", sa.String(length=60), nullable=False),
        sa.Column("day", sa.Date(), nullable=False),
        _timestamp("created_at"),
        _timestamp("started_at", nullable=True),
        _timestamp("finished_at", nullable=True),
        sa.Column("duration_minutes", sa.Integer(), nullable=True),
        sa.Column("effort", sa.Integer(), nullable=True),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("device_id", sa.Uuid(), nullable=False),
        sa.Column("device_seq", sa.Integer(), nullable=False),
        sa.CheckConstraint(_KINDS, name="ck_workouts_kind"),
        sa.CheckConstraint(
            "kind <> 'activity' OR duration_minutes IS NOT NULL", name="ck_workouts_activity"
        ),
        sa.CheckConstraint("duration_minutes BETWEEN 1 AND 600", name="ck_workouts_duration"),
        sa.CheckConstraint("effort BETWEEN 1 AND 10", name="ck_workouts_effort"),
        sa.CheckConstraint("version >= 1", name="ck_workouts_version"),
        sa.ForeignKeyConstraint(["template_id"], ["workout_templates.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_workouts_day", "workouts", ["day"])
    op.create_table(
        "workout_sets",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("workout_id", sa.Uuid(), nullable=False),
        sa.Column("exercise_id", sa.Uuid(), nullable=False),
        sa.Column("exercise_position", sa.Integer(), nullable=False),
        sa.Column("set_number", sa.Integer(), nullable=False),
        sa.Column("reps", sa.Integer(), nullable=False),
        sa.Column("weight_kg", sa.Numeric(precision=6, scale=2), nullable=True),
        sa.CheckConstraint("reps > 0", name="ck_workout_sets_reps"),
        sa.CheckConstraint("weight_kg > 0", name="ck_workout_sets_weight"),
        sa.ForeignKeyConstraint(["workout_id"], ["workouts.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["exercise_id"], ["exercises.id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "workout_id", "exercise_id", "set_number", name="uq_workout_sets_number"
        ),
    )
    op.create_index("ix_workout_sets_exercise_id", "workout_sets", ["exercise_id"])
    op.create_table(
        "deleted_workouts",
        sa.Column("id", sa.Uuid(), nullable=False),
        _timestamp("deleted_at"),
        sa.PrimaryKeyConstraint("id"),
    )


def downgrade() -> None:
    for table in (
        "deleted_workouts",
        "workout_sets",
        "workouts",
        "workout_schedule",
        "workout_template_exercises",
        "workout_templates",
        "exercises",
    ):
        op.drop_table(table)
