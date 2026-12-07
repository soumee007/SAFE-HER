import hashlib
import hmac
import re
import secrets
import threading
import time
from collections import deque
from datetime import datetime, timedelta, timezone
from urllib.parse import urlsplit

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .db import get_db
from .models import AccountUser, AuthSession
from .settings import settings

router = APIRouter(prefix='/api/v1/auth', tags=['account'])

PASSWORD_ITERATIONS = 600_000
SESSION_SECONDS = 12 * 60 * 60
SESSION_COOKIE = 'nyra_session'
EMAIL_PATTERN = re.compile(r'^[^@\s]+@[^@\s]+\.[^@\s]+$')
RATE_LIMIT_WINDOW = 15 * 60
RATE_LIMITS = {'login': 10, 'register': 5}
_rate_limit_buckets: dict[str, deque[float]] = {}
_rate_limit_lock = threading.Lock()


def normalize_email(value: str) -> str:
    email = value.strip().lower()
    if len(email) > 254 or not EMAIL_PATTERN.fullmatch(email):
        raise ValueError('Enter a valid email address')
    return email


class RegisterIn(BaseModel):
    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=12, max_length=128)
    display_name: str | None = Field(default=None, max_length=80)

    @field_validator('email')
    @classmethod
    def validate_email(cls, value: str) -> str:
        return normalize_email(value)

    @field_validator('display_name')
    @classmethod
    def clean_display_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class LoginIn(BaseModel):
    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=1, max_length=128)

    @field_validator('email')
    @classmethod
    def validate_email(cls, value: str) -> str:
        return normalize_email(value)


class ProfileNameIn(BaseModel):
    display_name: str = Field(min_length=1, max_length=80)

    @field_validator('display_name')
    @classmethod
    def clean_display_name(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError('Enter a display name')
        return cleaned


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac(
        'sha256', password.encode('utf-8'), salt, PASSWORD_ITERATIONS, dklen=32
    )
    return f'pbkdf2_sha256${PASSWORD_ITERATIONS}${salt.hex()}${digest.hex()}'


def verify_password(password: str, encoded_hash: str) -> bool:
    try:
        algorithm, iteration_text, salt_hex, digest_hex = encoded_hash.split('$')
        iterations = int(iteration_text)
        if algorithm != 'pbkdf2_sha256' or not 100_000 <= iterations <= PASSWORD_ITERATIONS:
            return False
        expected = bytes.fromhex(digest_hex)
        actual = hashlib.pbkdf2_hmac(
            'sha256', password.encode('utf-8'), bytes.fromhex(salt_hex), iterations, dklen=len(expected)
        )
    except (ValueError, TypeError):
        return False
    return hmac.compare_digest(actual, expected)


DUMMY_PASSWORD_HASH = hash_password('not-a-real-account-password')


def require_trusted_origin(request: Request) -> None:
    origin = request.headers.get('origin')
    allowed_origins = {item.strip().rstrip('/') for item in settings.cors_origins.split(',') if item.strip()}
    if origin and origin.rstrip('/') in allowed_origins:
        return
    if (
        request.headers.get('sec-fetch-site') == 'same-origin'
        and request.url.hostname in {'localhost', '127.0.0.1', '::1'}
        and request.headers.get('x-forwarded-host')
    ):
        return
    if not origin or origin.rstrip('/') not in allowed_origins:
        raise HTTPException(403, 'Request origin is not allowed for account access')


def is_local_same_origin_proxy(request: Request) -> bool:
    return (
        request.headers.get('sec-fetch-site') == 'same-origin'
        and request.url.hostname in {'localhost', '127.0.0.1', '::1'}
        and bool(request.headers.get('x-forwarded-host'))
    )


def request_is_secure(request: Request) -> bool:
    if is_local_same_origin_proxy(request):
        forwarded_proto = request.headers.get('x-forwarded-proto', '').split(',')[0].strip()
        return forwarded_proto == 'https'
    return request.url.scheme == 'https'


def require_secure_transport(request: Request) -> None:
    if is_local_same_origin_proxy(request):
        forwarded_host = request.headers.get('x-forwarded-host', '').split(',')[0].strip()
        forwarded_hostname = urlsplit(f'//{forwarded_host}').hostname
        is_loopback_host = forwarded_hostname in {'localhost', '127.0.0.1', '::1'}
        if not request_is_secure(request) and not is_loopback_host:
            raise HTTPException(400, 'Account access requires HTTPS outside this device')
        return
    if request.url.scheme != 'https' and request.url.hostname not in {'localhost', '127.0.0.1', '::1'}:
        raise HTTPException(400, 'Account access requires HTTPS outside this device')


def enforce_rate_limit(request: Request, action: str) -> None:
    client_ip = request.client.host if request.client else 'unknown'
    bucket_key = f'{action}:{client_ip}'
    now = time.monotonic()
    with _rate_limit_lock:
        for key, events in list(_rate_limit_buckets.items()):
            while events and now - events[0] >= RATE_LIMIT_WINDOW:
                events.popleft()
            if not events:
                del _rate_limit_buckets[key]
        events = _rate_limit_buckets.setdefault(bucket_key, deque())
        if len(events) >= RATE_LIMITS[action]:
            raise HTTPException(
                429,
                'Too many account requests. Try again later.',
                headers={'Retry-After': str(RATE_LIMIT_WINDOW)},
            )
        events.append(now)


def account_payload(user: AccountUser) -> dict:
    return {
        'id': user.id,
        'email': user.email,
        'display_name': user.display_name,
        'created_at': user.created_at.isoformat() if user.created_at else None,
    }


def issue_session(user: AccountUser, request: Request, response: Response, db: Session) -> None:
    now = datetime.now(timezone.utc)
    db.execute(delete(AuthSession).where(AuthSession.expires_at < now))
    token = secrets.token_urlsafe(32)
    token_hash = hashlib.sha256(token.encode('ascii')).hexdigest()
    db.add(AuthSession(
        user_id=user.id,
        token_hash=token_hash,
        expires_at=now + timedelta(seconds=SESSION_SECONDS),
    ))
    db.commit()
    response.set_cookie(
        key=SESSION_COOKIE,
        value=token,
        max_age=SESSION_SECONDS,
        httponly=True,
        secure=request_is_secure(request),
        samesite='lax',
        path='/api/v1/auth',
    )


def get_session_user(request: Request, db: Session) -> AccountUser:
    token = request.cookies.get(SESSION_COOKIE)
    if not token:
        raise HTTPException(401, 'Sign in to continue')
    token_hash = hashlib.sha256(token.encode('ascii', errors='ignore')).hexdigest()
    session = db.scalar(select(AuthSession).where(AuthSession.token_hash == token_hash))
    if not session:
        raise HTTPException(401, 'Sign in to continue')
    expires_at = session.expires_at
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if expires_at <= datetime.now(timezone.utc):
        db.delete(session)
        db.commit()
        raise HTTPException(401, 'Your session expired. Sign in again.')
    user = db.get(AccountUser, session.user_id)
    if not user:
        db.delete(session)
        db.commit()
        raise HTTPException(401, 'Sign in to continue')
    return user


@router.post('/register', status_code=201)
def register(payload: RegisterIn, request: Request, response: Response, db: Session = Depends(get_db)):
    require_secure_transport(request)
    require_trusted_origin(request)
    enforce_rate_limit(request, 'register')
    user = AccountUser(
        email=payload.email,
        display_name=payload.display_name,
        password_hash=hash_password(payload.password),
    )
    db.add(user)
    try:
        db.flush()
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(409, 'An account with this email already exists') from error
    issue_session(user, request, response, db)
    db.refresh(user)
    return account_payload(user)


@router.post('/login')
def login(payload: LoginIn, request: Request, response: Response, db: Session = Depends(get_db)):
    require_secure_transport(request)
    require_trusted_origin(request)
    enforce_rate_limit(request, 'login')
    user = db.scalar(select(AccountUser).where(AccountUser.email == payload.email))
    stored_hash = user.password_hash if user else DUMMY_PASSWORD_HASH
    if not verify_password(payload.password, stored_hash) or not user:
        raise HTTPException(401, 'Email or password is incorrect')
    issue_session(user, request, response, db)
    return account_payload(user)


@router.get('/me')
def me(request: Request, db: Session = Depends(get_db)):
    require_secure_transport(request)
    require_trusted_origin(request)
    return account_payload(get_session_user(request, db))


@router.patch('/profile')
def update_profile(
    payload: ProfileNameIn,
    request: Request,
    db: Session = Depends(get_db),
):
    require_secure_transport(request)
    require_trusted_origin(request)
    user = get_session_user(request, db)
    user.display_name = payload.display_name
    db.commit()
    db.refresh(user)
    return account_payload(user)


@router.post('/logout', status_code=204)
def logout(request: Request, response: Response, db: Session = Depends(get_db)):
    require_secure_transport(request)
    require_trusted_origin(request)
    token = request.cookies.get(SESSION_COOKIE)
    if token:
        token_hash = hashlib.sha256(token.encode('ascii', errors='ignore')).hexdigest()
        session = db.scalar(select(AuthSession).where(AuthSession.token_hash == token_hash))
        if session:
            db.delete(session)
            db.commit()
    response.delete_cookie(
        key=SESSION_COOKIE,
        httponly=True,
        secure=request_is_secure(request),
        samesite='lax',
        path='/api/v1/auth',
    )
