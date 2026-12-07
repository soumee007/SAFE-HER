import logging
from pathlib import Path

from sqlalchemy import create_engine, text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from .settings import settings

logger = logging.getLogger(__name__)
SQLITE_FALLBACK = f"sqlite:///{Path(__file__).resolve().parent.parent / 'safeher-local.db'}"


class Base(DeclarativeBase):
    pass


def _build_engine():
    url = settings.database_url
    if url.startswith('postgresql'):
        candidate = create_engine(url, pool_pre_ping=True, connect_args={'connect_timeout': 3})
        try:
            with candidate.connect() as connection:
                connection.execute(text('SELECT 1'))
            return candidate, 'postgresql'
        except SQLAlchemyError:
            logger.warning('PostgreSQL unreachable; using local SQLite database at %s', SQLITE_FALLBACK)
            candidate.dispose()
            url = SQLITE_FALLBACK
    kwargs = {'connect_args': {'check_same_thread': False}} if url.startswith('sqlite') else {'pool_pre_ping': True}
    return create_engine(url, **kwargs), url.split(':', 1)[0]


engine, DATABASE_BACKEND = _build_engine()
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
