"""`python -m db worktree-slot`: give this git worktree its own test database and e2e ports, so two
sessions' tests never touch each other's rows or servers (D-196). Worktree setup runs it
(`workflow.worktreeSetup` in .claude/kit.json); running it again keeps the claim.

The main checkout is left alone: it keeps .env.local's TEST_DATABASE_URL and the default ports.
A worktree claims slot n (2 to 9): database `<main test database>_<n>` on the same server, and
every e2e port moved by 10 × (n − 1) (web/e2e/test-env.ts). It reads the main checkout's
.env.local and the other worktrees' .env.worktree, lists the test server's databases (read only)
and writes only this worktree's .env.worktree. It creates no database."""

from __future__ import annotations

import argparse
import io
import subprocess
from collections.abc import Sequence
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import urlsplit

from dotenv import dotenv_values
from sqlalchemy import text

from db.config import (
    WORKTREE_ENV,
    UnsafeDatabaseError,
    database_identity,
    repo_root,
    resolve_test_database_url,
)
from db.session import make_engine

FIRST_SLOT = 2
LAST_SLOT = 9
OFFSET_VAR = "E2E_PORT_OFFSET"


class NoSlot(RuntimeError):
    """No test database can be claimed for this worktree."""


@dataclass(frozen=True)
class Slot:
    database: str
    url: str
    port_offset: int


def _values(env_text: str) -> dict[str, str]:
    return {k: v for k, v in dotenv_values(stream=io.StringIO(env_text)).items() if v}


def claim_slot(main_env: str, other_claims: Sequence[str], existing: Sequence[str]) -> Slot:
    """The first slot whose database exists and that no other checkout names, by database or
    by ports. `main_env` and `other_claims` are env files' text, `existing` database names."""
    env = _values(main_env)
    try:
        base = resolve_test_database_url(env)
    except UnsafeDatabaseError as error:
        raise NoSlot(f"The main checkout's .env.local: {error}") from None

    claims = [_values(claim) for claim in other_claims]
    taken = {database_identity(c["TEST_DATABASE_URL"]) for c in claims if "TEST_DATABASE_URL" in c}
    taken_offsets = {c.get(OFFSET_VAR) for c in claims}
    parts = urlsplit(base)
    name = parts.path.lstrip("/")

    for n in range(FIRST_SLOT, LAST_SLOT + 1):
        slot = Slot(f"{name}_{n}", parts._replace(path=f"/{name}_{n}").geturl(), 10 * (n - 1))
        if (
            slot.database in existing
            and database_identity(slot.url) not in taken
            and str(slot.port_offset) not in taken_offsets
        ):
            return slot

    missing = next(
        (
            f"{name}_{n}"
            for n in range(FIRST_SLOT, LAST_SLOT + 1)
            if f"{name}_{n}" not in existing
        ),
        None,
    )
    advice = (
        f"Create the database {missing} on the test server, or remove a finished worktree."
        if missing
        else "Remove a finished worktree."
    )
    raise NoSlot(f"No free test database: every one is claimed by another checkout. {advice}")


def worktrees(root: Path) -> list[Path]:
    """Every checkout of this repository, the main one first."""
    listing = subprocess.run(
        ["git", "-C", str(root), "worktree", "list", "--porcelain"],
        check=True,
        capture_output=True,
        encoding="utf-8",
    ).stdout
    return [
        Path(line.removeprefix("worktree "))
        for line in listing.splitlines()
        if line.startswith("worktree ")
    ]


def databases(url: str) -> list[str]:
    with make_engine(url).connect() as conn:
        rows = conn.execute(text("SELECT datname FROM pg_database WHERE NOT datistemplate"))
        return [row[0] for row in rows]


def _read(path: Path) -> str:
    return path.read_text(encoding="utf-8-sig") if path.is_file() else ""


def run(root: Path) -> None:
    main, *others = worktrees(root)
    if root.resolve() == main.resolve():
        print("worktree-slot: the main checkout keeps .env.local's test database; nothing to do.")
        return

    mine = root / WORKTREE_ENV
    kept = _values(_read(mine))
    if "TEST_DATABASE_URL" in kept:
        database = urlsplit(kept["TEST_DATABASE_URL"]).path.lstrip("/")
        print(f"worktree-slot: keeping {WORKTREE_ENV} ({database}).")
        return

    main_env = _read(main / ".env.local")
    claims = [_read(w / WORKTREE_ENV) for w in others if w.resolve() != root.resolve()]
    base = _values(main_env).get("TEST_DATABASE_URL")
    slot = claim_slot(main_env, claims, databases(base) if base else [])
    mine.write_text(
        "# Written by `python -m db worktree-slot`: this worktree's own test database and e2e\n"
        "# ports (D-196). Never commit it. Delete it to give the slot back.\n"
        f'TEST_DATABASE_URL="{slot.url}"\n'
        f"{OFFSET_VAR}={slot.port_offset}\n",
        encoding="utf-8",
    )
    print(
        f"worktree-slot: this worktree uses the database {slot.database} and e2e ports "
        f"+{slot.port_offset}. Before its first tests: pnpm db:migrate:test, then pnpm db:seed."
    )


def add_command(commands: argparse._SubParsersAction[argparse.ArgumentParser]) -> None:
    parser = commands.add_parser("worktree-slot", help="Own test database and e2e ports")

    def command(_: argparse.Namespace) -> None:
        try:
            run(repo_root())
        except NoSlot as error:
            raise SystemExit(f"worktree-slot: {error}") from None

    parser.set_defaults(func=command)
