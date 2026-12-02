"""Measure Judge0 throughput on this host.

Answers "how many requests can it serve" with numbers instead of guesses:
fires N concurrent submissions of K cases each through the same code path the
platform uses, and reports the drain time.
"""

import asyncio
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from judge_service import JudgeService  # noqa: E402

SRC = "a, b = map(int, input().split())\nprint(a + b)\n"
CASES = [
    {"id": i + 1, "input": f"{i} {i + 1}\n", "expected": f"{2 * i + 1}\n", "points": 10, "is_hidden": i > 0}
    for i in range(3)
]


async def one():
    return await JudgeService.evaluate_submission(SRC, "python", CASES, 2000, 128)


async def main():
    n = int(sys.argv[1]) if len(sys.argv) > 1 else 8
    start = time.monotonic()
    results = await asyncio.gather(*[one() for _ in range(n)], return_exceptions=True)
    elapsed = time.monotonic() - start

    pending = sum(1 for r in results if isinstance(r, dict) and r.get("pending"))
    passed = sum(1 for r in results if isinstance(r, dict) and r.get("all_passed"))
    errors = [r for r in results if isinstance(r, Exception)]
    cases = n * len(CASES)

    print(f"submissions:   {n} x {len(CASES)} cases = {cases} cases")
    print(f"wall time:     {elapsed:.2f}s")
    print(f"cases/sec:     {cases / elapsed:.2f}")
    print(f"subs/sec:      {n / elapsed:.2f}")
    print(f"pending:       {pending}")
    print(f"all passed:    {passed}")
    print(f"errors:        {len(errors)}")
    for e in errors[:3]:
        print(f"  {e!r}")


if __name__ == "__main__":
    asyncio.run(main())
