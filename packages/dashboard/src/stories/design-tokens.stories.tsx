import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ReactNode } from "react";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card";
import { Input, NativeSelect, Textarea } from "../components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../components/ui/table";

const MOBILE = { viewport: { value: "390-844", isRotated: false } };

const Tokens = ({ children }: { children: ReactNode }) => (
  <div className="min-h-screen bg-background p-4 text-foreground">{children}</div>
);

const meta: Meta<typeof Tokens> = { title: "Dashboard/Tokens/Tokens", component: Tokens };
export default meta;

type Story = StoryObj<typeof Tokens>;

export const Buttons390Px: Story = {
  globals: MOBILE,
  render: () => (
    <Tokens>
      <div className="flex flex-col items-start gap-3">
        <div className="flex flex-wrap gap-2">
          <Button>Default</Button>
          <Button variant="destructive">Destructive</Button>
          <Button variant="outline">Outline</Button>
          <Button variant="ghost">Ghost</Button>
          <Button variant="link">Link</Button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm">Small</Button>
          <Button disabled>Disabled</Button>
        </div>
      </div>
    </Tokens>
  ),
};

export const Badges390Px: Story = {
  globals: MOBILE,
  render: () => (
    <Tokens>
      <div className="flex flex-wrap gap-2">
        <Badge variant="outline">Outline</Badge>
        <Badge variant="primary">Primary</Badge>
        <Badge variant="success">Success</Badge>
        <Badge variant="warning">Warning</Badge>
        <Badge variant="destructive">Destructive</Badge>
        <Badge variant="grey">Grey</Badge>
      </div>
    </Tokens>
  ),
};

const SWATCHES = [
  ["background", "bg-background border"],
  ["card", "bg-card border"],
  ["muted", "bg-muted border"],
  ["ink", "bg-foreground"],
  ["dim", "bg-muted-foreground"],
  ["faint", "bg-faint"],
  ["line", "bg-border"],
  ["accent", "bg-link"],
  ["primary", "bg-primary"],
  ["good", "bg-success"],
  ["warn", "bg-warning"],
  ["bad", "bg-destructive"],
] as const;

export const Colour390Px: Story = {
  globals: MOBILE,
  render: () => (
    <Tokens>
      <div className="grid grid-cols-3 gap-3">
        {SWATCHES.map(([name, className]) => (
          <div key={name} className="grid gap-1">
            <span className={`h-12 rounded-md ${className}`} />
            <code className="text-dense text-muted-foreground">{name}</code>
          </div>
        ))}
      </div>
    </Tokens>
  ),
};

export const Type390Px: Story = {
  globals: MOBILE,
  render: () => (
    <Tokens>
      <div className="grid gap-3">
        <p className="text-2xl font-title">Title, weight 300</p>
        <p className="text-body">
          Body text at 15px on a 1.7 line height with a touch of tracking. It wraps naturally on a narrow phone screen.
        </p>
        <p className="text-dense text-muted-foreground">Dense 13px text for tables and meta rows.</p>
        <p className="text-xs font-label tracking-label text-faint uppercase">Label, small caps tracking</p>
        <code className="font-mono text-sm">Mono, JetBrains Mono</code>
      </div>
    </Tokens>
  ),
};

export const RadiusAndShadow390Px: Story = {
  globals: MOBILE,
  render: () => (
    <Tokens>
      <div className="flex flex-wrap gap-3">
        {["rounded-md", "rounded-lg", "rounded-xl", "rounded-2xl"].map((radius) => (
          <div key={radius} className={`grid size-20 place-content-center bg-card text-xs shadow-soft ${radius}`}>
            {radius}
          </div>
        ))}
      </div>
    </Tokens>
  ),
};

export const Fields390Px: Story = {
  globals: MOBILE,
  render: () => (
    <Tokens>
      <div className="grid gap-3">
        <Input placeholder="A text input" />
        <Textarea placeholder="A taller text area" />
        <NativeSelect aria-label="A select">
          <option>First choice</option>
          <option>Second choice</option>
        </NativeSelect>
      </div>
    </Tokens>
  ),
};

export const Card390Px: Story = {
  globals: MOBILE,
  render: () => (
    <Tokens>
      <Card>
        <CardHeader>
          <CardTitle>Card title</CardTitle>
          <Badge variant="success">Running</Badge>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">Card content sits on the surface colour with a soft border.</p>
        </CardContent>
      </Card>
    </Tokens>
  ),
};

export const Table390Px: Story = {
  globals: MOBILE,
  render: () => (
    <Tokens>
      <Table mobile>
        <TableHeader>
          <TableRow>
            <TableHead>Name</TableHead>
            <TableHead>State</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow>
            <TableCell label="Name" mobile="primary">
              host-a
            </TableCell>
            <TableCell label="State" mobile="summary">
              <Badge variant="success">Online</Badge>
            </TableCell>
          </TableRow>
          <TableRow>
            <TableCell label="Name" mobile="primary">
              host-b
            </TableCell>
            <TableCell label="State" mobile="summary">
              <Badge variant="warning">Busy</Badge>
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </Tokens>
  ),
};
