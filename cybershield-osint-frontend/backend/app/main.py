import logging
import json
import re
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from typing import Optional

from fastapi import Depends, FastAPI, Header, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from sqlalchemy import desc, select, text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from .db import DATABASE_BACKEND, Base, engine, get_db
from .auth import router as auth_router
from .deepfake import ai_vision_available, router as deepfake_router
from .image_inspection import router as image_inspection_router
from .models import AuditLog, SathiEntry
from .settings import settings

logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(_: FastAPI):
    try:
        Base.metadata.create_all(bind=engine)
    except SQLAlchemyError:
        logger.exception('PostgreSQL is unavailable; starting API in degraded mode')
    yield


app = FastAPI(
    title='SAFE HER API',
    version='1.0.0',
    description='Independent safety-support API. Not a government or emergency service.',
    lifespan=lifespan,
)
app.include_router(image_inspection_router)
app.include_router(deepfake_router)
app.include_router(auth_router)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[origin.strip() for origin in settings.cors_origins.split(',')],
    allow_origin_regex=r'^https?://(?:localhost|127\.0\.0\.1|10(?:\.\d{1,3}){3}|192\.168(?:\.\d{1,3}){2}|172\.(?:1[6-9]|2\d|3[01])(?:\.\d{1,3}){2})(:\d+)?$',
    allow_credentials=True,
    allow_methods=['GET', 'POST', 'PATCH', 'DELETE'],
    allow_headers=['Content-Type', 'X-API-Key'],
)

COLLECTIONS = {'profiles', 'reminders', 'contacts', 'activity', 'emergencies', 'items'}


def access_guard(x_api_key: Optional[str] = Header(default=None)):
    expected = settings.sathi_api_key
    if not expected:
        raise HTTPException(503, 'SATHI_API_KEY must be configured before using the personal-data API')
    if x_api_key != expected:
        raise HTTPException(401, 'Valid API key required')
    return 'local-operator'


def validate_profile_id(value: str):
    if not re.fullmatch(r'[A-Za-z0-9_-]{8,128}', value or ''):
        raise HTTPException(400, 'A valid SATHI profile ID is required')
    return value


def audit(db: Session, actor: str, action: str, resource: str, resource_id: int, details=None):
    db.add(AuditLog(
        actor=actor,
        action=action,
        resource_type=resource,
        resource_id=str(resource_id),
        details=details or {},
    ))


@app.get('/')
def root():
    return {
        'name': 'SAFE HER API',
        'message': 'API is running',
        'timestamp': datetime.now(timezone.utc).isoformat(),
    }


@app.get('/api/v1/health')
def health(db: Session = Depends(get_db)):
    try:
        db.execute(text('SELECT 1'))
    except SQLAlchemyError as error:
        logger.warning('Health check could not reach PostgreSQL', exc_info=error)
        raise HTTPException(503, 'API is running, but PostgreSQL is unavailable') from error
    return {
        'api': 'healthy',
        'database': 'connected',
        'database_backend': DATABASE_BACKEND,
        'ai_engine': 'connected' if ai_vision_available() else 'forensics_only',
        'deepfake_engine': 'active',
        'police_integration': 'not_configured',
    }


@app.get('/api/v1/modules')
def modules():
    return {
        'modules': [
            {'id': 'safety_support', 'status': 'prototype_local', 'capability': 'User-controlled safety guidance and local drafts.'},
            {'id': 'file_properties', 'status': 'available', 'capability': 'Limited file signature, size and PNG-dimension checks.'},
            {'id': 'fraud_monitoring', 'status': 'report_preparation_only', 'capability': 'User-led report preparation only; no live feeds, bank access, risk scoring or account actions.'},
            {'id': 'deepfake_analysis', 'status': 'available', 'capability': (
                'Real-time deepfake likelihood from image forensics (ELA, noise, spectrum, metadata)'
                + (' plus AI vision review' if ai_vision_available() else '')
                + '. Probabilistic indicator only; no person identification and media is not stored.'
            )},
            {'id': 'police_reporting', 'status': 'official_links_only', 'capability': 'External official links and locally prepared drafts only; no direct authority submission.'},
            {'id': 'otp_identity', 'status': 'provider_required', 'capability': 'Requires an approved verification provider and server-side credentials; no SMS or identity checks are active.'},
        ],
    }


def serialize_entry(entry: SathiEntry):
    return {
        'id': entry.id,
        'profile_id': entry.profile_id,
        'collection': entry.collection,
        'entry_type': entry.entry_type,
        'title': entry.title,
        'details': entry.details or {},
        'scheduled_at': entry.scheduled_at.isoformat() if entry.scheduled_at else None,
        'acknowledged_at': entry.acknowledged_at.isoformat() if entry.acknowledged_at else None,
        'created_at': entry.created_at.isoformat() if entry.created_at else None,
    }


class SathiEntryIn(BaseModel):
    profile_id: str = Field(min_length=8, max_length=128, pattern='^[A-Za-z0-9_-]+$')
    collection: str = Field(min_length=1, max_length=32)
    entry_type: str = Field(min_length=1, max_length=48)
    title: str = Field(min_length=1, max_length=240)
    details: dict = Field(default_factory=dict)
    scheduled_at: datetime | None = None


class SathiAcknowledgeIn(BaseModel):
    profile_id: str = Field(min_length=8, max_length=128, pattern='^[A-Za-z0-9_-]+$')


@app.get('/api/v1/sathi/entries')
def list_entries(
    collection: str,
    profile_id: str,
    limit: int = Query(300, ge=1, le=500),
    db: Session = Depends(get_db),
    actor=Depends(access_guard),
):
    validate_profile_id(profile_id)
    if collection not in COLLECTIONS:
        raise HTTPException(400, 'Unsupported SATHI collection')
    entries = db.scalars(
        select(SathiEntry)
        .where(SathiEntry.profile_id == profile_id, SathiEntry.collection == collection)
        .order_by(desc(SathiEntry.created_at))
        .limit(limit)
    ).all()
    return [serialize_entry(entry) for entry in entries]


@app.post('/api/v1/sathi/entries')
def create_entry(payload: SathiEntryIn, db: Session = Depends(get_db), actor=Depends(access_guard)):
    validate_profile_id(payload.profile_id)
    if payload.collection not in COLLECTIONS:
        raise HTTPException(400, 'Unsupported SATHI collection')
    if not payload.title.strip():
        raise HTTPException(400, 'Entry title cannot be blank')
    if len(json.dumps(payload.details, ensure_ascii=False)) > 8000:
        raise HTTPException(413, 'SATHI entry details exceed the 8 KB limit')

    entry = SathiEntry(
        profile_id=payload.profile_id,
        collection=payload.collection,
        entry_type=payload.entry_type,
        title=payload.title.strip(),
        details=payload.details,
        scheduled_at=payload.scheduled_at,
    )
    db.add(entry)
    db.flush()
    audit(db, actor, 'sathi.entry.create', payload.collection, entry.id, {'entry_type': payload.entry_type})
    if payload.collection != 'activity':
        activity_title = {
            'profiles': 'Profile updated',
            'reminders': 'Reminder saved',
            'contacts': 'Trusted contact saved',
            'emergencies': 'Help request saved',
            'items': 'Item note saved',
        }[payload.collection]
        db.add(SathiEntry(
            profile_id=payload.profile_id,
            collection='activity',
            entry_type='entry_created',
            title=activity_title,
            details={'entry_id': entry.id, 'collection': payload.collection},
        ))
    db.commit()
    db.refresh(entry)
    return serialize_entry(entry)


@app.patch('/api/v1/sathi/entries/{entry_id}/acknowledge')
def acknowledge_entry(
    entry_id: int,
    payload: SathiAcknowledgeIn,
    db: Session = Depends(get_db),
    actor=Depends(access_guard),
):
    validate_profile_id(payload.profile_id)
    entry = db.get(SathiEntry, entry_id)
    if not entry or entry.profile_id != payload.profile_id:
        raise HTTPException(404, 'SATHI entry not found')
    if entry.collection != 'reminders':
        raise HTTPException(400, 'Only reminders can be acknowledged')
    if not entry.acknowledged_at:
        entry.acknowledged_at = datetime.now(timezone.utc)
        db.add(SathiEntry(
            profile_id=entry.profile_id,
            collection='activity',
            entry_type='reminder_acknowledged',
            title='Reminder acknowledged',
            details={'entry_id': entry.id},
        ))
        audit(db, actor, 'sathi.reminder.acknowledge', 'reminder', entry.id)
    db.commit()
    db.refresh(entry)
    return serialize_entry(entry)


@app.delete('/api/v1/sathi/entries/{entry_id}')
def delete_entry(
    entry_id: int,
    profile_id: str,
    db: Session = Depends(get_db),
    actor=Depends(access_guard),
):
    validate_profile_id(profile_id)
    entry = db.get(SathiEntry, entry_id)
    if not entry or entry.profile_id != profile_id:
        raise HTTPException(404, 'SATHI entry not found')
    audit(db, actor, 'sathi.entry.delete', entry.collection, entry.id)
    db.delete(entry)
    db.commit()
    return {'deleted': True, 'id': entry_id}
