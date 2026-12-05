import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./app/App";
import { createAppRouter, initialRoute } from "./app/router";
import { startLanguage } from "./app/start-language";
import { I18nProvider } from "./core/i18n/I18nProvider";
import { type CoreServices, ServicesProvider } from "./core/services";
import "./ui/fonts.css";
import "./ui/tokens.css";
import "./ui/base.css";

// Inside the Tauri window the Rust core answers (also in `pnpm tauri dev`); in a browser the stub core replaces
// it. In a normal production build the stub branch is removed together with the stub code.
async function createServices(): Promise<Partial<CoreServices>> {
  const { coreKind, createTauriCore } = await import("./core/bridge/tauri-core");
  const kind = coreKind({
    inWindow: "__TAURI_INTERNALS__" in window,
    dev: import.meta.env.DEV,
    stubMode: import.meta.env.MODE === "stub",
  });
  if (kind === "tauri") return createTauriCore();
  if ((import.meta.env.DEV || import.meta.env.MODE === "stub") && kind === "stub") {
    const { createStubCore } = await import("./core/stub/stub-core");
    return createStubCore(window.location.search, window.sessionStorage);
  }
  return {};
}

// In a development build inside Tauri, `window.__obsyd.coreInfo()` calls the Rust core by hand.
if (import.meta.env.DEV) {
  const { installDevHandle } = await import("./core/bridge/bridge");
  installDevHandle(window);
}

const container = document.getElementById("root");
if (!container) {
  throw new Error("The #root element is missing from index.html");
}

const services = await createServices();
const language = await startLanguage(services);
// The stub core opens the section that the URL asks for (the screenshot tool uses it).
if (services.dev && !window.location.hash) window.location.hash = initialRoute(services.dev);

createRoot(container).render(
  <StrictMode>
    <ServicesProvider services={services}>
      <I18nProvider initial={language}>
        <App router={createAppRouter("hash", undefined, services.dev)} />
      </I18nProvider>
    </ServicesProvider>
  </StrictMode>,
);
