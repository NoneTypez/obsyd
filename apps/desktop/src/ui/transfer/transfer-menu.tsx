import type { Translator } from "../../core/i18n/translator";
import type {
  TransferDirection,
  TransferTarget,
  TransferTargets,
} from "../../core/transfers-service";
import { exchangeLogo, exchangeRank } from "../brand/exchanges";
import { Logo, Monogram } from "../brand/Logo";
import type { MenuEntry, MenuItemData } from "../Menu";

/** What the person chose in a submenu: the direction and the exchange the transfer dialog opens on. */
export interface TransferPick {
  direction: TransferDirection;
  exchange: string;
}

/** Why an exchange cannot be chosen, or how many wallets it leaves out; nothing to say otherwise. The core has no
 * withdrawals on HTX and the catalog no sentence for it (Q80): that row is off without a word. */
function noteOf(tr: Translator, target: TransferTarget): string | undefined {
  switch (target.state) {
    case "notConnected":
      return tr.t("tx.sub.notConnected");
    case "notResponding":
      return tr.t("tx.sub.notResponding");
    case "noAddress":
      return tr.t("tx.sub.noAddress");
    case "ok":
      return target.missing > 0 ? tr.plural("tx.sub.missing", target.missing) : undefined;
    default:
      return undefined;
  }
}

function exchangeRow(tr: Translator, target: TransferTarget, onPick: () => void): MenuItemData {
  const logo = exchangeLogo(target.id);
  const note = noteOf(tr, target);
  return {
    label: target.name,
    lead: logo ? <Logo name={logo} /> : <Monogram text={target.name} />,
    disabled: target.state !== "ok",
    onSelect: onPick,
    ...(note ? { note } : {}),
  };
}

/**
 * «Deposit to exchange ▸» and «Withdraw from exchange ▸» of a row menu (EX-08, EX-09; W09, ADR 0066): each opens
 * the exchanges in the order of the exchanges screen, with what the core says of every one for the wallets the
 * menu acts on (`transfer_targets`). An exchange that cannot take part is shown with its reason and cannot be
 * chosen. Until the core has answered a submenu has no rows and draws no box. `open` holds one submenu open on
 * show (a reference state). The wallets and the profiles menus share it.
 */
export function transferEntries(args: {
  tr: Translator;
  targets?: TransferTargets | undefined;
  open?: TransferDirection | undefined;
  onPick: (pick: TransferPick) => void;
}): MenuEntry[] {
  const { tr, targets, onPick } = args;
  const rows = (direction: TransferDirection): MenuEntry[] =>
    [...(targets?.[direction] ?? [])]
      .sort((a, b) => exchangeRank(a.id) - exchangeRank(b.id))
      .map((target) => exchangeRow(tr, target, () => onPick({ direction, exchange: target.id })));
  const entry = (direction: TransferDirection): MenuItemData => ({
    label: tr.t(direction === "deposit" ? "tx.menu.deposit" : "tx.menu.withdraw"),
    icon: direction === "deposit" ? "send" : "download",
    items: rows(direction),
    sub: { label: tr.t("tx.menu.exchanges"), open: args.open === direction },
  });
  return [entry("deposit"), entry("withdraw")];
}
