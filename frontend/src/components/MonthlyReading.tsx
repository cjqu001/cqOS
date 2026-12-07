import { Icon } from "./Icon";
import { markReading, monthKey, openMonthlyReading, readingConfigured, readingDue, readingTitle } from "../core/monthlyReading";
import { useSettings } from "../core/store";

const monthName = () => new Date().toLocaleDateString(undefined, { month: "long" });

/** Prominent strip on the dashboard while this month's reading hasn't been opened. */
export function MonthlyReadingBanner() {
  const [s] = useSettings();
  const r = s.monthlyReading;
  if (!readingDue(r)) return null;
  return (
    <section className="monthly-reading" aria-label={`${readingTitle(r)} for ${monthName()}`}>
      <Icon name="BookOpen" size={20} />
      <div className="grow">
        <b>{readingTitle(r)}</b> — it’s {monthName()}, time for your monthly read.
      </div>
      <button className="btn btn-primary btn-sm" onClick={() => openMonthlyReading()}><Icon name="ExternalLink" size={13} />Read now</button>
      <button className="btn btn-sm" onClick={() => markReading(monthKey())} title="Hide until next month">Already read</button>
    </section>
  );
}

/** Always-there header button once it has been read this month. */
export function MonthlyReadingButton() {
  const [s] = useSettings();
  const r = s.monthlyReading;
  if (!readingConfigured(r) || readingDue(r)) return null;
  return (
    <button className="btn" onClick={() => openMonthlyReading()} title={`Open ${readingTitle(r)} (read this month)`}>
      <Icon name="BookOpen" size={14} />{readingTitle(r)}
    </button>
  );
}
