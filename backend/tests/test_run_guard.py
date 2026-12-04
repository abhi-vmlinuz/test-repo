"""Tests for the coding Run guards in server.py.

Run is interactive and repeatable; Submit is authoritative. These guard the two
properties that keep Run from starving Submit: one in-flight run per user, and a
short cache keyed only by what changes the program's behaviour.
"""

import server


def _case(**overrides):
    tc = {"id": 1, "input": "1 2\n", "expected": "3\n", "points": 10, "is_hidden": False}
    tc.update(overrides)
    return tc


def test_cache_key_ignores_admin_only_fields():
    # points and is_hidden change scoring and display, not execution.
    a = server._run_cache_key("x", "python", None, [_case(points=10)], 1000)
    b = server._run_cache_key("x", "python", None, [_case(points=99, is_hidden=True)], 1000)
    assert a == b


def test_cache_key_changes_with_program_input_or_limit():
    base = server._run_cache_key("x", "python", None, [_case()], 1000)
    assert server._run_cache_key("y", "python", None, [_case()], 1000) != base
    assert server._run_cache_key("x", "c", None, [_case()], 1000) != base
    assert server._run_cache_key("x", "python", "9\n", [_case()], 1000) != base
    assert server._run_cache_key("x", "python", None, [_case(input="9\n")], 1000) != base
    assert server._run_cache_key("x", "python", None, [_case()], 2000) != base


def test_cache_roundtrip_and_expiry():
    server._run_cache.clear()
    try:
        server._run_cache_put("k", {"stdout": "hi"})
        assert server._run_cache_get("k") == {"stdout": "hi"}

        # Expired entries are dropped on read, not served stale.
        server._run_cache["k"] = (0, {"stdout": "hi"})
        assert server._run_cache_get("k") is None
        assert "k" not in server._run_cache
    finally:
        server._run_cache.clear()


def test_cache_is_bounded():
    server._run_cache.clear()
    try:
        for i in range(server.RUN_CACHE_MAX_ENTRIES + 10):
            server._run_cache_put(f"k{i}", {"i": i})
        assert len(server._run_cache) <= server.RUN_CACHE_MAX_ENTRIES
    finally:
        server._run_cache.clear()
