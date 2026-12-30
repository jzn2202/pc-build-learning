CREATE TABLE market_imports (
    version INTEGER PRIMARY KEY CHECK(version > 1),
    digest TEXT NOT NULL UNIQUE,
    package TEXT NOT NULL,
    applied TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
