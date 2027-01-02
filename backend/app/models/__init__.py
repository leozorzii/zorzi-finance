"""Importa todos os modelos para que Base.metadata (e o Alembic) enxerguem as tabelas."""

from app.models.account import Account
from app.models.auth import LoginAttempt, LoginSession, User
from app.models.category import Category
from app.models.fixed_expense import (
    FixedExpense,
    FixedExpensePayment,
    FixedExpenseVersion,
)
from app.models.goal import Goal, GoalVersion
from app.models.import_log import ImportLog
from app.models.investment import CdiCoverage, CdiRate, Investment, InvestmentMovement
from app.models.meal import DeletedMeal, Meal, MealDeviceSeq, MealFavorite
from app.models.plan_import import PlanImport, PlanImportGoal
from app.models.rule import Rule
from app.models.rule_run import RuleRun, RuleRunChange
from app.models.transaction import Transaction
from app.models.workout import (
    DeletedWorkout,
    Exercise,
    Workout,
    WorkoutScheduleDay,
    WorkoutSet,
    WorkoutTemplate,
    WorkoutTemplateExercise,
)

__all__ = [
    "Account",
    "Category",
    "CdiCoverage",
    "CdiRate",
    "DeletedMeal",
    "DeletedWorkout",
    "Exercise",
    "FixedExpense",
    "FixedExpensePayment",
    "FixedExpenseVersion",
    "Goal",
    "GoalVersion",
    "ImportLog",
    "Investment",
    "InvestmentMovement",
    "LoginAttempt",
    "LoginSession",
    "Meal",
    "MealDeviceSeq",
    "MealFavorite",
    "PlanImport",
    "PlanImportGoal",
    "Rule",
    "RuleRun",
    "RuleRunChange",
    "Transaction",
    "User",
    "Workout",
    "WorkoutScheduleDay",
    "WorkoutSet",
    "WorkoutTemplate",
    "WorkoutTemplateExercise",
]
