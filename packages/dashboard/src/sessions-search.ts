import { SessionStateSchema } from "@tumpel/schemas";
import { z } from "zod";

export const SessionsSearchSchema = z.object({
  state: z.array(SessionStateSchema).catch([]),
  hostId: z.array(z.string()).catch([]),
  trigger: z.array(z.string()).catch([]),
  personaId: z.array(z.string()).catch([]),
  tag: z.array(z.string()).catch([]).default([]),
  q: z.array(z.string()).catch([]),
});
