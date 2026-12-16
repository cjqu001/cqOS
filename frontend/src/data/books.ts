import type { Book } from "../core/books";

/** Synthetic demo shelf (public demo / first run). Real links live only in the local backend. */
export function seedBooks(): Book[] {
  const at = "2026-12-01T00:00:00.000Z";
  const b = (id: string, title: string, shelf: string, kind: Book["kind"] = "book", use: Partial<Book> = {}): Book =>
    ({ id, title, shelf, kind, url: "https://example.org/books/" + id, mock: true, addedAt: at, ...use });
  return [
    b("mb1", "Handbook of Primary Care 2026", "Reference", "book", { favorite: true, openCount: 9, lastOpened: "2026-12-12T09:10:00.000Z", tags: ["Clinic"] }),
    b("mb2", "Pocket Guide to Clinical Medicine", "Reference", "book", { openCount: 3, lastOpened: "2026-12-10T18:00:00.000Z", tags: ["Wards"] }),
    b("mb3", "Bedside Physical Examination: A Practical Guide", "Physical exam", "book", { tags: ["Clinic"] }),
    b("mb4", "Introduction to Point-of-Care Ultrasound", "Ultrasound", "book", { favorite: true, openCount: 5, lastOpened: "2026-12-11T13:30:00.000Z" }),
    b("mb5", "Office Procedures Atlas", "Procedures & orthopaedics", "book", { addedAt: "2026-12-05T00:00:00.000Z" }),
    b("mb6", "Prenatal Visits", "Saved chapters", "chapter", { openCount: 1, lastOpened: "2026-12-08T08:00:00.000Z", tags: ["Clinic"] }),
  ];
}
