-- SATHI personal entries and audit history. SQLAlchemy models are the runtime source of truth.
CREATE TABLE audit_logs (
    id BIGSERIAL PRIMARY KEY,
    actor VARCHAR(120) NOT NULL,
    action VARCHAR(120) NOT NULL,
    resource_type VARCHAR(80) NOT NULL,
    resource_id VARCHAR(120),
    details JSONB NOT NULL DEFAULT '{}',
    created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE sathi_entries (
    id BIGSERIAL PRIMARY KEY,
    profile_id VARCHAR(128) NOT NULL,
    collection VARCHAR(32) NOT NULL,
    entry_type VARCHAR(48) NOT NULL,
    title VARCHAR(240) NOT NULL,
    details JSONB NOT NULL DEFAULT '{}',
    scheduled_at TIMESTAMPTZ,
    acknowledged_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX ix_sathi_entries_profile_id ON sathi_entries(profile_id);
CREATE INDEX ix_sathi_entries_collection ON sathi_entries(collection);
CREATE INDEX ix_sathi_entries_profile_collection_created
    ON sathi_entries(profile_id, collection, created_at);
