"""Tests for the AttackBox timestamp parsing and extension rules.

The engine returns RFC3339 timestamps with nanosecond fractions
("2026-12-03T17:24:03.854953034Z"). A naive parse silently loses the timezone
and every comparison against "now" then raises, or worse, is wrong by hours.
"""

from datetime import timezone

import server


def test_parses_nanosecond_timestamps_as_aware():
    d = server._parse_ts("2026-12-03T17:24:03.854953034Z")
    assert d is not None
    assert d.tzinfo is not None
    assert d.utcoffset().total_seconds() == 0
    assert (d.hour, d.minute, d.second) == (17, 24, 3)
    assert d.microsecond == 854953


def test_parses_plain_and_offset_timestamps():
    assert server._parse_ts("2026-12-03T18:24:03Z").tzinfo == timezone.utc
    plus = server._parse_ts("2026-12-03T23:54:03+05:30")
    assert plus.utcoffset().total_seconds() == 5.5 * 3600


def test_none_and_empty_are_none():
    assert server._parse_ts(None) is None
    assert server._parse_ts("") is None
