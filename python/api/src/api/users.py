"""The caller as a `users` row (D-105, D-170): the token's `sub` is the GitHub user id, and the row
is inserted on the caller's first write. Shared by the contest import and the Contest page's
writes, so the import can call the page's pick writer without a circular import (TASK-078)."""

from __future__ import annotations

from fastapi import HTTPException
from sqlalchemy import Connection, text


def github_id(subject: str) -> int:
    """The token's `sub` is the GitHub user id (D-105); anything else gets the API's one 401."""
    if not subject.isdigit():
        raise HTTPException(401, "Not authenticated", headers={"WWW-Authenticate": "Bearer"})
    return int(subject)


def upsert_user(conn: Connection, subject: str) -> int:
    """The `users` row for the token's GitHub id, inserted on the first write (D-170)."""
    return conn.execute(
        text(
            "INSERT INTO users (github_id) VALUES (:g)"
            " ON CONFLICT (github_id) DO UPDATE SET github_id = EXCLUDED.github_id RETURNING id"
        ),
        {"g": github_id(subject)},
    ).scalar_one()
