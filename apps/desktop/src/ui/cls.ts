/** Joins class names, skipping the missing ones (a CSS module class is typed as possibly undefined). */
export function cls(...names: Array<string | false | undefined>): string {
  return names.filter(Boolean).join(" ");
}
