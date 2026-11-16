import { useEffect } from "react";
import { useService } from "../core/services";

// Product name, not an interface string: it matches the catalog key `shell.brand`.
// The catalog itself arrives with tasks T00c and T02.
const PRODUCT_NAME = "OBSYD";

export function App() {
  const dev = useService("dev");

  useEffect(() => {
    if (!dev) return;
    document.documentElement.lang = dev.lang;
    window.__ready = true;
  }, [dev]);

  return <h1>{PRODUCT_NAME}</h1>;
}
