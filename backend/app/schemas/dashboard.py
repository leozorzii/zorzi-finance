"""Contrato do dashboard. O espelho no front é frontend/src/types/dashboard.ts."""

from typing import Literal

from pydantic import BaseModel

from app.schemas.common import Money

BankFilter = Literal["all", "nubank", "inter"]
Institution = Literal["nubank", "inter", "other"]
DateBasis = Literal["date", "effective_date"]
PeriodKey = Literal["week", "month", "year"]
Percent = str | None  # "2.5", "-3.1"; None = sem base de comparação


class PeriodRead(BaseModel):
    year: int
    month: int
    days_in_month: int
    today: int  # último dia considerado: hoje no mês corrente, o último dia nos demais
    is_partial: bool  # o mês ainda não acabou


class MonthSpendingRead(BaseModel):
    gross: Money  # o que saiu
    refunds: Money  # a parte dos reembolsos que abateu; gross - refunds = total
    total: Money  # líquido; é o que os gráficos mostram
    average_per_day: Money
    delta_pct: Percent
    daily_cumulative: list[Money]


class BankSeriesRead(BaseModel):
    bank: Institution
    current: list[Money]
    previous: list[list[Money]]


class BanksByDayRead(BaseModel):
    average_per_day: Money
    delta_pct: Percent
    series: list[BankSeriesRead]


class CategoryGroupRead(BaseModel):
    id: str
    name: str
    color: str | None  # token do tema (`tag-N` ou `neutral`), nunca um hex


class CategoryPeriodRead(BaseModel):
    key: PeriodKey
    total: Money
    delta_pct: Percent
    previous_total: Money


class PeriodValues(BaseModel):
    week: Money
    month: Money
    year: Money


class CategoryItemRead(BaseModel):
    id: str
    name: str
    group_id: str
    values: PeriodValues  # líquido
    month_gross: Money
    month_refunds: Money


class BankPeriodsRead(PeriodValues):
    bank: Institution


class CategoriesRead(BaseModel):
    groups: list[CategoryGroupRead]
    periods: list[CategoryPeriodRead]
    items: list[CategoryItemRead]
    by_bank: list[BankPeriodsRead]


class BankTotalRead(BaseModel):
    bank: Institution
    total: Money


class YearRead(BaseModel):
    year: int
    months: list[Money | None]  # 12 posições; None = mês sem dados
    total: Money
    monthly_average: Money
    total_delta_pct: Percent
    average_delta_pct: Percent
    transaction_count: int
    previous_total: Money | None
    by_bank: list[BankTotalRead]


class SeasonalityRead(BaseModel):
    years: list[YearRead]


class DashboardRead(BaseModel):
    bank: BankFilter
    basis: DateBasis
    currency: Literal["BRL"] = "BRL"
    period: PeriodRead
    month_spending: MonthSpendingRead
    banks_by_day: BanksByDayRead
    categories: CategoriesRead
    seasonality: SeasonalityRead
