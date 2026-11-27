import { commands } from "../bindings";
import type { PluginsService } from "../plugins-service";

/** The plugins of the Rust core (PL04, PL05): the list, the page of one, the install wizard over the core's folder dialog, the switch, delete. */
export function pluginsCore(): PluginsService {
  return {
    list: () => commands.listPlugins(),
    page: (pluginId) => commands.pluginPage(pluginId),
    pickFolder: () => commands.pickPluginFolder(),
    check: (expectedHash) => commands.checkPluginFolder(expectedHash),
    install: () => commands.installPlugin(),
    forget: () => commands.forgetPluginFolder().then(() => undefined),
    setEnabled: (pluginId, enabled) => commands.setPluginEnabled(pluginId, enabled),
    remove: (pluginId) => commands.deletePlugin(pluginId),
  };
}
