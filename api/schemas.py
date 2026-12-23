from datetime import datetime
from typing import Annotated
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator


class Schema(BaseModel):
    model_config = ConfigDict(extra="forbid", from_attributes=True, allow_inf_nan=False)


class Credentials(Schema):
    login: str = Field(pattern=r"^[a-zA-Z0-9_]{3,32}$")
    password: str = Field(min_length=8, max_length=128)


class Account(Schema):
    id: int
    login: str
    admin: bool


Label = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]


class DeviceCreate(Schema):
    name: Label
    kind: Label


class DeviceUpdate(DeviceCreate):
    """PUT заменяет оба редактируемых поля."""


class DeviceView(DeviceCreate):
    id: int
    owner_id: int


class Metrics(Schema):
    model_config = ConfigDict(strict=True)

    incoming: int = Field(ge=0, le=10000000, description="Входящие пакеты за минуту")
    outgoing: int = Field(ge=0, le=10000000, description="Исходящие пакеты за минуту")
    size: float = Field(ge=1, le=65535, description="Средний размер пакета в байтах")
    interval: float = Field(ge=0.000001, le=60000, description="Средний интервал в мс")
    tcp: float = Field(ge=0, le=100, description="Доля TCP в процентах")

    @model_validator(mode="after")
    def enough_packets(self):
        if self.incoming + self.outgoing < 2:
            raise ValueError("Для интервала нужны хотя бы два пакета")
        return self


class PrintUpdate(Schema):
    metrics: Metrics


class PrintCreate(PrintUpdate):
    device_id: int = Field(gt=0, strict=True)


class PrintView(PrintCreate):
    id: int


class Candidate(Schema):
    device_id: int
    name: str
    score: float


class CheckView(Schema):
    id: int
    created: datetime
    sample: Metrics
    results: list[Candidate]
    summary: str | None


class Stats(Schema):
    devices: int
    prints: int
    checks: int
