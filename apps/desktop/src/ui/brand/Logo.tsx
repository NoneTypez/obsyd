import { cls } from "../cls";
import styles from "./Logo.module.css";
import binance from "./logos/exchanges-binance.svg";
import bybit from "./logos/exchanges-bybit.svg";
import gate from "./logos/exchanges-gate-io.svg";
import kucoin from "./logos/exchanges-kucoin.svg";
import okx from "./logos/exchanges-okx.svg";
import bitcoin from "./logos/networks-bitcoin.svg";
import cosmos from "./logos/networks-cosmos.svg";
import ethereum from "./logos/networks-ethereum.svg";
import solana from "./logos/networks-solana.svg";
import sui from "./logos/networks-sui.svg";
import ton from "./logos/networks-ton.svg";
import usdc from "./logos/tokens-usdc.svg";

// Logos of networks, exchanges and tokens (ADR 0018 and the logo note of the design folder in the vault): the
// reference files of @web3icons/core (MIT, logos/LICENSE), unchanged, drawn as pictures, so their brand colours
// and inner ids stay inside each file.
// MEXC, BingX and HTX have no cleared mark yet (Q04): a monogram tile of the same size stands in.

const FILES = {
  ethereum: ["networks-ethereum", ethereum],
  bitcoin: ["networks-bitcoin", bitcoin],
  solana: ["networks-solana", solana],
  cosmos: ["networks-cosmos", cosmos],
  ton: ["networks-ton", ton],
  sui: ["networks-sui", sui],
  binance: ["exchanges-binance", binance],
  bybit: ["exchanges-bybit", bybit],
  kucoin: ["exchanges-kucoin", kucoin],
  gate: ["exchanges-gate-io", gate],
  okx: ["exchanges-okx", okx],
} as const;

/** Initials of the exchanges without a mark: proper names, not interface text. */
const MONOGRAMS = { mexc: "MX", bingx: "BX", htx: "HT" } as const;

const TOKENS = { usdc: ["tokens-usdc", usdc] } as const;

const PICTURES = { ...FILES, ...TOKENS };

export type LogoName = keyof typeof FILES | keyof typeof MONOGRAMS | keyof typeof TOKENS;

export const LOGO_NAMES = [
  ...Object.keys(FILES),
  ...Object.keys(MONOGRAMS),
  ...Object.keys(TOKENS),
] as LogoName[];

/** The file name of each pictured logo, without the extension (for the test that they are unchanged copies). */
export const LOGO_FILES = Object.fromEntries(
  Object.entries(PICTURES).map(([name, [file]]) => [name, file]),
) as Record<keyof typeof PICTURES, string>;

/**
 * A logo tile of `size` (the --logo-size tokens). Decorative when the name stands next to it in text; with a
 * `label` (the network's or exchange's own name) it is an image of that name.
 */
export function Logo(props: {
  name: LogoName;
  size?: "md" | "lg";
  label?: string | undefined;
  className?: string | undefined;
}) {
  const className = cls(styles.logo, props.size === "lg" && styles.lg, props.className);
  if (props.name in MONOGRAMS) {
    const letters = MONOGRAMS[props.name as keyof typeof MONOGRAMS];
    const mono = cls(className, styles.mono);
    return props.label === undefined ? (
      <span className={mono} aria-hidden="true">
        {letters}
      </span>
    ) : (
      <span className={mono} role="img" aria-label={props.label}>
        {letters}
      </span>
    );
  }
  const [, src] = PICTURES[props.name as keyof typeof PICTURES];
  return <img className={className} src={src} alt={props.label ?? ""} />;
}

/** A tile of the first two letters of a name without a logo (an exchange asset, prototype `tokLogo`); decorative,
 * the name stands next to it. */
export function Monogram(props: { text: string }) {
  return (
    <span className={cls(styles.logo, styles.mono)} aria-hidden="true">
      {props.text.slice(0, 2)}
    </span>
  );
}
