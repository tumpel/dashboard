import { SessionStateSchema } from "@tumpel/schemas";
import { z } from "zod";

export const SessionsSearchSchema = z.object({
  state: z.array(SessionStateSchema).catch([]).default([]),
  hostId: z.array(z.string()).catch([]).default([]),
  trigger: z.array(z.string()).catch([]).default([]),
  personaId: z.array(z.string()).catch([]).default([]),
  tag: z.array(z.string()).catch([]).default([]),
  q: z.array(z.string()).catch([]).default([]),
});

export const SessionViewSearchSchema = z.object({
  compact: z
    .array(z.enum(["0", "1"]))
    .catch([])
    .default([]),
  panel: z
    .array(z.enum(["details"]))
    .catch([])
    .default([]),
  crew: z.array(z.string()).catch([]).default([]),
  crewWork: z.array(z.string()).catch([]).default([]),
});
