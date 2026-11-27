# Academic writing application

**Objective:** replace Microsoft Word for academic writing and publishing workflows — not reproduce every Word feature.

![Academic writing](docs/screenshots/12-academic-writing.png)

## Phase 1 prototype (working)
- Manuscript linked to a research project, journal template label, author list, status
- Structured IMRaD sections (Abstract, Introduction, Methods, Results, Discussion, Conclusion, References) with per-section word counts and a word target
- Autosave (debounced) to local storage / backend
- Comments per section with resolve/reopen; open-comment badges in the text
- Version history with manual snapshots
- Citation insertion from the project’s Zotero collection as `[@citekey]`; Preview renders numbered Vancouver citations and the bibliography
- Markdown export (client-side)
- Track-changes concept toggle (illustrative only)

## Target feature set
| Group | Features | Phase |
|---|---|---|
| Writing | Rich text, tables, figures & captions, footnotes, comments, suggested edits, track changes, version history, autosave, word counts, journal templates | 5 |
| Research | Zotero integration, CSL citation styles, automatic bibliography, DOI/PMID metadata, linked articles & PDFs | 5 |
| Collaboration | Co-author invites, real-time co-editing, discussions, suggestions, contribution tracking, document-level access | 4–5 |
| Export | DOCX, PDF, Markdown, LaTeX, journal formatting, submission packages | 5 |

## Technology evaluation
| Candidate | Licence | Verdict |
|---|---|---|
| **ProseMirror** | MIT | ✅ Core editor model — schema-based, handles track changes & comments well |
| **Tiptap (open-source core)** | MIT | ✅ Ergonomic layer over ProseMirror; use only MIT extensions (Pro extensions not required) |
| **Yjs** + y-prosemirror | MIT | ✅ CRDT for real-time co-editing; self-hosted y-websocket server |
| **citeproc-js** | CPAL/AGPL dual | ⚠️ Standard CSL processor; AGPL obligations acceptable for a self-hosted app — confirm before redistribution |
| **Citation.js** | MIT | ✅ Parse DOI/PMID/BibTeX → CSL-JSON |
| **Zotero API** (local or web) | — | ✅ Source of references |
| **Pandoc** | GPL-2.0+ | ✅ Run as a separate process for DOCX/PDF/LaTeX export (installed on this machine: pandoc 3.10) |

No paid collaboration or editing features are required.

## Planned architecture
```mermaid
flowchart LR
  E[Editor<br/>ProseMirror/Tiptap] <--> Y[Yjs doc] <--> WS[y-websocket<br/>self-hosted]
  E -- cite --> Z[Zotero adapter] --> CJ[Citation.js → CSL-JSON]
  E -- export --> API[CQ OS backend] --> P[Pandoc + CSL<br/>DOCX · PDF · LaTeX]
  Y --> S[(Snapshots / versions)]
```

![Collaborative writing](docs/workflows/wf-cowriting.svg)
![Publication](docs/workflows/wf-publish.svg)
