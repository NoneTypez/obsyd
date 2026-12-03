import type {
  NetworkSourceRow_Serialize,
  RevealedKey,
  SourceCheck,
  SourceDetails_Serialize,
  SourceDraft_Deserialize,
} from "./bindings";
import type { Lang } from "./i18n/lang";

/** What «About» shows of the build. */
export interface AboutInfo {
  version: string;
}

export type NetworkSource = NetworkSourceRow_Serialize;
export type SourceDraft = SourceDraft_Deserialize;
export type SourceDetails = SourceDetails_Serialize;
export type SourceDetail = SourceDetails["networks"][number];

/**
 * The settings of the core. The language (S01, ADR 0096) is kept in the core's preferences file, readable before the
 * vault opens. The own sources of the networks (S02, ADR 0097): a draft is checked before it is stored (`saveChecked`
 * stores the one that passed, `forgetChecked` drops it); the API key goes in once and comes back only through
 * `revealKey` after the password. A failed call rejects with `SourceError` (`{ kind }`).
 */
export interface SettingsService {
  language: () => Promise<Lang>;
  setLanguage: (lang: Lang) => Promise<null>;
  about: () => Promise<AboutInfo>;
  sources: () => Promise<NetworkSource[]>;
  checkSource: (draft: SourceDraft) => Promise<SourceCheck>;
  saveChecked: () => Promise<null>;
  forgetChecked: () => Promise<null>;
  /** «Check» of a network as the core reads it now. */
  checkOne: (network: string) => Promise<SourceCheck>;
  /** The data sources tab: replies, last answers and requests a minute. */
  details: () => Promise<SourceDetails>;
  revealKey: (network: string, password: string) => Promise<RevealedKey>;
  onRevealExpired: (listener: (id: number) => void) => () => void;
}
