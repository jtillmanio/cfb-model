"""Each git worktree gets its own test database and e2e ports (db.worktree_slot, D-196).

No database here: the slot choice is pure, and the database listing is faked."""

import os

import pytest

import db.config as config
import db.worktree_slot as worktree_slot
from db.config import WORKTREE_ENV, load_env, resolve_test_database_url
from db.worktree_slot import claim_slot

BASE = "postgresql://u:p@ep-test-2.c-6.us-east-2.aws.neon.tech/neondb?sslmode=require"
DEV = "postgresql://u:p@ep-dev-1-pooler.c-6.us-east-2.aws.neon.tech/neondb?sslmode=require"
MAIN_ENV = f"DATABASE_URL={DEV}\nTEST_DATABASE_URL={BASE}\n"
EXISTING = ["neondb", "neondb_2", "neondb_3"]


def url(n: int) -> str:
    return BASE.replace("/neondb?", f"/neondb_{n}?")


def claim_text(n: int) -> str:
    return f'TEST_DATABASE_URL="{url(n)}"\nE2E_PORT_OFFSET={(n - 1) * 10}\n'


def test_the_first_worktree_gets_slot_2_on_the_same_server():
    slot = claim_slot(MAIN_ENV, [], EXISTING)
    assert (slot.database, slot.url, slot.port_offset) == ("neondb_2", url(2), 10)


def test_a_slot_another_worktree_names_is_skipped():
    slot = claim_slot(MAIN_ENV, [claim_text(2)], EXISTING)
    assert (slot.database, slot.port_offset) == ("neondb_3", 20)


def test_a_claim_through_the_pooled_host_still_counts():
    pooled = claim_text(2).replace("ep-test-2.", "ep-test-2-pooler.")
    pooled = pooled.replace("OFFSET=10", "OFFSET=90")
    assert claim_slot(MAIN_ENV, [pooled], EXISTING).database == "neondb_3"


def test_a_port_offset_another_worktree_names_is_skipped():
    elsewhere = 'TEST_DATABASE_URL="postgresql://u:p@other/neondb_9"\nE2E_PORT_OFFSET=10\n'
    assert claim_slot(MAIN_ENV, [elsewhere], EXISTING).database == "neondb_3"


def test_no_free_database_names_the_one_to_create():
    with pytest.raises(worktree_slot.NoSlot, match="neondb_3"):
        claim_slot(MAIN_ENV, [claim_text(2)], ["neondb", "neondb_2"])


@pytest.mark.parametrize("main_env", ["", f"DATABASE_URL={DEV}\n"])
def test_refuses_when_the_main_checkout_has_no_test_url(main_env):
    with pytest.raises(worktree_slot.NoSlot, match="TEST_DATABASE_URL"):
        claim_slot(main_env, [], EXISTING)


def test_refuses_when_the_main_test_url_is_the_dev_database():
    main_env = f"DATABASE_URL={DEV}\nTEST_DATABASE_URL={DEV}\n"
    with pytest.raises(worktree_slot.NoSlot, match="same database"):
        claim_slot(main_env, [], EXISTING)


# ─── The command ─────────────────────────────────────────────────────────────────────────────


@pytest.fixture
def checkouts(tmp_path, monkeypatch):
    main, one, two = (tmp_path / name for name in ("main", "one", "two"))
    for path in (main, one, two):
        path.mkdir()
    (main / ".env.local").write_text(MAIN_ENV, encoding="utf-8")
    monkeypatch.setattr(worktree_slot, "worktrees", lambda _: [main, one, two])
    monkeypatch.setattr(worktree_slot, "databases", lambda _: EXISTING)
    return main, one, two


def test_the_main_checkout_is_left_alone(checkouts, capsys):
    main, _, _ = checkouts
    worktree_slot.run(main)
    assert not (main / WORKTREE_ENV).exists()
    assert "main checkout" in capsys.readouterr().out


def test_two_worktrees_get_different_databases_and_ports(checkouts, capsys):
    _, one, two = checkouts
    worktree_slot.run(one)
    worktree_slot.run(two)
    assert "neondb_2" in (one / WORKTREE_ENV).read_text(encoding="utf-8")
    assert "E2E_PORT_OFFSET=20" in (two / WORKTREE_ENV).read_text(encoding="utf-8")
    assert "u:p" not in capsys.readouterr().out


def test_running_again_keeps_the_claim(checkouts, monkeypatch):
    _, one, _ = checkouts
    worktree_slot.run(one)
    before = (one / WORKTREE_ENV).read_text(encoding="utf-8")
    monkeypatch.setattr(worktree_slot, "databases", lambda _: pytest.fail("listed again"))
    worktree_slot.run(one)
    assert (one / WORKTREE_ENV).read_text(encoding="utf-8") == before


# ─── load_env ────────────────────────────────────────────────────────────────────────────────


@pytest.fixture
def root(tmp_path, monkeypatch):
    monkeypatch.setattr(config, "_REPO_ROOT", tmp_path)
    saved = dict(os.environ)
    for name in ("TEST_DATABASE_URL", "DATABASE_URL", "DATABASE_URL_UNPOOLED"):
        os.environ.pop(name, None)
    (tmp_path / ".env.local").write_text(MAIN_ENV, encoding="utf-8")
    yield tmp_path
    os.environ.clear()
    os.environ.update(saved)


def test_the_worktree_file_wins_over_env_local(root):
    (root / WORKTREE_ENV).write_text(claim_text(2), encoding="utf-8")
    load_env()
    assert resolve_test_database_url() == url(2)


def test_without_the_worktree_file_env_local_is_used(root):
    load_env()
    assert resolve_test_database_url() == BASE


def test_a_variable_already_set_beats_the_worktree_file(root):
    (root / WORKTREE_ENV).write_text(claim_text(2), encoding="utf-8")
    os.environ["TEST_DATABASE_URL"] = url(7)
    load_env()
    assert os.environ["TEST_DATABASE_URL"] == url(7)


def test_the_worktree_file_sets_only_the_test_url(root):
    (root / WORKTREE_ENV).write_text(f"DATABASE_URL={url(2)}\n", encoding="utf-8")
    load_env()
    assert os.environ["DATABASE_URL"] == DEV


def test_the_guard_still_refuses_a_worktree_url_that_names_the_dev_database(root):
    (root / WORKTREE_ENV).write_text(f"TEST_DATABASE_URL={DEV}\n", encoding="utf-8")
    load_env()
    with pytest.raises(config.UnsafeDatabaseError, match="same database"):
        resolve_test_database_url()
