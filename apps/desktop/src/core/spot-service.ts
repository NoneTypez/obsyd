import type {
  OrderQuote,
  OrderRequest_Deserialize,
  OrderSide,
  OrderType,
  PlacedOrder,
  SaleMode,
  SalePreview,
  SaleReport,
  SaleRequest_Deserialize,
  SaleStatus,
  SpotError,
  SpotRow_Serialize,
} from "./bindings";

/** One asset of the spot tab, every account of the exchange together (E04 data). */
export type SpotRow = SpotRow_Serialize;
/** An order as the form gives it: the account, the base asset against USDT, amounts as typed. */
export type OrderRequest = OrderRequest_Deserialize;
/** The assets to sell, each all or a part. */
export type SaleRequest = SaleRequest_Deserialize;
export type {
  OrderQuote,
  OrderSide,
  OrderType,
  PlacedOrder,
  SaleMode,
  SalePreview,
  SaleReport,
  SaleStatus,
  SpotError,
};

/**
 * The spot tab of an exchange (EX-10, EX-11; E07, ADR 0064). The core signs an order only inside a run that permits
 * exactly it; a sale is one order per asset and account, confirmed by typing their number.
 */
export interface SpotService {
  assets: (exchange: string) => Promise<SpotRow[]>;
  quote: (request: OrderRequest) => Promise<OrderQuote>;
  place: (request: OrderRequest) => Promise<PlacedOrder>;
  preview: (request: SaleRequest) => Promise<SalePreview>;
  /** `typed` must be the number of orders of the preview. */
  sell: (request: SaleRequest, typed: number) => Promise<SaleReport>;
  /** The failed orders of the last sale under a new permit; `typed` is their number. */
  retry: (typed: number) => Promise<SaleReport>;
  stop: () => Promise<void>;
  onProgress: (listener: (asset: string, status: SaleStatus) => void) => () => void;
}
