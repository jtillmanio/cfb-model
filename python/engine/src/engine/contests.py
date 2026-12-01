"""Create a contest for a GitHub account (TASK-075): `engine contest add`.

Production starts with no `users` row and no `contests` row, and nothing in the app creates one
("Add contest" isn't designed), so every contest import route 404s until this has run (D-172).
The user is upserted by `github_id`, the API token's `sub` (D-170), as the contest API does on its
first write; the contest is inserted once per user and name, with its platform's preset rules.
The GitHub id is an argument, never a constant: a personal id stays out of git (D-170).
"""

from __future__ import annotations

from sqlalchemy import Connection, text

from engine.core.contest_rules import SPLASH_PRESET, ContestRules

# The rules a new contest gets, by platform. Splash is a preset, not the design center (D-113).
PRESETS: dict[str, ContestRules] = {"splash": SPLASH_PRESET}


def add_contest(
    conn: Connection, *, github_id: int, name: str, platform: str, season: int
) -> tuple[int, bool]:
    """Upsert the user and insert its live contest called `name` unless one exists. Returns the
    contest's id and whether this call created it. Runs in the caller's transaction."""
    if isinstance(github_id, bool) or not isinstance(github_id, int) or github_id <= 0:
        raise ValueError(f"the GitHub id must be a positive integer, not {github_id!r}")
    rules = PRESETS[platform]
    user_id = conn.execute(
        text(
            "INSERT INTO users (github_id) VALUES (:g)"
            " ON CONFLICT (github_id) DO UPDATE SET github_id = EXCLUDED.github_id RETURNING id"
        ),
        {"g": github_id},
    ).scalar_one()
    created = conn.execute(
        text(
            "INSERT INTO contests (user_id, name, platform, season, rules)"
            " VALUES (:u, :name, :platform, :season, CAST(:rules AS jsonb))"
            " ON CONFLICT (user_id, name) WHERE deleted_at IS NULL DO NOTHING RETURNING id"
        ),
        {
            "u": user_id,
            "name": name,
            "platform": platform,
            "season": season,
            "rules": rules.model_dump_json(),
        },
    ).scalar_one_or_none()
    if created is not None:
        return created, True
    existing = conn.execute(
        text("SELECT id FROM contests WHERE user_id = :u AND name = :name AND deleted_at IS NULL"),
        {"u": user_id, "name": name},
    ).scalar_one()
    return existing, False
