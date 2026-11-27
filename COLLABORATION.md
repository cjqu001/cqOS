# Collaboration

![Collaboration model](docs/diagrams/collaboration.svg)

## Principle
Collaborators access **individual projects**, never your personal CQ OS dashboard. Your habits, email, calendar, finances, private tasks and other projects stay private.

## Access model (in the data model since Phase 1)
```ts
type AccessRole = "owner" | "editor" | "commenter" | "viewer";
interface Collaborator { id; name; role; access: Record<projectId, AccessRole> }
```
| Role | Can |
|---|---|
| Owner | Everything, manage access (you) |
| Editor | Edit tasks, documents, manuscripts, files in the project |
| Commenter | Comment and suggest |
| Viewer | Read only |

Phase 1 lets you assign roles per project and **preview as a collaborator** (Project → Collaboration) to see exactly what they would see.

![Project collaboration](docs/screenshots/11-project-collaboration.png)

## Phase 4 implementation plan
1. **Accounts:** backend user table; you are the owner; collaborators sign in to a separate **project portal** (email magic links or passkeys; no third-party auth required).
2. **Enforcement:** every API route scoped by `projectId` and checked against `access` server-side; personal routes (`/api/state/*`) owner-only.
3. **Invitations:** expiring signed links.
4. **Shared content:** project tasks, comments/discussions, manuscripts (Yjs rooms per document), shared NAS folders mounted per project, Zotero group libraries.
5. **Activity & contributions:** append-only activity log per project.
6. **Network:** collaborators reach only the portal through a tunnel (e.g. Cloudflare Tunnel) — never your LAN or NAS directly.
