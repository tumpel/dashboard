import { useState } from "react";

export const useFieldAutosave = <K extends string>(
  errorOf: (key: K, text: string) => string | null,
  save: (key: K, text: string) => Promise<unknown>,
) => {
  const [edits, setEdits] = useState<ReadonlyMap<K, string>>(new Map());
  const [failed, setFailed] = useState<K | null>(null);

  const reset = () => {
    setEdits(new Map());
    setFailed(null);
  };

  const edit = (key: K, text: string) => setEdits((current) => new Map(current).set(key, text));

  const commit = (key: K) => {
    const text = edits.get(key);
    if (text === undefined || errorOf(key, text) !== null) return;
    setFailed(null);
    save(key, text).then(
      () =>
        setEdits((current) => {
          if (current.get(key) !== text) return current;
          const rest = new Map(current);
          rest.delete(key);
          return rest;
        }),
      () => setFailed(key),
    );
  };

  return { edits, failed, reset, edit, commit };
};
