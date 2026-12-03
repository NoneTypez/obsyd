import { shortAddress } from "../../../core/format";
import type { Lang } from "../../../core/i18n/lang";
import type {
  AuditAction,
  AuditObject,
  AuditResult,
  AuditWallet,
  AuditWhy,
  PermitRun,
} from "../../../core/log-service";
import { usdShort } from "../../../core/run-words";
import { chainOf } from "../../../ui/brand/chains";
import type { IconName } from "../../../ui/Icon";
import type { PillKind } from "../../../ui/Pill";

type Translate = (key: string, vars?: Record<string, string | number>) => string;

/** The kind of a record (`lg.aud.act.*`); a new master password reads «Password change». */
export function actionText(action: AuditAction, t: Translate): string {
  return t(`lg.aud.act.${action === "rekey" ? "password" : action}`);
}

// The account services of the schema by their catalog words (`other` is the catalog's `misc`).
const SERVICE: Record<string, string> = { other: "misc" };

function walletName(wallet: AuditWallet): string {
  const owner = wallet.profile || wallet.label || shortAddress(wallet.address);
  return `${owner} · ${chainOf(wallet.chain).label}`;
}

// The data sets whose export the reference names by words of its own; the others by their name in the dialog.
const SETS: Record<string, string> = {
  wallets: "lg.aud.obj.wallets",
  run_events: "lg.aud.obj.logRuns",
};

function runOf(run: PermitRun, t: Translate): string {
  switch (run.kind) {
    case "project":
      return run.plugin ? `${run.project} · ${run.plugin}` : run.project;
    case "transfer":
      return t("wl.send.title");
    case "batch":
    case "withdraw":
      return t("wl.batch.title");
    case "order":
      return t("ex.ord.title");
    default:
      return t("lg.none");
  }
}

/** What a record is about, named by what its ids stand for today; what is gone reads «—». */
export function objectText(object: AuditObject, t: Translate, lang: Lang): string {
  const none = t("lg.none");
  switch (object.kind) {
    case "walletKey":
      return t("lg.aud.obj.walletKey", { name: object.wallet ? walletName(object.wallet) : none });
    case "account": {
      const { account } = object;
      const service = account
        ? t(`pr.acc.kind.${SERVICE[account.service] ?? account.service}`)
        : "";
      return t("lg.aud.obj.accountSecret", {
        name: account ? `${account.profile} · ${service}` : none,
      });
    }
    case "sourceKey": {
      const { source } = object;
      const name = source?.service ? `${source.service} · ${source.network}` : source?.network;
      return t("lg.aud.obj.sourceKey", { name: name ?? none });
    }
    case "export": {
      const own = SETS[object.set];
      return own ? t(own) : t("lg.aud.obj.set", { name: t(`ex2.ds.${object.set}`) });
    }
    case "backup":
      return t("lg.aud.obj.backup", { name: object.name });
    case "exchange":
      return t("lg.aud.obj.exchange", {
        name: object.account ? `${object.exchange} · ${object.account}` : object.exchange,
      });
    case "permit":
      return t("lg.aud.obj.permit", {
        run: runOf(object.run, t),
        limit: object.limit ? usdShort(lang, object.limit) : none,
      });
    default:
      return t("lg.aud.obj.vault");
  }
}

/** A result is always a word and an icon (prototype log.js `RES`). */
export function resultPill(result: AuditResult): { kind: PillKind; icon: IconName } {
  if (result === "ok") return { kind: "done", icon: "check" };
  if (result === "denied") return { kind: "stopped", icon: "alert" };
  return { kind: "failed", icon: "alert" };
}

/** Why a record was refused, when the core knows (`lg.aud.why.*`). */
export function whyText(why: AuditWhy | null, t: Translate): string | null {
  if (why === "unconfirmed") return t("lg.aud.why.password");
  if (why === "keyRefused") return t("lg.aud.why.key");
  return null;
}
