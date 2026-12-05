// The part of the accessibility audit (Z02) that runs inside the page. These functions are put into the page as
// source text (`probeSource`), so each may call only the others of this file and the page's own globals.
import type { Box } from "./contrast.ts";

export interface ProbeText {
  text: string;
  color: [number, number, number, number];
  size: number;
  weight: number;
  rects: Box[];
}

export interface ProbeTarget {
  what: string;
  width: number;
  height: number;
}

export interface ProbeFocus {
  index: number;
  signature: string;
  what: string;
}

export interface Probe {
  texts: ProbeText[];
  small: ProbeTarget[];
  focusables: ProbeFocus[];
}

/** Below this, a target fails (the product's rule, stricter than WCAG 2.5.8). */
const TARGET_PX = 32;

function parseColor(value: string): [number, number, number, number] {
  const parts = value.match(/[\d.]+/g)?.map(Number) ?? [];
  if (value.startsWith("color(srgb"))
    return [(parts[0] ?? 0) * 255, (parts[1] ?? 0) * 255, (parts[2] ?? 0) * 255, parts[3] ?? 1];
  return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0, parts[3] ?? 1];
}

function opacityOf(el: Element): number {
  let opacity = 1;
  for (let at: Element | null = el; at; at = at.parentElement)
    opacity *= Number(getComputedStyle(at).opacity);
  return opacity;
}

function shown(el: Element): boolean {
  const box = el.getBoundingClientRect();
  if (box.width < 2 || box.height < 2) return false;
  if (box.bottom <= 0 || box.right <= 0 || box.top >= innerHeight || box.left >= innerWidth)
    return false;
  const style = getComputedStyle(el);
  return style.visibility === "visible" && opacityOf(el) > 0;
}

/** WCAG 1.4.3 and 2.5.8 do not ask it of an inactive control, nor of what a modal dialog hides. */
function exempt(el: Element): boolean {
  if (el.closest('[aria-hidden="true"], [inert]')) return true;
  if (el.closest(':disabled, [aria-disabled="true"], [data-disabled]')) return true;
  const control = el.closest("label")?.control as HTMLInputElement | null | undefined;
  return control?.disabled === true;
}

/** The part of a box that ancestors with overflow other than visible let through, and the window. */
function clipBox(el: Element, box: Box): Box | null {
  const out = { left: box.left, top: box.top, right: box.right, bottom: box.bottom };
  out.left = Math.max(out.left, 0);
  out.top = Math.max(out.top, 0);
  out.right = Math.min(out.right, innerWidth);
  out.bottom = Math.min(out.bottom, innerHeight);
  // The element itself clips its own text (overflow hidden), then every ancestor that clips.
  for (let at: Element | null = el; at; at = at.parentElement) {
    const style = getComputedStyle(at);
    if (style.overflowX === "visible" && style.overflowY === "visible") continue;
    const edge = at.getBoundingClientRect();
    out.left = Math.max(out.left, edge.left);
    out.top = Math.max(out.top, edge.top);
    out.right = Math.min(out.right, edge.right);
    out.bottom = Math.min(out.bottom, edge.bottom);
  }
  return out.right - out.left >= 1 && out.bottom - out.top >= 1 ? out : null;
}

/** Whether something else lies over the box (a floating bar, a dialog): such text is not on screen there. */
function covered(el: Element, box: Box): boolean {
  // Points over the whole ink band: a floating bar that cuts a line in part covers it too.
  const height = box.bottom - box.top;
  const ys = [0.25, 0.5, 0.75].map((share) => box.top + height * share);
  const xs = [box.left + 1, (box.left + box.right) / 2, box.right - 1];
  return ys.some((y) =>
    xs.some((x) => {
      const hit = document.elementFromPoint(x, y);
      return hit !== null && hit !== el && !el.contains(hit) && !hit.contains(el);
    }),
  );
}

function sampleOf(el: Element, text: string, color: string, rects: Box[]): ProbeText | null {
  const kept = rects
    .map((rect) => {
      const kept = clipBox(el, rect);
      // A line its scroll box shows less than half of is read by scrolling to it, not where it is cut.
      return kept && kept.bottom - kept.top >= (rect.bottom - rect.top) / 2 ? kept : null;
    })
    .filter((rect): rect is Box => rect !== null && !covered(el, rect));
  if (kept.length === 0) return null;
  const style = getComputedStyle(el);
  const [r, g, b, a] = parseColor(color);
  return {
    text: text.trim().replace(/\s+/g, " ").slice(0, 40),
    color: [r, g, b, a * opacityOf(el)],
    size: Number.parseFloat(style.fontSize),
    weight: Number(style.fontWeight),
    rects: kept,
  };
}

function probeTexts(): ProbeText[] {
  const found: ProbeText[] = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const el = node.parentElement;
    if (!el || !node.textContent?.trim() || el.closest("svg, script, style, noscript")) continue;
    if (!shown(el) || exempt(el)) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    const rects = [...range.getClientRects()].filter((rect) => rect.width >= 1 && rect.height >= 4);
    const sample = sampleOf(el, node.textContent, getComputedStyle(el).color, rects);
    if (sample) found.push(sample);
  }
  return found;
}

/** The typed value or, when empty, the placeholder of every text field. */
function probeFields(): ProbeText[] {
  const found: ProbeText[] = [];
  for (const el of document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
    'input:not([type="checkbox"]):not([type="radio"]):not([type="hidden"]), textarea',
  )) {
    if (!shown(el) || exempt(el)) continue;
    const text = el.value || el.placeholder;
    if (!text) continue;
    const style = getComputedStyle(el);
    const color = el.value ? style.color : getComputedStyle(el, "::placeholder").color;
    const box = el.getBoundingClientRect();
    const padX = Number.parseFloat(style.paddingLeft) + Number.parseFloat(style.borderLeftWidth);
    const padY = Number.parseFloat(style.paddingTop) + Number.parseFloat(style.borderTopWidth);
    const inner = {
      left: box.left + padX,
      top: box.top + padY,
      right: box.right - padX,
      bottom: box.bottom - padY,
    };
    const sample = sampleOf(el, text, color, [inner]);
    if (sample) found.push(sample);
  }
  return found;
}

function describeEl(el: Element): string {
  const text = (el.getAttribute("aria-label") || el.textContent || "")
    .trim()
    .replace(/\s+/g, " ")
    .slice(0, 30);
  return `${el.getAttribute("role") ?? el.tagName.toLowerCase()} ${text}`.trim();
}

function probeTargets(): ProbeTarget[] {
  const found: ProbeTarget[] = [];
  const selector =
    'button, input:not([type="hidden"]), [role="button"], [role="tab"], [role="menuitem"], [role="menuitemradio"], [role="menuitemcheckbox"], [role="switch"], [role="checkbox"], [role="radio"]';
  for (const el of document.querySelectorAll(selector)) {
    if (exempt(el)) continue;
    const choice =
      /^(checkbox|radio)$/.test((el as HTMLInputElement).type ?? "") ||
      /^(checkbox|radio)$/.test(el.getAttribute("role") ?? "");
    const area = choice ? (el.closest("label") ?? el) : el;
    if (!shown(area)) continue;
    const box = area.getBoundingClientRect();
    if (box.width < TARGET_PX - 0.5 || box.height < TARGET_PX - 0.5)
      found.push({
        what: describeEl(el),
        width: Math.round(box.width),
        height: Math.round(box.height),
      });
  }
  return found;
}

function signatureOf(el: Element): string {
  const type = (el as HTMLInputElement).type ?? "";
  return [el.tagName, el.getAttribute("role") ?? "", type, el.getAttribute("class") ?? ""].join(
    "|",
  );
}

/** Every control Tab reaches; with a modal dialog open, only those inside it. */
function probeFocusables(): ProbeFocus[] {
  const dialogs = [
    ...document.querySelectorAll(
      '[role="dialog"][aria-modal="true"], [role="alertdialog"][aria-modal="true"]',
    ),
  ];
  const scope = dialogs.at(-1) ?? document.body;
  const found: ProbeFocus[] = [];
  const all = scope.querySelectorAll<HTMLElement>(
    "a[href], button, input, select, textarea, [tabindex]",
  );
  for (const el of all) {
    if (el.tabIndex < 0 || exempt(el) || (el as HTMLInputElement).type === "hidden") continue;
    if (!shown(el) && !shown(el.closest("label") ?? el)) continue;
    const index = found.length;
    el.setAttribute("data-a11y-focus", String(index));
    found.push({ index, signature: signatureOf(el), what: describeEl(el) });
  }
  return found;
}

function probe(): Probe {
  return {
    texts: [...probeTexts(), ...probeFields()],
    small: probeTargets(),
    focusables: probeFocusables(),
  };
}

const PROBE_PARTS = [
  parseColor,
  opacityOf,
  shown,
  exempt,
  clipBox,
  covered,
  sampleOf,
  probeTexts,
  probeFields,
  describeEl,
  probeTargets,
  signatureOf,
  probeFocusables,
  probe,
];

/** The script that puts `window.__a11yProbe` into a page. */
export const probeSource = `(() => { const TARGET_PX = ${TARGET_PX}; ${PROBE_PARTS.map(String).join("\n")}; window.__a11yProbe = probe; })();`;
