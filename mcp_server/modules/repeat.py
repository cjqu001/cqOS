"""Next date of a repeating task. Python twin of nextOccurrence in frontend/src/core/repeat.ts; keep them the same."""

from datetime import date, timedelta

DAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"]


def next_occurrence(rule: str, start: date, after: date) -> date | None:
    parts = dict(p.split("=", 1) for p in rule.removeprefix("RRULE:").split(";") if "=" in p)
    freq = parts.get("FREQ")
    try:
        interval = max(1, int(parts.get("INTERVAL", "1")))
    except ValueError:
        interval = 1
    days = [DAYS.index(d) for d in parts.get("BYDAY", "").split(",") if d in DAYS] or [start.isoweekday() % 7]
    if freq in ("DAILY", "WEEKLY"):
        first = after + timedelta(days=1) if after >= start else start
        week = start - timedelta(days=start.weekday())
        for i in range(7 * (interval + 1) + interval + 1):
            d = first + timedelta(days=i)
            if freq == "DAILY":
                hit = (d - start).days % interval == 0
            else:
                hit = d.isoweekday() % 7 in days and (d - timedelta(days=d.weekday()) - week).days // 7 % interval == 0
            if hit:
                return d
        return None
    if freq in ("MONTHLY", "YEARLY"):
        step = interval * (12 if freq == "YEARLY" else 1)
        for i in range(1200):
            m = start.month - 1 + i * step
            try:
                d = date(start.year + m // 12, m % 12 + 1, start.day)
            except ValueError:  # that month has no such day: skipped, as calendars do
                continue
            if d > after:
                return d
    return None
