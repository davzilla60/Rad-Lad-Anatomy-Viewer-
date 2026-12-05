// Wix / iframe bridge (spec 4.4). Messages are only exchanged with explicitly allowed origins.
// Configure allowed parent origins at build time: VITE_EMBED_ORIGINS="https://www.rad-lad.com,https://editor.wix.com"
import { parseUrlState, serializeUrlState, type UrlState } from "./url-state";

const ALLOWED = (import.meta.env.VITE_EMBED_ORIGINS ?? "")
  .split(",").map((s: string) => s.trim()).filter(Boolean);

export const isEmbedded = () => window.parent !== window;

export function isAllowedOrigin(origin: string, allowed: string[] = ALLOWED): boolean {
  return allowed.includes(origin);
}

/** Tell the parent page the current deep link and content height (for responsive iframe sizing). */
export function postState(state: UrlState) {
  if (!isEmbedded()) return;
  const msg = { type: "radlad:state", query: serializeUrlState(state), height: document.documentElement.scrollHeight };
  for (const origin of ALLOWED) window.parent.postMessage(msg, origin);
}

/** Accept navigation requests from the parent page. Only query-string state is accepted, never URLs to load. */
export function listenForNavigation(onNavigate: (state: UrlState) => void) {
  window.addEventListener("message", (e: MessageEvent) => {
    if (!isAllowedOrigin(e.origin)) return;
    const d = e.data;
    if (!d || typeof d !== "object" || d.type !== "radlad:navigate" || typeof d.query !== "string" || d.query.length > 2000) return;
    onNavigate(parseUrlState(d.query).state);
  });
}
