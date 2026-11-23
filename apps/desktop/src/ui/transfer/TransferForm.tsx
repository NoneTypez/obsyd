import { useT } from "../../core/i18n/I18nProvider";
import type { TransferDirection, TransferOptions } from "../../core/transfers-service";
import { Banner } from "../Banner";
import { cls } from "../cls";
import { Icon } from "../Icon";
import { KeyValue } from "../KeyValue";
import { SelectMenu } from "../SelectMenu";
import { TextField } from "../TextField";
import styles from "./Transfer.module.css";
import { amountErrorKey, hintOf, type StatusLine, statusLines, tokenLabel } from "./transfer-state";
import type { TransferFlow } from "./use-transfer";

interface FormProps {
  id: string;
  direction: TransferDirection;
  options: TransferOptions;
  flow: TransferFlow;
}

/** Who takes part and where the money goes: the wallets (one is named) and the kind of address. */
function Summary(props: FormProps) {
  const { t, plural } = useT();
  const { options, direction } = props;
  const deposit = direction === "deposit";
  const exchange = options.exchanges.find((e) => e.id === props.flow.choice.exchange);
  return (
    <KeyValue
      rows={[
        {
          key: t(deposit ? "tx.f.wallets" : "tx.f.recipients"),
          value: options.walletLabel ?? plural("tx.menu.wallets", options.wallets),
        },
        {
          key: t("tx.f.address"),
          value: deposit
            ? t("tx.to.deposit", { exchange: exchange?.name ?? "" })
            : t("tx.to.withdraw"),
        },
      ]}
    />
  );
}

/** The exchange and, beside it, the token (a deposit) or the paying account (a withdrawal, the token below). */
function Choices(props: FormProps) {
  const { t } = useT();
  const { id, options, flow } = props;
  const deposit = props.direction === "deposit";
  const select = (name: string, label: string, value: string, list: [string, string][]) => (
    <div className={cls(styles.select)}>
      <SelectMenu
        id={`${id}-${name}`}
        label={t(label)}
        value={value}
        options={list.map(([key, text]) => ({ value: key, label: text }))}
        onChange={(chosen) =>
          flow.choose(
            name === "exchange"
              ? { exchange: chosen, accountId: null, token: null }
              : name === "account"
                ? { accountId: chosen, token: null }
                : { token: chosen },
          )
        }
      />
    </div>
  );
  const exchanges = options.exchanges.map((e): [string, string] => [e.id, e.name]);
  const accounts = options.accounts.map((a): [string, string] => [a.id, a.label]);
  const tokens = options.tokens.map((token): [string, string] => [token.key, tokenLabel(token)]);
  const token = select("token", "tx.f.token", flow.token?.key ?? "", tokens);
  return (
    <>
      <div className={cls(styles.pair)}>
        {select("exchange", "tx.f.exchange", flow.choice.exchange, exchanges)}
        {deposit ? token : select("account", "tx.f.account", options.accountId ?? "", accounts)}
      </div>
      {deposit ? null : token}
    </>
  );
}

/** The lines under the amount: how it is understood, or why the text is not an amount. */
function Status(props: FormProps) {
  const { t, plural, lang } = useT();
  const { flow } = props;
  const { plan, token } = flow;
  let lines: StatusLine[] = [];
  if (plan.kind === "planned" && token) {
    lines = statusLines(lang, props.direction, token, plan.plan);
  } else if (plan.kind === "refused" && token) {
    const key = amountErrorKey(plan.error);
    const vars = { token: token.asset, count: String(token.decimals) };
    if (key) lines = [{ tone: "bad", key, vars }];
  }
  return (
    <ul id={`${props.id}-status`} className={cls(styles.lines)} aria-live="polite">
      {lines.map((line) => (
        <li key={line.key} className={cls(styles.line)} data-tone={line.tone}>
          <Icon name={line.tone === "ok" ? "check" : "alert"} size="sm" />
          <span>
            {line.count === undefined
              ? t(line.key, line.vars)
              : plural(line.key, line.count, line.vars)}
          </span>
        </li>
      ))}
    </ul>
  );
}

/**
 * The form of a transfer (EX-08, EX-09): who and where, the exchange, the account, the token, the amount as one
 * smart text and how the core understands it. A key that may not withdraw is said before anything is sent.
 */
export function TransferForm(props: FormProps) {
  const { t, lang } = useT();
  const { id, flow } = props;
  const hint = hintOf(lang, flow.token);
  return (
    <div className={cls(styles.form)}>
      <Summary {...props} />
      <Choices {...props} />
      <TextField
        id={`${id}-amount`}
        label={t("tx.f.amount")}
        mono
        value={flow.choice.amount}
        placeholder={t("tx.amount.placeholder")}
        hint={t(hint.key, hint.vars)}
        onChange={(event) => flow.choose({ amount: event.target.value })}
      />
      <Status {...props} />
      {flow.noRight ? (
        <Banner tone="bad" title={t("ex.wd.error.title")}>
          {t("ex.wd.error")}
        </Banner>
      ) : null}
    </div>
  );
}
