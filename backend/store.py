import hashlib
from contextlib import contextmanager
from pathlib import Path
import sqlite3

MIGRATIONS = Path(__file__).parent / "migrations"


@contextmanager
def database(path, *, write=False):
    db = sqlite3.connect(path, timeout=5, isolation_level=None)
    db.row_factory = sqlite3.Row
    try:
        db.execute("PRAGMA foreign_keys=ON")
        db.execute("BEGIN IMMEDIATE" if write else "BEGIN")
        yield db
        db.commit()
    except BaseException:
        db.rollback()
        raise
    finally:
        db.close()


def initialize(path):
    with database(path, write=True) as db:
        db.execute("""CREATE TABLE IF NOT EXISTS schema_versions(
            number INTEGER PRIMARY KEY, checksum TEXT NOT NULL, applied TEXT DEFAULT CURRENT_TIMESTAMP)""")
        applied = dict(db.execute("SELECT number, checksum FROM schema_versions"))
        migrations = sorted(MIGRATIONS.glob("*.sql"))
        if set(applied) != set(range(1, len(applied)+1)) or len(applied) > len(migrations):
            raise RuntimeError("数据库版本不兼容")
        for version, file in enumerate(migrations, 1):
            sql = file.read_text("utf8")
            digest = hashlib.sha256(sql.encode()).hexdigest()
            if version in applied:
                if applied[version] != digest:
                    raise RuntimeError(f"迁移文件已变更 {file.name}")
                continue
            statement = ""
            for line in sql.splitlines(keepends=True):
                statement += line
                if sqlite3.complete_statement(statement):
                    db.execute(statement)
                    statement = ""
            if statement.strip():
                raise RuntimeError(f"迁移语句不完整 {file.name}")
            db.execute("INSERT INTO schema_versions(number,checksum) VALUES(?,?)", (version, digest))
        return len(migrations)
