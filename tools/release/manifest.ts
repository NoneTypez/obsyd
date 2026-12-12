// U01 (ADR 0113): the releases list the updater of OBSYD reads. The public repository holds only the installers
// and `latest.json`; the code stays private. A package is announced with the minisign signature `tauri build` wrote
// for it, which binds its version (`requireSignedVersion` in `tauri.conf.json`).

/** The public repository of the installers. */
export const RELEASES_REPO = "NoneTypez/obsyd-releases";
/** The updater's platform key of the only build of v0.1 (Apple silicon, Q121). */
export const PLATFORM = "darwin-aarch64";

/** Where an asset of a release tag is downloaded from. */
export function assetUrl(tag: string, file: string): string {
  return `https://github.com/${RELEASES_REPO}/releases/download/${tag}/${encodeURIComponent(file)}`;
}

/** The names of the release assets of a version. */
export function assetNames(version: string) {
  return {
    dmg: `OBSYD_${version}_aarch64.dmg`,
    archive: `OBSYD_${version}_aarch64.app.tar.gz`,
  };
}

/** The trusted comment of a `.sig` file (base64 of the minisign text), where the signed version is named. */
export function trustedComment(sig: string): string {
  const text = Buffer.from(sig.trim(), "base64").toString("utf8");
  return /^trusted comment: (.*)$/m.exec(text)?.[1] ?? "";
}

/** Whether the signature binds exactly `version` (the updater refuses it otherwise). */
export function signsVersion(sig: string, version: string): boolean {
  const comment = trustedComment(sig);
  return new RegExp(`(^|[\\s\\t])version:${version.replaceAll(".", "\\.")}($|[\\s\\t])`).test(
    comment,
  );
}

export interface UpdaterManifest {
  version: string;
  notes: string;
  pub_date: string;
  platforms: Record<string, { signature: string; url: string }>;
}

/** `latest.json` of a release; refuses a signature that does not bind the version it announces. */
export function updaterManifest(input: {
  version: string;
  notes: string;
  date: Date;
  signature: string;
  url: string;
}): UpdaterManifest {
  if (!signsVersion(input.signature, input.version)) {
    throw new Error(`the signature does not bind version ${input.version}`);
  }
  return {
    version: input.version,
    notes: input.notes.trim(),
    pub_date: input.date.toISOString().replace(/\.\d{3}Z$/, "Z"),
    platforms: { [PLATFORM]: { signature: input.signature.trim(), url: input.url } },
  };
}
