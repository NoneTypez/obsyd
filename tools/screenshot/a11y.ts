// The accessibility audit of one open state (Z02): text contrast against the pixels drawn under it, accessible
// names as Chrome computes them, targets of 32 px and a visible keyboard focus.
import type { CDPSession, Page } from "playwright-core";
import { type Probe, probeSource } from "./a11y-probe.ts";
import { judgeText, type Rgb } from "./contrast.ts";
import { diffImages } from "./diff.ts";
import { decodePng, type Rgba } from "./png.ts";

export type Rule = "contrast" | "name" | "target" | "focus";

export interface Issue {
  rule: Rule;
  /** The element: its text, or its role and name. */
  what: string;
  detail: string;
}

/** Every text made transparent: what is left under a line is its background. */
const NO_TEXT_CSS =
  "*,*::before,*::after{color:transparent!important;-webkit-text-fill-color:transparent!important;text-shadow:none!important;caret-color:transparent!important}*::placeholder{color:transparent!important}";

/** Fewer changed pixels than this between focused and not is no visible focus. */
const FOCUS_MIN_PX = 20;
/** Room around a control for its ring (outline offset and width). */
const FOCUS_MARGIN = 8;

/** Roles a person operates, and containers that need a name to be told apart. */
const NAMED_ROLES = new Set([
  "button",
  "link",
  "textbox",
  "searchbox",
  "combobox",
  "checkbox",
  "radio",
  "switch",
  "tab",
  "menuitem",
  "menuitemcheckbox",
  "menuitemradio",
  "option",
  "slider",
  "spinbutton",
  "listbox",
  "dialog",
  "alertdialog",
  "table",
  "grid",
  "radiogroup",
]);

const alpha = (value: number) => (value >= 0.995 ? "" : ` at ${Math.round(value * 100)}%`);
const hex = (rgb: Rgb) =>
  `#${rgb.map((c) => Math.round(c).toString(16).padStart(2, "0")).join("")}`;

async function contrastIssues(page: Page, probe: Probe): Promise<Issue[]> {
  const style = await page.addStyleTag({ content: NO_TEXT_CSS });
  const background: Rgba = decodePng(
    await page.screenshot({ animations: "disabled", caret: "hide" }),
  );
  await style.evaluate((node) => node.remove());
  const issues: Issue[] = [];
  for (const text of probe.texts) {
    const judged = judgeText(text, background);
    if (judged.ratio === null || judged.ratio >= judged.need) continue;
    const [r, g, b] = text.color;
    issues.push({
      rule: "contrast",
      what: text.text,
      detail: `${judged.ratio} < ${judged.need} (${hex([r, g, b])}${alpha(text.color[3])} on ${hex(judged.background ?? [0, 0, 0])})`,
    });
  }
  return issues;
}

interface AxNode {
  ignored: boolean;
  role?: { value?: string };
  name?: { value?: string };
  backendDOMNodeId?: number;
}

async function nameIssues(page: Page): Promise<Issue[]> {
  const cdp = await page.context().newCDPSession(page);
  try {
    const { nodes } = (await cdp.send("Accessibility.getFullAXTree")) as { nodes: AxNode[] };
    const issues: Issue[] = [];
    for (const node of nodes) {
      const role = node.role?.value ?? "";
      if (node.ignored || !NAMED_ROLES.has(role) || String(node.name?.value ?? "").trim()) continue;
      const html = node.backendDOMNodeId ? await outerHtml(cdp, node.backendDOMNodeId) : "";
      issues.push({ rule: "name", what: `${role} ${html}`.trim(), detail: "no accessible name" });
    }
    return issues;
  } finally {
    await cdp.detach();
  }
}

async function outerHtml(cdp: CDPSession, id: number): Promise<string> {
  const { object } = await cdp.send("DOM.resolveNode", { backendNodeId: id });
  if (!object.objectId) return "";
  const { result } = await cdp.send("Runtime.callFunctionOn", {
    objectId: object.objectId,
    functionDeclaration: "function () { return this.outerHTML.slice(0, 100); }",
    returnByValue: true,
  });
  return String(result.value ?? "");
}

async function focusShows(page: Page, index: number): Promise<boolean | null> {
  const box = await page.evaluate((at) => {
    const el = document.querySelector<HTMLElement>(`[data-a11y-focus="${at}"]`);
    if (!el) return null;
    el.focus({ focusVisible: true } as FocusOptions);
    if (document.activeElement !== el) return null;
    const own = el.getBoundingClientRect();
    const label = el.closest("label")?.getBoundingClientRect() ?? own;
    const left = Math.min(own.left, label.left);
    const top = Math.min(own.top, label.top);
    return {
      left,
      top,
      right: Math.max(own.right, label.right),
      bottom: Math.max(own.bottom, label.bottom),
    };
  }, index);
  if (!box) return null;
  const size = page.viewportSize() ?? { width: 0, height: 0 };
  const x = Math.max(0, Math.floor(box.left - FOCUS_MARGIN));
  const y = Math.max(0, Math.floor(box.top - FOCUS_MARGIN));
  const width = Math.min(size.width, Math.ceil(box.right + FOCUS_MARGIN)) - x;
  const height = Math.min(size.height, Math.ceil(box.bottom + FOCUS_MARGIN)) - y;
  if (width < 1 || height < 1) return null;
  const clip = { x, y, width, height };
  const focused = decodePng(await page.screenshot({ clip, caret: "hide" }));
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  const plain = decodePng(await page.screenshot({ clip, caret: "hide" }));
  return diffImages(focused, plain).pixels >= FOCUS_MIN_PX;
}

/** Each kind of control (`seen`, shared by the whole sweep) is checked once: its focus style is its component's. */
async function focusIssues(page: Page, probe: Probe, seen: Set<string>): Promise<Issue[]> {
  const issues: Issue[] = [];
  await page.keyboard.press("Tab");
  for (const focusable of probe.focusables) {
    if (seen.has(focusable.signature)) continue;
    const shows = await focusShows(page, focusable.index);
    if (shows === null) continue;
    seen.add(focusable.signature);
    if (!shows) issues.push({ rule: "focus", what: focusable.what, detail: "focus does not show" });
  }
  return issues;
}

/** Audits the page as it stands; focus goes last, since moving it may open a tooltip. */
export async function auditPage(page: Page, seen: Set<string>): Promise<Issue[]> {
  await page.addScriptTag({ content: probeSource });
  const probe = await page.evaluate(() =>
    (window as unknown as { __a11yProbe: () => Probe }).__a11yProbe(),
  );
  const targets: Issue[] = probe.small.map((target) => ({
    rule: "target",
    what: target.what,
    detail: `${target.width}x${target.height}`,
  }));
  const contrast = await contrastIssues(page, probe);
  const names = await nameIssues(page);
  const focus = await focusIssues(page, probe, seen);
  return [...contrast, ...names, ...targets, ...focus];
}
