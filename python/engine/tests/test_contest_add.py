"""`engine contest add` (TASK-075): the owner's user and contest, created once, with the Splash
preset's rules. Production starts with neither, and every contest import route 404s until a
contest exists (D-172). The CLI tests commit to the test DB, so each uses its own GitHub id far
above the fixture's (4242) and deletes its rows afterwards."""

from __future__ import annotations

import secrets
from collections.abc import Iterator

import pytest
from sqlalchemy import Connection, text

from db.session import make_engine
from engine import cli
from engine.contests import add_contest
from engine.core.contest_rules import SPLASH_PRESET, ContestRules

NAME = "Splash work league"


def _rows(url: str, github_id: int) -> list[dict[str, object]]:
    with make_engine(url).connect() as conn:
        return [
            dict(r._mapping)
            for r in conn.execute(
                text(
                    "SELECT c.name, c.platform, c.season, c.rules, c.deleted_at FROM contests c"
                    " JOIN users u ON u.id = c.user_id WHERE u.github_id = :g ORDER BY c.id"
                ),
                {"g": github_id},
            )
        ]


def _users(url: str, github_id: int) -> int:
    with make_engine(url).connect() as conn:
        return conn.execute(
            text("SELECT count(*) FROM users WHERE github_id = :g"), {"g": github_id}
        ).scalar_one()


@pytest.fixture
def github_id(test_db_url: str, monkeypatch: pytest.MonkeyPatch) -> Iterator[int]:
    """A GitHub id no other test uses; its user and contests are deleted afterwards."""
    monkeypatch.delenv("LIVE", raising=False)
    monkeypatch.setattr(cli, "load_env", lambda: None)  # conftest's test_db_url loaded it
    gid = 10**12 + secrets.randbelow(10**12)
    try:
        yield gid
    finally:
        with make_engine(test_db_url).begin() as conn:
            conn.execute(
                text(
                    "DELETE FROM contests WHERE user_id IN"
                    " (SELECT id FROM users WHERE github_id = :g)"
                ),
                {"g": gid},
            )
            conn.execute(text("DELETE FROM users WHERE github_id = :g"), {"g": gid})


def _add(github_id: str | int, *extra: str) -> None:
    cli.main(
        [
            "contest", "add", "--github-id", str(github_id), "--name", NAME,
            "--platform", "splash", "--season", "2026", *extra,
        ]
    )  # fmt: skip


def test_contest_add_creates_the_user_and_contest_once(
    github_id: int, test_db_url: str, capsys: pytest.CaptureFixture[str]
):
    """AC-1: the first run upserts the user and inserts one live contest; the second inserts
    nothing and says the contest exists."""
    _add(github_id, "--target", "test")
    first = capsys.readouterr().out
    _add(github_id, "--target", "test")
    second = capsys.readouterr().out

    assert "Created" in first and NAME in first
    assert "already exists" in second and "nothing written" in second
    assert _users(test_db_url, github_id) == 1
    rows = _rows(test_db_url, github_id)
    assert len(rows) == 1
    assert rows[0]["name"] == NAME
    assert rows[0]["platform"] == "splash"
    assert rows[0]["season"] == 2026
    assert rows[0]["deleted_at"] is None


def test_the_stored_rules_are_the_splash_preset(github_id: int, test_db_url: str):
    """AC-2: the rules column validates as ContestRules and equals SPLASH_PRESET."""
    _add(github_id, "--target", "test")

    (row,) = _rows(test_db_url, github_id)
    assert ContestRules.model_validate(row["rules"]) == SPLASH_PRESET


@pytest.mark.parametrize("bad", ["abc", "0", "-5", "1.5", "12abc", ""])
def test_a_github_id_that_is_not_a_positive_integer_is_refused(
    bad: str, github_id: int, test_db_url: str, capsys: pytest.CaptureFixture[str]
):
    """AC-3: a usage error (exit 2) before anything connects, so nothing is written."""
    with pytest.raises(SystemExit) as exc:
        _add(bad, "--target", "test")

    assert exc.value.code == 2
    assert "positive integer" in capsys.readouterr().err
    with make_engine(test_db_url).connect() as conn:
        assert conn.execute(
            text("SELECT count(*) FROM contests WHERE name = :n AND user_id NOT IN"
                 " (SELECT id FROM users WHERE github_id = 4242)"),
            {"n": NAME},
        ).scalar_one() == 0  # fmt: skip


@pytest.mark.parametrize("bad", [0, -5])
def test_add_contest_refuses_a_non_positive_id(bad: int, db_conn: Connection):
    """AC-3, below the CLI: the function refuses too, before it writes a user."""
    before = db_conn.execute(text("SELECT count(*) FROM users")).scalar_one()

    with pytest.raises(ValueError, match="positive integer"):
        add_contest(db_conn, github_id=bad, name=NAME, platform="splash", season=2026)

    assert db_conn.execute(text("SELECT count(*) FROM users")).scalar_one() == before


def test_add_contest_reports_whether_it_created_the_contest(db_conn: Connection):
    gid = 10**12 + secrets.randbelow(10**12)
    first = add_contest(db_conn, github_id=gid, name=NAME, platform="splash", season=2026)
    second = add_contest(db_conn, github_id=gid, name=NAME, platform="splash", season=2026)

    assert first[1] is True and second == (first[0], False)


def test_env_file_is_only_for_the_live_target(github_id: int, capsys: pytest.CaptureFixture[str]):
    with pytest.raises(SystemExit) as exc:
        _add(github_id, "--target", "test", "--env-file", "some.env")

    assert exc.value.code == 2
    assert "--env-file is only for --target live" in capsys.readouterr().err


def test_the_live_target_needs_the_production_url(
    github_id: int, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
):
    """Production is reached only through an explicit env file or the variable a workflow sets;
    without either the command refuses (exit 2) and connects nowhere."""
    monkeypatch.delenv("PRODUCTION_DATABASE_URL_UNPOOLED", raising=False)

    with pytest.raises(SystemExit) as exc:
        _add(github_id, "--target", "live")

    assert exc.value.code == 2
    assert "PRODUCTION_DATABASE_URL_UNPOOLED" in capsys.readouterr().err


def test_the_test_target_is_refused_under_live(
    github_id: int, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
):
    monkeypatch.setenv("LIVE", "true")

    with pytest.raises(SystemExit) as exc:
        _add(github_id, "--target", "test")

    assert exc.value.code == 2
    assert "LIVE is set" in capsys.readouterr().err
