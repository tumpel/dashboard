import { useParams, useSearch } from "@tanstack/react-router";

export const ANSWER_HASH = "answer";

export const useCrewTrail = (subscriptionId?: string): { crew: string[]; crewWork: string[] } => {
  const { crewId } = useParams({ strict: false });
  const { crew = [], crewWork = [] } = useSearch({ strict: false });
  if (crewId === undefined) return { crew, crewWork };
  return { crew: [crewId], crewWork: subscriptionId === undefined ? [] : [subscriptionId] };
};
