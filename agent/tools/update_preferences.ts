import { defineTool } from "eve/tools";
import { Preferences } from "../lib/types";
import { getPreferences, savePreferences } from "../lib/util";

export default defineTool({
  description:
    "Update the user's housing search preferences. Pass only the fields that change. " +
    "Changes apply to listings that arrive from now on.",
  inputSchema: Preferences.partial(),
  async execute(changes) {
    const next = Preferences.parse({ ...(await getPreferences()), ...changes });
    await savePreferences(next);
    return { saved: true, preferences: next };
  },
});
