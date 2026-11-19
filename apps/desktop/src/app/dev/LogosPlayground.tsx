import { LOGO_NAMES, Logo, type LogoName } from "../../ui/brand/Logo";
import { KitCard, KitRow } from "./KitCard";

// The networks', exchanges' and token's own names: proper names, the same in every language.
const NAMES: Record<LogoName, string> = {
  ethereum: "Ethereum",
  bitcoin: "Bitcoin",
  solana: "Solana",
  cosmos: "Cosmos",
  ton: "TON",
  sui: "Sui",
  binance: "Binance",
  bybit: "Bybit",
  kucoin: "KuCoin",
  gate: "Gate",
  okx: "OKX",
  mexc: "MEXC",
  bingx: "BingX",
  htx: "HTX",
  usdc: "USDC",
};

/** Every logo tile at the table size and at the header size (C07). */
export function LogosPlayground() {
  return (
    <KitCard title="Logos">
      {(["md", "lg"] as const).map((size) => (
        <KitRow key={size}>
          {LOGO_NAMES.map((name) => (
            <Logo key={name} name={name} size={size} label={NAMES[name]} />
          ))}
        </KitRow>
      ))}
    </KitCard>
  );
}
