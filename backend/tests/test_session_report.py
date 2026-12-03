"""Tests for the session report derived from engine telemetry.

The report must be accurate, not plausible: a session that ended while nobody
was watching keeps its real duration instead of growing every time the report
is opened (the legacy nexus_usage behaviour).
"""

import server


def _ev(etype, ts, sid="s1", stype="env", user="u1", **kw):
    e = {"ts": ts, "type": etype, "session_id": sid, "session_type": stype, "user_id": user}
    e.update(kw)
    return e


def test_duration_comes_from_events_not_now():
    events = [
        _ev("session_created", "2026-12-03T10:00:00Z"),
        _ev("terminal_disconnected", "2026-12-03T10:20:00Z", duration_ms=1200_000, rx_bytes=10, tx_bytes=20),
        _ev("session_expired", "2026-12-03T10:30:00Z"),
    ]
    rows = server._aggregate_session_events(events)
    assert len(rows) == 1
    r = rows[0]
    assert r["duration_mins"] == 30
    assert r["status"] == "ended"
    assert r["terminal_seconds"] == 1200
    assert r["rx_bytes"] == 10 and r["tx_bytes"] == 20


def test_sessions_are_separate_and_typed():
    events = [
        _ev("session_created", "2026-12-03T10:00:00Z", sid="a", stype="env"),
        _ev("session_expired", "2026-12-03T10:05:00Z", sid="a"),
        _ev("session_created", "2026-12-03T11:00:00Z", sid="b", stype="challenge"),
        _ev("session_failed", "2026-12-03T11:01:00Z", sid="b"),
    ]
    rows = server._aggregate_session_events(events)
    by_id = {r["session_id"]: r for r in rows}
    assert by_id["a"]["session_type"] == "env" and by_id["a"]["status"] == "ended"
    assert by_id["b"]["session_type"] == "challenge" and by_id["b"]["status"] == "failed"


def test_events_without_session_are_ignored():
    rows = server._aggregate_session_events([{"ts": "2026-12-03T10:00:00Z", "type": "session_created"}])
    assert rows == []


def test_attach_users_resolves_names_and_falls_back():
    rows = server._aggregate_session_events([
        _ev("session_created", "2026-12-03T10:00:00Z", sid="a", user="u-1"),
        _ev("session_created", "2026-12-03T11:00:00Z", sid="b", user="u-missing"),
    ])
    users = [{"id": "u-1", "name": "Asha", "email": "asha@example.edu"}]
    server._attach_users(rows, users)
    by_id = {r["session_id"]: r for r in rows}
    assert by_id["a"]["username"] == "Asha"
    assert by_id["a"]["email"] == "asha@example.edu"
    assert by_id["b"]["username"] is None
