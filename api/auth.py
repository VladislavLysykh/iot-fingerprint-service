import os
import secrets
from datetime import datetime, timedelta, timezone
from hashlib import sha256
from typing import Annotated
from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.concurrency import run_in_threadpool
from sqlalchemy import select, delete
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from db import connection, LoginSession, User
from schemas import Credentials, Account

router = APIRouter(tags=["Доступ"])
DB = Annotated[AsyncSession, Depends(connection)]
hasher = PasswordHasher()
TTL = 3600


def digest(request):
    return sha256(request.cookies.get("sid", "").encode()).hexdigest()


async def current_user(request: Request, db: DB):
    query = select(User).join(LoginSession).where(
        LoginSession.digest == digest(request),
        LoginSession.expires > datetime.now(timezone.utc))
    user = await db.scalar(query)
    if not user:
        raise HTTPException(401, "Войдите в систему")
    return user


Current = Annotated[User, Depends(current_user)]


@router.post("/register", status_code=201, response_model=Account)
async def register(data: Credentials, db: DB):
    """Создаёт обычного пользователя. Роль назначается отдельно."""
    hashed = await run_in_threadpool(hasher.hash, data.password)
    user = User(login=data.login.lower(), password_hash=hashed)
    db.add(user)
    try:
        await db.commit()
    except IntegrityError:
        raise HTTPException(409, "Логин уже занят")
    return user


@router.post("/login", response_model=Account)
async def login(data: Credentials, db: DB, response: Response, request: Request):
    """Выдаёт случайный идентификатор сессии на час."""
    user = await db.scalar(select(User).where(User.login == data.login.lower()))
    try:
        if user:
            await run_in_threadpool(hasher.verify, user.password_hash, data.password)
    except VerifyMismatchError:
        user = None
    if not user:
        raise HTTPException(401, "Неверный логин или пароль")
    now = datetime.now(timezone.utc)
    token = secrets.token_urlsafe(32)
    await db.execute(delete(LoginSession).where(
        (LoginSession.expires <= now) | (LoginSession.digest == digest(request))))
    db.add(LoginSession(digest=sha256(token.encode()).hexdigest(), user_id=user.id,
                        expires=now + timedelta(seconds=TTL)))
    await db.commit()
    response.set_cookie("sid", token, httponly=True, samesite="strict", max_age=TTL,
                        secure=os.getenv("COOKIE_SECURE") == "1")
    return user


@router.get("/me", response_model=Account)
async def me(user: Current):
    """Возвращает профиль без хеша пароля."""
    return user


@router.post("/logout", status_code=204)
async def logout(request: Request, response: Response, db: DB):
    """Отзывает сессию на сервере."""
    await db.execute(delete(LoginSession).where(LoginSession.digest == digest(request)))
    await db.commit()
    response.delete_cookie("sid")
