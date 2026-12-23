import os
from datetime import datetime, timezone
from time import monotonic
from fastapi import FastAPI, HTTPException, Query, BackgroundTasks, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.exceptions import RequestValidationError
from fastapi.concurrency import run_in_threadpool
from sqlalchemy import select, func
from auth import DB, Current, router
from db import Session, Device, Print, Check
from schemas import (DeviceCreate, DeviceUpdate, DeviceView, Metrics, PrintCreate,
                     PrintUpdate, PrintView, CheckView, Stats)
from matching import rank

app = FastAPI(title="IoT • Сетевые слепки", version="1.0", docs_url="/docs")
origin = os.getenv("WEB_ORIGIN", "http://localhost:5173")
app.add_middleware(CORSMiddleware, allow_origins=[origin], allow_credentials=True,
                   allow_methods=["GET", "POST", "PUT", "DELETE"],
                   allow_headers=["Content-Type", "X-Requested-With"])


@app.exception_handler(RequestValidationError)
async def validation_error(request: Request, exc: RequestValidationError):
    # Не возвращаем введённые значения, в том числе пароли.
    details = [
        {key: error[key] for key in ("loc", "msg", "type")}
        for error in exc.errors()
    ]
    return JSONResponse({"detail": details}, status_code=422)


@app.middleware("http")
async def csrf(request: Request, call_next):
    if request.method in {"POST", "PUT", "PATCH", "DELETE"}:
        if (request.headers.get("origin", origin) != origin or
                request.headers.get("x-requested-with") != "iot"):
            return JSONResponse({"detail": "Запрос отклонён защитой CSRF"}, 403)
    response = await call_next(request)
    response.headers["Cache-Control"] = "no-store"
    return response


app.include_router(router, prefix="/api")
cache = {}


def visible(query, user):
    if user.admin:
        return query
    return query.where(Device.owner_id == user.id)


async def required(db, query):
    item = await db.scalar(query)
    if item is None:
        raise HTTPException(404, "Запись не найдена или недоступна")
    return item


async def device_for(db, user, key):
    return await required(db, visible(select(Device).where(Device.id == key), user))


async def print_for(db, user, key):
    return await required(db, visible(select(Print).join(Device).where(Print.id == key), user))


async def save(db):
    await db.commit()
    cache.clear()


@app.get("/api/devices", response_model=list[DeviceView])
async def devices(db: DB, user: Current, q: str = Query("", max_length=80)):
    """Фильтр по названию в пределах доступного реестра."""
    query = visible(select(Device), user).order_by(Device.id.desc())
    if q:
        query = query.where(Device.name.contains(q, autoescape=True))
    return (await db.scalars(query)).all()


@app.post("/api/devices", status_code=201, response_model=DeviceView)
async def create_device(data: DeviceCreate, db: DB, user: Current):
    """Владелец определяется по сессии."""
    item = Device(**data.model_dump(), owner_id=user.id)
    db.add(item)
    await save(db)
    return item


@app.get("/api/devices/{key}", response_model=DeviceView)
async def get_device(key: int, db: DB, user: Current):
    """Открывает карточку устройства."""
    return await device_for(db, user, key)


@app.put("/api/devices/{key}", response_model=DeviceView)
async def update_device(key: int, data: DeviceUpdate, db: DB, user: Current):
    """Изменяет тип и название, сохраняя владельца."""
    item = await device_for(db, user, key)
    item.name, item.kind = data.name, data.kind
    await save(db)
    return item


@app.delete("/api/devices/{key}", status_code=204)
async def delete_device(key: int, db: DB, user: Current):
    """Удаляет устройство вместе с эталонами."""
    await db.delete(await device_for(db, user, key))
    await save(db)


@app.get("/api/prints", response_model=list[PrintView])
async def prints(db: DB, user: Current, device_id: int = Query(gt=0)):
    """Показывает эталоны выбранного устройства."""
    await device_for(db, user, device_id)
    query = select(Print).where(Print.device_id == device_id).order_by(Print.id.desc())
    return (await db.scalars(query)).all()


@app.post("/api/prints", response_model=PrintView, status_code=201)
async def create_print(data: PrintCreate, db: DB, user: Current):
    """Добавляет эталон за 60 секунд."""
    await device_for(db, user, data.device_id)
    item = Print(**data.model_dump())
    db.add(item)
    await save(db)
    return item


@app.get("/api/prints/{key}", response_model=PrintView)
async def get_print(key: int, db: DB, user: Current):
    """Читает один эталон."""
    return await print_for(db, user, key)


@app.put("/api/prints/{key}", response_model=PrintView)
async def update_print(key: int, data: PrintUpdate, db: DB, user: Current):
    """Заменяет показатели без переноса на другое устройство."""
    item = await print_for(db, user, key)
    item.metrics = data.metrics.model_dump()
    await save(db)
    return item


@app.delete("/api/prints/{key}", status_code=204)
async def delete_print(key: int, db: DB, user: Current):
    """Удаляет только выбранный эталон."""
    await db.delete(await print_for(db, user, key))
    await save(db)


async def make_report(key):
    async with Session() as db:
        item = await db.get(Check, key)
        top = item.results[0]
        if len(item.results) == 1:
            text = f"Единственный кандидат — {top['name']} ({top['score']}%)."
        elif top["score"] == item.results[1]["score"]:
            text = f"Однозначного лидера нет. Лучшее сходство — {top['score']}%."
        else:
            gap = top["score"] - item.results[1]["score"]
            text = f"Лидер — {top['name']} ({top['score']}%)."
            text += f" Отрыв от второго места — {gap:.2f} п. п."
        item.summary = text
        await db.commit()


@app.post("/api/checks", status_code=201, response_model=CheckView)
async def identify(data: Metrics, db: DB, user: Current, tasks: BackgroundTasks):
    """Выбирает лучший эталон каждого устройства и возвращает до пяти кандидатов."""
    query = select(Device.id, Device.name, Print.metrics).join(Print)
    references = (await db.execute(visible(query, user))).all()
    if not references:
        raise HTTPException(409, "Добавьте хотя бы один эталон")
    sample = data.model_dump()
    results = await run_in_threadpool(rank, sample, references)
    item = Check(user_id=user.id, sample=sample, created=datetime.now(timezone.utc),
                 results=results, summary=None)
    db.add(item)
    await save(db)
    tasks.add_task(make_report, item.id)
    return item


@app.get("/api/checks", response_model=list[CheckView])
async def history(db: DB, user: Current, limit: int = Query(30, ge=1, le=100)):
    """Личные запросы и снимки результатов на момент сравнения."""
    query = select(Check).where(Check.user_id == user.id).order_by(Check.id.desc())
    return (await db.scalars(query.limit(limit))).all()


@app.get("/api/stats", response_model=Stats)
async def stats(db: DB, user: Current):
    """Кеширует счётчики на 30 секунд отдельно для каждой учётной записи."""
    key = (user.id, user.admin)
    if key in cache and cache[key][0] > monotonic():
        return cache[key][1]
    result = Stats(
        devices=await db.scalar(visible(select(func.count(Device.id)), user)),
        prints=await db.scalar(visible(select(func.count(Print.id)).join(Device), user)),
        checks=await db.scalar(select(func.count(Check.id)).where(Check.user_id == user.id)))
    cache[key] = (monotonic() + 30, result)
    return result
