import { PencilIcon } from "lucide-react";
import { useId, useState } from "react";
import { Facts } from "./facts";
import { ReadSection } from "./read-section";
import { Button } from "./ui/button";
import { Field, FieldLabel } from "./ui/field";
import { Input } from "./ui/input";

export const PanelSection = ({
  title,
  description,
  fields,
  onSave,
}: {
  title: string;
  description: string;
  fields: Record<string, string>;
  onSave: (name: string, value: string) => void;
}) => {
  const [editing, setEditing] = useState(false);
  const id = useId();
  return (
    <ReadSection
      title={title}
      description={description}
      action={
        <Button variant="secondary" size="sm" onClick={() => setEditing(!editing)}>
          {editing ? (
            "Done"
          ) : (
            <>
              <PencilIcon aria-hidden /> Edit
            </>
          )}
        </Button>
      }
    >
      {editing ? (
        <>
          <p className="text-xs text-faint">Changes save when you leave a field.</p>
          {Object.entries(fields).map(([name, value]) => (
            <Field key={name}>
              <FieldLabel htmlFor={`${id}-${name}`}>{name}</FieldLabel>
              <Input
                id={`${id}-${name}`}
                defaultValue={value}
                onBlur={(event) => event.target.value !== value && onSave(name, event.target.value)}
              />
            </Field>
          ))}
        </>
      ) : (
        <Facts facts={fields} />
      )}
    </ReadSection>
  );
};
