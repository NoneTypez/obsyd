import type { ReactNode } from "react";
import { type CoreServices, useService } from "../core/services";
import { type EmptyProps, EmptyState } from "./EmptyState";

/**
 * Data from the core comes only through `useService`. When the core does not offer the service, the empty
 * state shows by itself instead of the content (architecture rule; task C02).
 */
export function ServiceGate<K extends keyof CoreServices>(props: {
  service: K;
  empty: EmptyProps;
  children: (service: CoreServices[K]) => ReactNode;
}) {
  const service = useService(props.service);
  return service === undefined ? <EmptyState {...props.empty} /> : props.children(service);
}
