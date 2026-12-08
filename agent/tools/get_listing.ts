import { defineTool } from "eve/tools";
import { z } from "zod";
import { getListing } from "../lib/util";

export default defineTool({
  description: "Get every stored detail of one listing by its id, including the full description.",
  inputSchema: z.object({ id: z.string() }),
  async execute({ id }) {
    return (await getListing(id)) ?? { error: `No listing with id ${id}` };
  },
});
