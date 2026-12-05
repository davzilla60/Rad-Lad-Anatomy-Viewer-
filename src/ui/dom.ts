// Tiny DOM helper. Text is always set via textContent (never innerHTML) so data cannot inject markup.
type Child = Node | string | null | undefined | false;
type Attrs = Record<string, string | number | boolean | EventListener | undefined | null>;

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...children: (Child | Child[])[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2).toLowerCase(), v as EventListener);
    else if (k === "class") el.className = String(v);
    else if (v === true) el.setAttribute(k, "");
    else el.setAttribute(k, String(v));
  }
  for (const c of children.flat()) if (c !== null && c !== undefined && c !== false) el.append(c instanceof Node ? c : document.createTextNode(c));
  return el;
}

export function clear(el: Element) { while (el.firstChild) el.firstChild.remove(); }

export function toast(message: string, ms = 3200) {
  const host = document.getElementById("toasts");
  if (!host) return;
  const t = h("div", { class: "toast", role: "status" }, message);
  host.append(t);
  setTimeout(() => t.remove(), ms);
}
