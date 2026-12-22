import type { Meta, StoryObj } from "@storybook/react-vite";
import { CircleAlertIcon } from "lucide-react";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "../components/ui/alert";
import { Button } from "../components/ui/button";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "../components/ui/field";
import { Input } from "../components/ui/input";
import { Progress, ProgressLabel, ProgressValue } from "../components/ui/progress";

const Samples = () => (
  <div className="grid max-w-2xl gap-8 p-4 md:p-8">
    <div className="grid gap-3">
      <Alert>
        <AlertTitle>The session waits for a host.</AlertTitle>
        <AlertDescription>It starts when a host has room.</AlertDescription>
      </Alert>
      <Alert variant="destructive">
        <CircleAlertIcon aria-hidden />
        <AlertTitle>The last turn failed.</AlertTitle>
        <AlertDescription>The box ran out of memory. Send the prompt again with a smaller task.</AlertDescription>
        <AlertAction>
          <Button size="sm" variant="secondary">
            Retry
          </Button>
        </AlertAction>
      </Alert>
    </div>
    <FieldGroup>
      <Field>
        <FieldLabel htmlFor="crew-name">Name</FieldLabel>
        <Input id="crew-name" defaultValue="Release crew" />
        <FieldDescription>People see this name in the list of crews.</FieldDescription>
      </Field>
      <Field data-invalid>
        <FieldLabel htmlFor="crew-goal">Goal</FieldLabel>
        <Input id="crew-goal" aria-invalid />
        <FieldError>Write a goal, so the foreman knows when to stop.</FieldError>
      </Field>
    </FieldGroup>
    <Progress value={60}>
      <ProgressLabel>Sessions finished</ProgressLabel>
      <ProgressValue />
    </Progress>
  </div>
);

const meta: Meta<typeof Samples> = { title: "Dashboard/Components/AlertFieldProgress", component: Samples };
export default meta;

type Story = StoryObj<typeof Samples>;

export const Default: Story = {};
export const Default390Px: Story = { globals: { viewport: { value: "390-844", isRotated: false } } };
