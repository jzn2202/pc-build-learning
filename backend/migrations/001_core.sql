CREATE TABLE settings (
    id INTEGER PRIMARY KEY CHECK(id=1),
    theme TEXT NOT NULL CHECK(theme IN ('light','dark','system')),
    generation TEXT NOT NULL
);
INSERT INTO settings VALUES(1,'system',lower(hex(randomblob(16))));
