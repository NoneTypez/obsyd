import { commands, events } from "../bindings";
import type { SpotService } from "../spot-service";

/** The spot tab of the core (E07): every order is signed in the core inside its run. */
export function spotCore(): SpotService {
  return {
    assets: (exchange) => commands.spotAssets(exchange),
    quote: (request) => commands.quoteOrder(request),
    place: (request) => commands.placeOrder(request),
    preview: (request) => commands.previewSale(request),
    sell: (request, typed) => commands.runSale(request, typed),
    retry: (typed) => commands.retrySale(typed),
    stop: () => commands.stopSale().then(() => undefined),
    onProgress: (listener) => {
      const listening = events.saleProgress.listen((event) =>
        listener(event.payload.asset, event.payload.status),
      );
      return () => {
        void listening.then((stop) => stop());
      };
    },
  };
}
