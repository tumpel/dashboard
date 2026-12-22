import { Field } from "./field";
import { Input } from "./ui/input";

export const typedModel = (text: string): string | undefined => {
  const model = text.trim();
  return model === "" ? undefined : model;
};

export const ModelField = ({
  id,
  value,
  required,
  error,
  disabled,
  onChange,
}: {
  id: string;
  value: string;
  required: boolean;
  error: string | null;
  disabled: boolean;
  onChange: (value: string) => void;
}) => (
  <Field
    id={id}
    label={required ? "Model" : "Model (optional)"}
    error={error}
    hint={
      required
        ? "This trigger names its own model. To follow the persona instead, create a new trigger without a model."
        : "Leave empty to run the model in the persona's settings file, or the harness's default when the file names none."
    }
  >
    <Input id={id} value={value} disabled={disabled} onChange={(event) => onChange(event.target.value)} />
  </Field>
);
