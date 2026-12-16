// Block Schedule: the residency year laid out like a printed intern-year block
// schedule (now / up next, the next seven days, a week-by-week grid with
// rotation bars, the year timeline to scale, and one card per block). Same
// sources as the Calendar page: the New Innovations feed archived by the
// backend, plus CQ OS calendar events. Read-only; New Innovations stays the
// source of truth.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { Icon } from "../../components/Icon";
import { Empty, PageHead, Panel } from "../../components/ui";
import { apiBase, useBackend } from "../../core/backend";
import { addDays, isoDate, parseDate } from "../../core/dates";
import { useCollection } from "../../core/store";
import { FEED_SOURCE, FeedSetup, sourceShort, type ResidencyState } from "./Residency";

export const GOOGLE_CALENDAR_URL = "https://calendar.google.com/calendar/r";
import {
  CAT_LABEL, CATS, blockRuns, blockShifts, categoryOf, dayItems, dayRanges, daysBetween, flipWeekday, nowAndNext, offDays,
  rotationDays, splitYear, weekBars, weeks, type Block, type Cat, type DayItem,
} from "./blockScheduleData";
import "../../styles/blockSchedule.css";

const MOS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const DOW_LONG = ["Sundays", "Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays"];

const md = (d: string) => { const x = parseDate(d); return `${MOS[x.getMonth()]} ${x.getDate()}`; };
/** "Jun 29 – Jul 12, 2026", "Dec 14, 2026 – Jan 10, 2027". */
function range(a: string, b: string): string {
  const ya = a.slice(0, 4), yb = b.slice(0, 4);
  if (a === b) return `${md(a)}, ${ya}`;
  if (ya !== yb) return `${md(a)}, ${ya} – ${md(b)}, ${yb}`;
  const sameMonth = a.slice(0, 7) === b.slice(0, 7);
  return `${md(a)} – ${sameMonth ? parseDate(b).getDate() : md(b)}, ${yb}`;
}
const duration = (n: number) => (n % 7 === 0 ? `${n / 7} week${n === 7 ? "" : "s"}` : `${n} day${n === 1 ? "" : "s"}`);
const pad2 = (n: number) => String(n).padStart(2, "0");

function useResidency(enabled: boolean) {
  const [state, setState] = useState<ResidencyState | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async (refresh = false) => {
    setBusy(true);
    try {
      const r = await fetch(`${apiBase()}/api/calendar/residency${refresh ? "?refresh=true" : ""}`);
      if (!r.ok) throw new Error(String(r.status));
      setState((await r.json()) as ResidencyState); setError("");
    } catch { setError("Couldn’t reach the CQ OS backend."); } finally { setBusy(false); }
  }, []);
  useEffect(() => { if (enabled) void load(); }, [enabled, load]);
  return { state, error, busy, load, setState };
}


function Dot({ cat }: { cat: Cat | "blank" }) { return <i className={`iys-dot ${cat}`} />; }

function Task({ it }: { it: DayItem }) {
  const label = <>{it.time && <em>{it.time}</em>}{it.title}{it.mock && <span className="badge amber iys-mock" title="Synthetic demonstration data">Mock</span>}</>;
  const tip = [it.title, it.time, it.location, it.hours ? `${it.hours} h logged` : "", `Source: ${it.source}`].filter(Boolean).join(" · ");
  return <span className={`iys-task${it.source === "CQ OS" ? " cq" : ""}`} title={tip}>{label}</span>;
}

/**
 * The residency year as a block schedule (New Innovations + CQ OS events). With `embedded` it renders
 * without its own page and title, for the collapsed section under Google Calendar.
 */
export function BlockScheduleSection({ embedded = false }: { embedded?: boolean } = {}) {
  const backend = useBackend();
  const { state, error, busy, load, setState } = useResidency(backend.ok);
  const [params, setParams] = useSearchParams();
  const [feedOpen, setFeedOpen] = useState(params.get("feed") === "1");
  const [cqEvents] = useCollection("events");
  // Off by default while every CQ OS event is synthetic, so demo events don't mix into the real schedule.
  const [cqChoice, setShowCq] = useState<boolean | null>(null);
  const showCq = cqChoice ?? cqEvents.some((e) => e.source !== "mock");
  const today = isoDate();

  const data = useMemo(() => {
    const events = state?.events ?? [];
    const rot = rotationDays(events);
    const blocks = blockRuns(rot);
    const off = offDays(events);
    const items = dayItems(events, showCq ? cqEvents : []);
    return { rot, blocks, off, items };
  }, [state, cqEvents, showCq]);

  const closeFeed = () => { setFeedOpen(false); if (params.get("feed")) setParams({}, { replace: true }); };
  const head = (
    <PageHead title="Calendar" icon="CalendarDays"
      sub="Residency block schedule · New Innovations + CQ OS events"
      actions={<>
        {state && <button className="btn btn-ghost" onClick={() => void load(true)} disabled={busy}><Icon name="RefreshCw" size={14} />{busy ? "Reading…" : "Refresh"}</button>}
        {backend.ok && <button className="btn btn-ghost" onClick={() => setFeedOpen(true)} title="Change the New Innovations link"><Icon name="Settings" size={14} />Feed</button>}
        <a className="btn btn-ghost" href={GOOGLE_CALENDAR_URL} target="_blank" rel="noreferrer"><Icon name="ExternalLink" size={14} />Google Calendar</a>
      </>} />
  );

  let body: ReactNode;
  if (!backend.ok) body = <Panel title="Block schedule" icon="Stethoscope"><Empty>{backend.checked ? "The residency schedule is read from New Innovations by the CQ OS backend, which isn’t running. Start it (python -m uvicorn backend.app.main:app --port 8000) and reload." : "Connecting to the backend…"}</Empty></Panel>;
  else if (error) body = <Panel title="Block schedule" icon="Stethoscope"><Empty>{error}</Empty></Panel>;
  else if (!state) body = <Panel title="Block schedule" icon="Stethoscope"><Empty>Loading…</Empty></Panel>;
  else if (feedOpen || (!state.configured && state.events.length === 0)) body = <FeedSetup onSaved={(s) => { setState(s); closeFeed(); }} onCancel={feedOpen ? closeFeed : undefined} />;
  else if (data.blocks.length === 0) body = <Panel title="Block schedule" icon="Stethoscope"><Empty>No rotation blocks yet. <button className="btn btn-sm" onClick={() => setFeedOpen(true)}>Check the New Innovations feed</button></Empty></Panel>;
  else body = <Schedule {...data} state={state} today={today} showCq={showCq} setShowCq={setShowCq} hasCq={cqEvents.length > 0} />;

  if (embedded) {
    return (
      <>
        {backend.ok && (
          <div className="row" style={{ justifyContent: "flex-end", gap: 6, marginBottom: 8 }}>
            {state && <button className="btn btn-ghost btn-sm" onClick={() => void load(true)} disabled={busy}><Icon name="RefreshCw" size={13} />{busy ? "Reading…" : "Refresh"}</button>}
            <button className="btn btn-ghost btn-sm" onClick={() => setFeedOpen(true)} title="Change the New Innovations link"><Icon name="Settings" size={13} />Feed</button>
          </div>
        )}
        {body}
      </>
    );
  }
  return <div className="page">{head}{body}</div>;
}

interface ScheduleProps {
  rot: Map<string, string>;
  blocks: Block[];
  off: Map<string, string>;
  items: Map<string, DayItem[]>;
  state: ResidencyState;
  today: string;
  showCq: boolean;
  setShowCq: (v: boolean) => void;
  hasCq: boolean;
}

function Schedule({ rot, blocks, off, items, state, today, showCq, setShowCq, hasCq }: ScheduleProps) {
  const { now, next } = nowAndNext(blocks, today);
  const first = blocks[0].start, last = blocks.at(-1)!.end;
  const flip = flipWeekday(blocks);
  // Leave (PTO, vacation, holidays) for the hatched overlay and the Time off fact; ordinary "Off" days only show in the day grids.
  const offR = dayRanges([...off.entries()].filter(([d, t]) => d >= first && d <= last && !/^off\b/i.test(t)).map(([d]) => d));
  const mockShown = showCq && [...items.values()].some((xs) => xs.some((x) => x.mock));
  const y1 = first.slice(0, 4), y2 = last.slice(0, 4);

  return (
    <div className="iys">
      <header className="iys-hdr">
        <p className="iys-eyebrow">Residency · block schedule</p>
        <h2 className="iys-h1">Residency year <span>{y1 === y2 ? y1 : `${y1}–${y2.slice(2)}`}</span></h2>
        <div className="iys-nowrow">
          <div className="iys-nowcard">
            <span className="iys-lbl">Now</span>
            {now
              ? <><p><Dot cat={now.block.cat} /><b>{now.block.title}</b><span className="iys-meta">Day {now.dayN} of {now.total} · through {md(now.block.end)}</span></p>
                <div className="iys-prog"><i className={now.block.cat} style={{ width: `${Math.max(3, Math.round(now.dayN / now.total * 100))}%` }} /></div></>
              : <p><Dot cat="blank" /><b>—</b><span className="iys-meta">No rotation on the schedule today</span></p>}
          </div>
          <div className="iys-nowcard">
            <span className="iys-lbl">Up next</span>
            {next
              ? <p><Dot cat={next.block.cat} /><b>{next.block.title}</b><span className="iys-meta">starts {md(next.block.start)} · in {next.inDays} {next.inDays === 1 ? "day" : "days"}</span></p>
              : <p><Dot cat="blank" /><b>—</b></p>}
          </div>
        </div>
        <div className="iys-facts">
          <div className="iys-fact"><b>Block rhythm</b>{flip !== null ? <>Rotations flip on <strong>{DOW_LONG[flip]}</strong>; </> : null}{blocks.length} blocks, {range(first, last)}.</div>
          <div className="iys-fact"><b>Time off</b>{offR.length ? offR.map((r) => (r.start === r.end ? md(r.start) : `${md(r.start)}–${r.start.slice(0, 7) === r.end.slice(0, 7) ? parseDate(r.end).getDate() : md(r.end)}`)).join(" · ") : "None on the schedule"}</div>
          <div className="iys-fact"><b>Source</b>New Innovations{state.configured ? " feed (live)" : ""}{state.feed.lastSync ? ` · read ${new Date(state.feed.lastSync).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}` : ""}</div>
        </div>
      </header>

      <NextWeek rot={rot} off={off} items={items} today={today} />

      <LiveGrid rot={rot} off={off} items={items} today={today} from={first < today ? first : today} to={last > today ? last : today}
        controls={hasCq && <label className="iys-toggle" onClick={(e) => e.stopPropagation()}><input type="checkbox" checked={showCq} onChange={(e) => setShowCq(e.target.checked)} /> CQ OS events</label>} mock={mockShown} />

      <Timeline blocks={blocks} off={offR} today={today} />

      <ol className="iys-index">
        {blocks.map((b) => (
          <li key={b.n}><a href={`#iys-b${b.n}`} onClick={(e) => { e.preventDefault(); document.getElementById(`iys-b${b.n}`)?.scrollIntoView({ behavior: "smooth", block: "start" }); }}
            className={b.end < today ? "past" : b.start <= today ? "now" : undefined}>
            <span className="no">{pad2(b.n)}</span><Dot cat={b.cat} /><span className="nm">{b.title}</span><span className="dt">{range(b.start, b.end)}</span><span className="du">{duration(b.days)}</span>
          </a></li>
        ))}
      </ol>

      <section className="iys-blocks">
        <p className="iys-kicker">02 · Rotations</p>
        <h3 className="iys-h2">Block by block</h3>
        <p className="iys-bsub">Each card is one run of days on the same rotation in New Innovations, with the shifts and places on it. Where a short rotation (such as a Night Float week) sits inside a longer one, it gets its own card.</p>
        {blocks.map((b) => <BlockCard key={b.n} b={b} items={items} off={off} today={today} />)}
      </section>

      <section className="iys-cavs">
        <p className="iys-kicker">03 · Fine print</p>
        <h3 className="iys-h2 small">Fine print</h3>
        <ul>
          <li>Rotations and shifts come from New Innovations ({Object.entries(state.sources).map(([s, n]) => `${sourceShort(s)}: ${n}`).join(" · ")}). CQ OS only reads them; changes are made in New Innovations.</li>
          <li>Blocks are runs of consecutive days on the same rotation. Days with no rotation in New Innovations are left blank, not filled in.</li>
          <li>Colours group rotations by type (inpatient, family medicine, pediatrics, obstetrics, electives, nights), guessed from the rotation name.</li>
          {state.feed.coverageStart && <li>The live feed covers from {md(state.feed.coverageStart)}, {state.feed.coverageStart.slice(0, 4)}; earlier weeks come from {Object.keys(state.sources).filter((s) => s !== FEED_SOURCE).join(", ") || "the archive"}.</li>}
          {hasCq && <li>CQ OS events (from the Calendar collection) appear in the day grids when “CQ OS events” is ticked{mockShown ? "; ones marked Mock are synthetic demo data" : ""}.</li>}
        </ul>
      </section>
    </div>
  );
}

function rotCls(t: string | undefined, isOff: boolean): string {
  if (isOff) return "off";
  return t ? categoryOf(t) : "norot";
}

function NextWeek({ rot, off, items, today }: { rot: Map<string, string>; off: Map<string, string>; items: Map<string, DayItem[]>; today: string }) {
  const days = Array.from({ length: 7 }, (_, i) => isoDate(addDays(today, i)));
  return (
    <section className="iys-nxt">
      <p className="iys-kicker">Your next week</p>
      <div className="iys-nwscroll"><div className="iys-nwgrid">
        {days.map((d, i) => {
          const dow = parseDate(d).getDay(), r = rot.get(d), o = off.get(d);
          return (
            <div key={d} className={`iys-nwday${i === 0 ? " today" : ""}${dow === 0 || dow === 6 ? " wkend" : ""}`}>
              <div className="iys-nwdn">{i === 0 ? <span className="tdy">Today</span> : DOW[dow]}</div>
              <div className="iys-nwdate">{md(d)}</div>
              <div className={`iys-nwrot ${rotCls(r, false)}`}>{r ?? "—"}</div>
              <div className="iys-nwtasks">
                {o && <span className="iys-task offd">{o.toUpperCase()}</span>}
                {(items.get(d) ?? []).map((it) => <Task key={it.key} it={it} />)}
              </div>
            </div>
          );
        })}
      </div></div>
    </section>
  );
}

function LiveGrid({ rot, off, items, today, from, to, controls, mock }: { rot: Map<string, string>; off: Map<string, string>; items: Map<string, DayItem[]>; today: string; from: string; to: string; controls: ReactNode; mock: boolean }) {
  const wrap = useRef<HTMLDivElement>(null);
  const rows = useMemo(() => weeks(from, to), [from, to]);
  const [open, setOpen] = useState(true);
  useEffect(() => {
    if (!open || !wrap.current) return;
    const cur = wrap.current.querySelector<HTMLElement>("[data-today]");
    if (cur) wrap.current.scrollTop = Math.max(0, cur.offsetTop - 32);
  }, [open, rows]);
  return (
    <details className="iys-live" open={open} onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}>
      <summary><span className="chev">▸</span><span className="lt">Live schedule</span>{mock && <span className="badge amber">Includes mock CQ OS events</span>}<span className="lsrc">{controls}<span>from New Innovations</span></span></summary>
      <div className="iys-lvwrap" ref={wrap}>
        <div className="iys-lvgrid">
          <div className="iys-lvhead">{DOW.map((d) => <span key={d}>{d}</span>)}</div>
          {rows.map((w) => {
            const hasToday = w.includes(today);
            return (
              <div key={w[0]} className="iys-lvweek" data-today={hasToday ? "" : undefined}>
                {w.map((d, c) => {
                  const x = parseDate(d), lbl = c === 0 || x.getDate() === 1 ? md(d) : String(x.getDate());
                  return <span key={d} className={`iys-lvdn${c === 0 || c === 6 ? " wkend" : ""}`} style={{ gridColumn: c + 1 }}>{d === today ? <span className="tdy">{lbl}</span> : lbl}</span>;
                })}
                {weekBars(w, rot).map((b) => (
                  <div key={b.s} className={`iys-lvbar ${b.cat}`} style={{ gridColumn: `${b.s + 1} / ${b.e + 1}` }} title={b.title}>{b.title}</div>
                ))}
                {w.map((d, c) => (
                  <div key={d} className="iys-lvtasks" style={{ gridColumn: c + 1 }}>
                    {off.get(d) && <span className="iys-task offd">{off.get(d)!.toUpperCase()}</span>}
                    {(items.get(d) ?? []).map((it) => <Task key={it.key} it={it} />)}
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      </div>
    </details>
  );
}

function Timeline({ blocks, off, today }: { blocks: Block[]; off: { start: string; end: string }[]; today: string }) {
  const strips = splitYear(blocks);
  return (
    <section className="iys-tl" aria-label="Year timeline">
      <div className="iys-tlh">
        <div><p className="iys-kicker">01 · Timeline</p><h3 className="iys-h2">The year at a glance</h3></div>
        <div className="iys-legend">
          {CATS.filter((c) => blocks.some((b) => b.cat === c)).map((c) => <span key={c}><Dot cat={c} />{CAT_LABEL[c]}</span>)}
          {blocks.some((b) => b.cat === "other") && <span><Dot cat="other" />Other</span>}
          <span><i className="iys-dot vacd" />Time off</span>
        </div>
      </div>
      {strips.map((bs) => {
        const s = bs[0].start, e = bs.at(-1)!.end, total = daysBetween(s, e) + 1;
        const pct = (d: string) => (daysBetween(s, d) / total) * 100;
        const months: string[] = [];
        for (let m = parseDate(s); isoDate(m) <= e; m = new Date(m.getFullYear(), m.getMonth() + 1, 1)) if (isoDate(m) > s) months.push(isoDate(m));
        return (
          <div key={s}>
            <p className="iys-tcap">{range(s, e)} · blocks {bs[0].n}–{bs.at(-1)!.n}</p>
            <div className="iys-strip">
              {bs.map((b, i) => {
                const gap = i > 0 ? daysBetween(bs[i - 1].end, b.start) - 1 : 0;
                return [
                  gap > 0 && <span key={`g${b.n}`} className="iys-seg blank" style={{ width: `${(gap / total) * 100}%` }} title={`No rotation · ${gap} days`} />,
                  <a key={b.n} className={`iys-seg ${b.cat}`} style={{ width: `${(b.days / total) * 100}%` }} href={`#iys-b${b.n}`} title={`${b.title} · ${range(b.start, b.end)}`}
                    onClick={(ev) => { ev.preventDefault(); document.getElementById(`iys-b${b.n}`)?.scrollIntoView({ behavior: "smooth", block: "start" }); }}>
                    <b>{b.n}</b><span>{b.title}</span>
                  </a>,
                ];
              })}
              {off.filter((r) => r.end >= s && r.start <= e).map((r) => {
                const a = r.start < s ? s : r.start, z = r.end > e ? e : r.end;
                return <span key={r.start} className="iys-vac" style={{ left: `${pct(a)}%`, width: `${((daysBetween(a, z) + 1) / total) * 100}%` }} title={`Time off · ${range(r.start, r.end)}`} />;
              })}
              {today >= s && today <= e && <span className="iys-youare" style={{ left: `${(pct(today) + 0.5 / total * 100).toFixed(2)}%` }} title="Today" />}
            </div>
            <div className="iys-ticks">{months.map((m) => <span key={m} className="iys-tick" style={{ left: `${pct(m)}%` }}>{MOS[parseDate(m).getMonth()]}</span>)}</div>
          </div>
        );
      })}
      <p className="iys-thint">Widths are to scale. Click any block to jump to its card.</p>
    </section>
  );
}

function BlockCard({ b, items, off, today }: { b: Block; items: Map<string, DayItem[]>; off: Map<string, string>; today: string }) {
  const { shifts, places, hours, count } = blockShifts(b, items);
  const offIn = [...off.keys()].filter((d) => d >= b.start && d <= b.end);
  const state = b.end < today ? " past" : b.start <= today ? " now" : "";
  return (
    <article className={`iys-card ${b.cat}${state}`} id={`iys-b${b.n}`}>
      <header>
        <div className="cno">{pad2(b.n)}</div>
        <div className="ct"><h4>{b.title}{state === " now" && <span className="cur">Current</span>}</h4><p className="sub">{CAT_LABEL[b.cat]}</p></div>
        <div className="cd">
          <span className="dates">{range(b.start, b.end)}</span>
          <span className="pill">{duration(b.days)}</span>
          <span className={`pill site ${b.cat}`}>{CAT_LABEL[b.cat]}</span>
          {offIn.length > 0 && <span className="pill vacpill">{offIn.length} day{offIn.length === 1 ? "" : "s"} off</span>}
        </div>
      </header>
      <p className="iys-note">
        {count ? `${count} scheduled shift${count === 1 ? "" : "s"}` : "No individual shifts in New Innovations for these dates"}
        {hours !== null && ` · ${Math.round(hours * 10) / 10} h logged`}
        {offIn.length > 0 && ` · off ${dayRanges(offIn).map((r) => (r.start === r.end ? md(r.start) : `${md(r.start)}–${md(r.end)}`)).join(", ")}`}
      </p>
      {(shifts.length > 0 || places.length > 0) && (
        <div className="iys-roster">
          {shifts.length > 0 && <section><h5>Shifts on this block</h5><div className="chips">{shifts.map(([t, n]) => <span key={t} className="chip">{t}<em>×{n}</em></span>)}</div></section>}
          {places.length > 0 && <section><h5>Where</h5><div className="chips">{places.map((p) => <span key={p} className="chip">{p}</span>)}</div></section>}
        </div>
      )}
    </article>
  );
}
