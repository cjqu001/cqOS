import { useCallback, useEffect, useMemo, useState } from "react";
import { Icon } from "../../components/Icon";
import { Empty, MockBanner, PageHead, Seg } from "../../components/ui";
import { uid } from "../../core/dates";
import { useCollection } from "../../core/store";
import { apiBase, useBackend } from "../../core/backend";
import {
  bookBadge, bookHref, coverColor, coverLines, coverSrc, cycleFilter, featuredShelves, filterBooks, isBookUrl, nasBooks, parseTags, recordOpen,
  shelvesOf, sortBooks, BOOK_SORTS, sourceLabel, tagColor, tagIndex, NAS_SHELF, type Book, type BookKind, type BookSort, type BookTag, type BookUse, type NasLibrary, type TagFilters,
} from "../../core/books";

const NAS_SITE = "library";
const VIEW_KEY = "cqos.books.view";
type View = "grid" | "compact" | "list";
const stamp = (sec?: number | null) => (sec ? new Date(sec * 1000).toLocaleString(undefined, { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }) : "never");
const when = (iso?: string) => (iso ? new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "—");
const SORT_KEY = "cqos.books.sort";
const readSort = (): BookSort => { try { const v = localStorage.getItem(SORT_KEY); return BOOK_SORTS.some((s) => s.id === v) ? v as BookSort : "shelf"; } catch { return "shelf"; } };
const readView = (): View => { try { const v = localStorage.getItem(VIEW_KEY); return v === "compact" || v === "list" ? v : "grid"; } catch { return "grid"; } };

/** Books: a digital library. Shelves of covers on top, the whole library below, tags on the left; each cover opens the book where it lives. */
export default function Books() {
  const [books, setBooks] = useCollection("books");
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<TagFilters>({});
  const [view, setViewState] = useState<View>(readView);
  const setView = (v: View) => { setViewState(v); try { localStorage.setItem(VIEW_KEY, v); } catch { /* private mode */ } };
  const [sort, setSortState] = useState<BookSort>(readSort);
  const setSort = (v: BookSort) => { setSortState(v); try { localStorage.setItem(SORT_KEY, v); } catch { /* private mode */ } };
  const [editing, setEditing] = useState<Book | null>(null);
  const [isNew, setIsNew] = useState(false);
  const backend = useBackend();
  const [nas, setNas] = useCollection("nasLibrary");
  const [scanning, setScanning] = useState(false);
  // The NAS Library shelf mirrors the folder itself (read through the backend); the last scan is kept for offline use.
  const scan = useCallback(async () => {
    setScanning(true);
    try {
      const res = await fetch(`${apiBase()}/api/library/${NAS_SITE}`);
      if (!res.ok) throw new Error(res.status === 404 ? "The library folder isn't set up in the backend (CQOS_LOCAL_SITES)." : "The NAS couldn't be read just now.");
      const data = (await res.json()) as NasLibrary;
      setNas((n) => ({ meta: n.meta, files: data.files, scannedAt: data.scannedAt, newest: data.newest }));
    } catch (e) {
      setNas((n) => ({ ...n, error: e instanceof Error && !e.message.startsWith("Failed") ? e.message : "The CQ OS backend isn't running." }));
    } finally { setScanning(false); }
  }, [setNas]);
  useEffect(() => { if (backend.ok) void scan(); }, [backend.ok, scan]);

  const all = useMemo(() => [...books, ...nasBooks(nas, NAS_SITE)], [books, nas]);
  const index = useMemo(() => tagIndex(all), [all]);
  const active = Object.keys(filters).length > 0 || !!query.trim();
  const shown = useMemo(() => sortBooks(filterBooks(all, query, filters), sort), [all, query, filters, sort]);
  const featured = useMemo(() => (active ? [] : featuredShelves(all)), [all, active]);
  const library = shelvesOf(shown);
  const links = books.filter((b) => b.kind === "link");
  const count = books.filter((b) => b.kind !== "link").length;
  const nasNote = `${nas.files.length} files · updated ${stamp(nas.scannedAt)}${nas.newest ? ` · newest file ${stamp(nas.newest)}` : ""}`;

  /** Change what the library knows about a book: on the book itself, or (for NAS files) beside the folder scan. */
  const updateUse = (b: Book, fn: (u: BookUse) => BookUse) => {
    if (b.fixed) setNas((n) => ({ ...n, meta: { ...n.meta, [b.id]: fn(n.meta?.[b.id] ?? {}) } }));
    else setBooks((bs) => bs.map((x) => (x.id === b.id ? { ...x, ...fn(x) } : x)));
  };
  const open = (b: Book) => updateUse(b, (u) => recordOpen(u));
  const star = (b: Book) => updateUse(b, (u) => ({ ...u, favorite: u.favorite ? undefined : true }));
  const edit = (b: Book) => { setIsNew(false); setEditing(b); };

  const save = (b: Book) => {
    if (b.fixed) updateUse(b, (u) => ({ ...u, tags: b.tags?.length ? b.tags : undefined }));
    else setBooks((bs) => (bs.some((x) => x.id === b.id) ? bs.map((x) => (x.id === b.id ? b : x)) : [...bs, b]));
    setEditing(null);
  };
  const remove = (id: string) => { setBooks((bs) => bs.filter((x) => x.id !== id)); setEditing(null); };
  const add = () => {
    setIsNew(true);
    setEditing({ id: uid("bk"), title: "", url: "", shelf: library[0]?.name !== NAS_SHELF ? library[0]?.name ?? "Books" : "Books", kind: "book", addedAt: new Date().toISOString() });
  };
  const tile = (b: Book) => <Cover key={b.id} book={b} onOpen={() => open(b)} onStar={() => star(b)} onEdit={() => edit(b)} />;

  return (
    <div className="page books-page">
      <PageHead title="Books" icon="BookOpen" sub={`${count} ClinicalKey books and chapters · ${nas.files.length} on the NAS · click a cover to open it`}
        actions={<>
          {links.map((l) => (
            <a key={l.id} className="btn btn-ghost" href={bookHref(l.url, apiBase())} target="_blank" rel="noreferrer" title={l.url}><Icon name="ExternalLink" size={14} />{l.title}</a>
          ))}
          <button className="btn btn-primary" onClick={add}><Icon name="Plus" size={14} />Add book</button>
        </>} />
      {books.some((b) => b.mock) && <MockBanner>Sample books for the demo. Your own shelf is kept in your local CQ OS backend.</MockBanner>}

      <div className={`lib lib-view-${view}`}>
        <aside className="lib-side" aria-label="Library filters">
          <div className="lib-search">
            <Icon name="Search" size={14} />
            <input type="search" placeholder="Search title, author, tag…" aria-label="Search books" value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
          <p className="lib-hint">Click a tag to <b>include</b> it, again to <b>exclude</b>, a third time to clear.</p>
          {index.map((g) => (
            <section key={g.group} className="lib-group" aria-label={g.group}>
              <h3>{g.group}</h3>
              <div className="lib-chips">
                {g.tags.map((t) => <Chip key={t.key} tag={t} count={t.count} state={filters[t.key]} onClick={() => setFilters((f) => cycleFilter(f, t.key))} />)}
              </div>
            </section>
          ))}
          <div className="lib-source">
            <span className="grow">NAS Library · {nasNote}{nas.error && <span className="lib-error"> · {nas.error}</span>}</span>
            <button className="icon-btn sm" onClick={() => void scan()} disabled={scanning} aria-label="Refresh NAS Library" title="Read the NAS folder again"><Icon name="RefreshCw" size={13} /></button>
          </div>
        </aside>

        <div className="lib-main">
          <div className="lib-bar">
            {active
              ? <>
                  <span className="lib-count">{shown.length} {shown.length === 1 ? "book" : "books"}</span>
                  <div className="lib-active">
                    {Object.entries(filters).map(([key, f]) => {
                      const t = index.flatMap((g) => g.tags).find((x) => x.key === key) ?? { key, group: "Tags" as const, label: key.slice(key.indexOf(":") + 1) };
                      return <Chip key={key} tag={t} state={f} onClick={() => setFilters((x) => { const n = { ...x }; delete n[key]; return n; })} removable />;
                    })}
                  </div>
                  <button className="lib-clear" onClick={() => { setFilters({}); setQuery(""); }}>Clear</button>
                </>
              : <span className="lib-count">{all.filter((b) => b.kind !== "link").length} books</span>}
            <span className="spacer" />
            <label className="lib-sort"><Icon name="ArrowDown" size={13} /><span className="sr-only">Sort books</span>
              <select className="select" aria-label="Sort books" value={sort} onChange={(e) => setSort(e.target.value as BookSort)}>
                {BOOK_SORTS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
              </select>
            </label>
            <Seg label="Library view" value={view} onChange={setView}
              items={[{ id: "grid", label: "Grid", icon: "LayoutGrid" }, { id: "compact", label: "Compact", icon: "Boxes" }, { id: "list", label: "List", icon: "List" }]} />
          </div>

          {featured.map((s) => (s.books.length || s.name === "Favorites") && (
            <section key={s.name} className="lib-shelf" aria-label={s.name}>
              <h2 className="lib-shelf-head">{s.name}<span>{s.books.length}</span></h2>
              {s.books.length
                ? <div className="lib-row">{s.books.map(tile)}</div>
                : <p className="lib-empty">Star a book (hover its cover) to keep it here.</p>}
            </section>
          ))}

          {!active && <h2 className="lib-title">Library</h2>}
          {!shown.length && <Empty>{active ? "No books match these filters." : "No books yet. Add one with its link."}</Empty>}
          {view === "list"
            ? shown.length > 0 && <BookList shelves={library} onOpen={open} onStar={star} onEdit={edit} />
            : library.map((s) => (
              <section key={s.name} className="lib-shelf" aria-label={s.name}>
                <h2 className="lib-shelf-head">
                  <button className="lib-shelf-link" title={`Show only ${s.name}`} onClick={() => setFilters({ [`Collection:${s.name}`]: "in" })}>{s.name}</button>
                  <span>{s.books.length}</span>
                </h2>
                <div className="lib-grid">{s.books.map(tile)}</div>
              </section>
            ))}
        </div>
      </div>

      {editing && <BookEditor book={editing} isNew={isNew} shelves={[...new Set(books.map((b) => b.shelf))].filter((s) => s !== NAS_SHELF)}
        onSave={save} onRemove={remove} onClose={() => setEditing(null)} />}
    </div>
  );
}

function Chip({ tag, count, state, onClick, removable }: { tag: BookTag & { color?: string }; count?: number; state?: "in" | "out"; onClick: () => void; removable?: boolean }) {
  const title = removable ? `Remove the ${tag.label} filter`
    : state === "in" ? `Including ${tag.label}. Click to exclude it.` : state === "out" ? `Excluding ${tag.label}. Click to clear.` : `Show only ${tag.label}`;
  return (
    <button className={`lib-chip${state ? ` ${state}` : ""}`} style={{ "--chip": tag.color ?? tagColor(tag) } as React.CSSProperties} onClick={onClick} title={title}
      aria-pressed={state ? true : false} aria-label={`${tag.group}: ${tag.label}${state === "in" ? " (included)" : state === "out" ? " (excluded)" : ""}`}>
      {state === "out" ? <Icon name="X" size={11} /> : <span className="lib-dot" />}
      <span className="lib-chip-label">{tag.label}</span>
      {count !== undefined && <span className="lib-chip-count">{count}</span>}
      {removable && state !== "out" && <Icon name="X" size={11} />}
    </button>
  );
}

/** The drawn cover (from the title) always sits underneath; a real cover image fades in over it once it loads, and stays hidden if it fails. */
function CoverArt({ book: b, mini }: { book: Book; mini?: boolean }) {
  const [img, setImg] = useState<"loading" | "ok" | "failed">("loading");
  const { main, sub } = coverLines(b.title);
  const badge = bookBadge(b);
  const badges = <>
    {badge && <span className="book-badge">{badge}</span>}
    {b.mock && <span className="book-badge mock">Mock</span>}
  </>;
  const src = coverSrc(b);
  const shown = !!src && img === "ok";
  return <>
    {mini
      ? <span className="book-art mini" aria-hidden="true">{main.charAt(0)}</span>
      : !shown && <span className="book-art" aria-hidden="true">
          <span className="book-art-title">{main}</span>
          {sub && <span className="book-art-sub">{sub}</span>}
          {b.author && <span className="book-art-author">{b.author}</span>}
          <span className="book-art-foot"><span className="grow truncate">{sourceLabel(b.url)}</span>{badges}</span>
        </span>}
    {src && img !== "failed" && <img src={bookHref(src, apiBase())} alt="" loading="lazy" decoding="async" className={shown ? "" : "loading"}
      onLoad={() => setImg("ok")} onError={() => setImg("failed")} />}
    {shown && !mini && <span className="book-badges-over">{badges}</span>}
  </>;
}

function Cover({ book: b, onOpen, onStar, onEdit }: { book: Book; onOpen: () => void; onStar: () => void; onEdit: () => void }) {
  const opened = b.openCount ? `Opened ${b.openCount}× · last ${when(b.lastOpened)}` : "Not opened yet";
  return (
    <div className={`book${b.favorite ? " fav" : ""}`}>
      <a className="book-cover" href={bookHref(b.url, apiBase())} target="_blank" rel="noreferrer" title={`${b.title}\n${opened}`}
        style={{ "--cover": coverColor(b.title) } as React.CSSProperties}
        onClick={onOpen} onAuxClick={(e) => { if (e.button === 1) onOpen(); }}>
        <CoverArt key={coverSrc(b)} book={b} />
        <span className="sr-only">{b.title}</span>
      </a>
      <button className={`book-star${b.favorite ? " on" : ""}`} onClick={onStar} aria-pressed={!!b.favorite}
        aria-label={b.favorite ? `Remove ${b.title} from Favorites` : `Add ${b.title} to Favorites`} title={b.favorite ? "Favorite" : "Add to Favorites"}>
        <Icon name="Star" size={14} />
      </button>
      <div className="book-meta">
        <span className="book-title" title={b.title}>{b.title}</span>
        <button className="icon-btn sm" onClick={onEdit} aria-label={`Edit ${b.title}`} title={b.fixed ? "Edit tags" : "Edit"}><Icon name="Pencil" size={13} /></button>
      </div>
      {b.author && <span className="book-author" title={b.author}>{b.author}</span>}
    </div>
  );
}

function BookList({ shelves, onOpen, onStar, onEdit }: { shelves: { name: string; books: Book[] }[]; onOpen: (b: Book) => void; onStar: (b: Book) => void; onEdit: (b: Book) => void }) {
  return (
    <table className="lib-list">
      <thead><tr><th aria-label="Favorite" /><th>Title</th><th>Collection</th><th>Source</th><th className="num">Opens</th><th>Last opened</th><th>Added</th><th aria-label="Edit" /></tr></thead>
      <tbody>
        {shelves.flatMap((s) => s.books).map((b) => (
          <tr key={b.id}>
            <td><button className={`book-star inline${b.favorite ? " on" : ""}`} onClick={() => onStar(b)} aria-pressed={!!b.favorite}
              aria-label={b.favorite ? `Remove ${b.title} from Favorites` : `Add ${b.title} to Favorites`}><Icon name="Star" size={13} /></button></td>
            <td>
              <a className="lib-list-title" href={bookHref(b.url, apiBase())} target="_blank" rel="noreferrer" onClick={() => onOpen(b)} onAuxClick={(e) => { if (e.button === 1) onOpen(b); }}>
                <span className="lib-thumb" style={{ "--cover": coverColor(b.title) } as React.CSSProperties}><CoverArt key={coverSrc(b)} book={b} mini /></span>
                <span className="lib-list-text"><span className="truncate">{b.title}</span>{b.author && <span className="lib-list-author truncate">{b.author}</span>}</span>
                {b.mock && <span className="book-badge mock">Mock</span>}
              </a>
            </td>
            <td>{b.shelf}</td>
            <td>{sourceLabel(b.url) || "—"}</td>
            <td className="num">{b.openCount ?? 0}</td>
            <td>{when(b.lastOpened)}</td>
            <td>{when(b.addedAt)}</td>
            <td><button className="icon-btn sm" onClick={() => onEdit(b)} aria-label={`Edit ${b.title}`} title={b.fixed ? "Edit tags" : "Edit"}><Icon name="Pencil" size={13} /></button></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function BookEditor({ book, isNew, shelves, onSave, onRemove, onClose }: {
  book: Book; isNew: boolean; shelves: string[]; onSave: (b: Book) => void; onRemove: (id: string) => void; onClose: () => void;
}) {
  const [b, setB] = useState(book);
  const [tags, setTags] = useState((book.tags ?? []).join(", "));
  const [confirm, setConfirm] = useState(false);
  const set = <K extends keyof Book>(k: K, v: Book[K]) => setB((x) => ({ ...x, [k]: v }));
  const fixed = !!book.fixed;
  const urlOk = isBookUrl(b.url);
  const canSave = fixed || (!!b.title.trim() && urlOk);
  const submit = () => {
    if (!canSave) return;
    const t = parseTags(tags);
    onSave({ ...b, title: b.title.trim(), url: b.url.trim(), shelf: b.shelf.trim() || "Books", author: b.author?.trim() || undefined, cover: b.cover?.trim() || undefined, tags: t.length ? t : undefined });
  };
  const tagField = (
    <label className="field"><span>Tags <span className="muted">(comma-separated, e.g. Clinic, Boards)</span></span>
      <input className="input" autoFocus={fixed} value={tags} onChange={(e) => setTags(e.target.value)} placeholder="Clinic, Boards" />
    </label>
  );
  return (
    <div className="overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="dialog" role="dialog" aria-modal="true" aria-label={isNew ? "Add book" : `Edit ${book.title}`} style={{ width: "min(480px, 100%)" }}
        onKeyDown={(e) => { if (e.key === "Escape") onClose(); }}>
        <div className="dialog-head">
          <h2>{isNew ? "Add book" : fixed ? "Edit tags" : "Edit book"}</h2>
          <button className="icon-btn" style={{ marginLeft: "auto" }} onClick={onClose} aria-label="Close"><Icon name="X" size={16} /></button>
        </div>
        <form className="dialog-body app-editor-body" onSubmit={(e) => { e.preventDefault(); submit(); }}>
          {fixed
            ? <><p className="small muted" style={{ margin: 0 }}>{book.title} is a file in the NAS Library folder. Its name and link come from the folder; tags are kept in CQ OS.</p>{tagField}</>
            : <>
                <label className="field"><span>Title</span><input className="input" autoFocus value={b.title} onChange={(e) => set("title", e.target.value)} placeholder="e.g. Ferri's Clinical Advisor 2027" /></label>
                <label className="field"><span>Link</span><input className="input" value={b.url} onChange={(e) => set("url", e.target.value)} placeholder="https://…" aria-invalid={!!b.url && !urlOk} />
                  {!!b.url && !urlOk && <span className="tiny" style={{ color: "var(--red)" }}>Start with http:// or https:// (or /api/ for a folder CQ OS serves)</span>}
                </label>
                <div className="grid cols-2" style={{ gap: 12 }}>
                  <label className="field"><span>Collection</span><input className="input" list="book-shelves" value={b.shelf} onChange={(e) => set("shelf", e.target.value)} /></label>
                  <label className="field"><span>Type</span>
                    <select className="select" value={b.kind} onChange={(e) => set("kind", e.target.value as BookKind)}>
                      <option value="book">Book</option><option value="chapter">Chapter</option><option value="link">Header link (no cover)</option>
                    </select>
                  </label>
                </div>
                <datalist id="book-shelves">{shelves.map((s) => <option key={s} value={s} />)}</datalist>
                {tagField}
                <label className="field"><span>Cover image link <span className="muted">(optional; a cover is drawn from the title otherwise)</span></span>
                  <input className="input" value={b.cover ?? ""} onChange={(e) => set("cover", e.target.value)} placeholder="https://…/cover.jpg" />
                </label>
              </>}
          <button type="submit" hidden />
        </form>
        <div className="dialog-foot">
          {!isNew && !fixed && (confirm
            ? <><span className="small" style={{ marginRight: "auto", color: "var(--red)" }}>Remove this book from the shelf? The book itself is not affected.</span>
                <button className="btn" onClick={() => setConfirm(false)}>Keep</button><button className="btn btn-danger" onClick={() => onRemove(book.id)}>Remove</button></>
            : <button className="btn btn-ghost btn-danger" style={{ marginRight: "auto" }} onClick={() => setConfirm(true)}><Icon name="Trash2" size={14} />Remove</button>)}
          {!confirm && <><button className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={!canSave} onClick={submit}>{isNew ? "Add book" : "Save"}</button></>}
        </div>
      </div>
    </div>
  );
}
