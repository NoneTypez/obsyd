// Network requests of a plugin (PL01, ADR 0080). A plugin has no socket, no DNS and no `fetch` of its own;
// the host sends the request for it.
import type { AccountService } from "./accounts.ts";

export type HttpMethod = "GET" | "HEAD" | "POST" | "PUT" | "PATCH" | "DELETE";

export interface HttpRequest {
  /** `https://` and a host of the manifest's `hosts`; anything else is refused before it leaves. */
  readonly url: string;
  readonly method?: HttpMethod;
  readonly headers?: Readonly<Record<string, string>>;
  /** Text of at most 512 KiB. */
  readonly body?: string;
  /** At most 60 000; 30 000 when absent. */
  readonly timeoutMs?: number;
  /**
   * The host puts the token of the target's account of that service into the `Authorization` header,
   * only for the service's own hosts (a table of the core: `discord` → discord.com as it is, `github` →
   * api.github.com as `Bearer`); any other host is refused with `hostNotAllowed`. `login` chooses among
   * several accounts of the service. The plugin never sees the token: it may not write `Authorization`
   * itself then, and a reply that carries the token back fails with `invalid`.
   */
  readonly auth?: { readonly account: AccountService; readonly login?: string };
}

export interface HttpReply {
  readonly status: number;
  /** Header names in lower case. */
  readonly headers: Readonly<Record<string, string>>;
  /** The body as text, at most 512 KiB; a longer one fails the call. */
  readonly body: string;
}

export interface HttpApi {
  /**
   * Sends the request through the proxy of the target's profile; a target without a proxy sends it
   * directly. A proxy that does not work fails the call: the request never falls back to a direct one.
   */
  fetch(request: HttpRequest): Promise<HttpReply>;
}
