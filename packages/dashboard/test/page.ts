export const page = <T>(items: readonly T[]): { items: readonly T[]; nextCursor: null } => ({
  items,
  nextCursor: null,
});

export const withoutPrompt = (row: object): Record<string, unknown> =>
  Object.fromEntries(Object.entries(row).filter(([key]) => key !== "prompt"));
