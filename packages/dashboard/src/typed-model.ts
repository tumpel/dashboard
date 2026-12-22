export const MODEL_HINT =
  "Leave empty to run the model in the persona's settings file, or the harness's default when the file names none.";

export const typedModel = (text: string): string | undefined => {
  const model = text.trim();
  return model === "" ? undefined : model;
};
