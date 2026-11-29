import { Logo, Monogram } from "../../ui/brand/Logo";
import type { ExchangeInfo } from "./exchanges-view";

/** The mark of an exchange: its logo, or a monogram of its name for an own exchange (E09b). */
export function ExchangeMark(props: { info: ExchangeInfo }) {
  const { info } = props;
  return info.logo ? <Logo name={info.logo} /> : <Monogram text={info.name} />;
}
