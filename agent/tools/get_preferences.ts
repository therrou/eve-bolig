import { defineTool } from "eve/tools";
import { z } from "zod";
import { getPreferences } from "../lib/util";

export default defineTool({
  description: "Read the user's saved housing search preferences and alert threshold.",
  inputSchema: z.object({}),
  async execute() {
    return getPreferences();
  },
});
