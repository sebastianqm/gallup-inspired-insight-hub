import { z } from "zod";
import { fallback } from "@tanstack/zod-adapter";

/** Follow-up page search params: `view` opens Current or Past plans directly. */
export const followupSearchSchema = z.object({
  view: fallback(z.string(), "current").default("current"),
});
