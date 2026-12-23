import { useLayoutEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { usePhone } from "../core/usePhone";

const SLOT_ID = "topbar-actions";

/** Where a page's own buttons appear in the top bar, right after search. */
export function TopbarSlot() {
  return <div id={SLOT_ID} className="topbar-actions" />;
}

/** A page's buttons, shown in the top bar beside search. On a phone, where the top bar has no room, they stay on the page. */
export function TopbarActions({ children }: { children: ReactNode }) {
  const phone = usePhone();
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => setSlot(document.getElementById(SLOT_ID)), []);
  if (phone) return <div className="proj-bar">{children}</div>;
  return slot && createPortal(children, slot);
}
