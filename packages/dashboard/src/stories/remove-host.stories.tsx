import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { fireEvent, within } from "storybook/test";
import type { Host } from "../api/port";
import { fakeApi, HOSTS, StoryApp, tenantPath } from "./harness";

const RemoveHostApp = ({ hosts }: { hosts: Host[] }) => {
  const [api] = useState(() => fakeApi({}, [...hosts]));
  return <StoryApp path={tenantPath("/hosts")} api={api} />;
};

const meta: Meta<typeof RemoveHostApp> = { title: "Dashboard/Hosts/RemoveHost", component: RemoveHostApp };
export default meta;

type Story = StoryObj<typeof RemoveHostApp>;

const MOBILE = { viewport: { value: "390-844", isRotated: false } };

const confirmFor =
  (name: string): Story["play"] =>
  async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    fireEvent.click(await canvas.findByRole("button", { name: `Remove ${name}` }, { timeout: 5000 }));
  };

const renamedFirst = (name: string): Host[] => HOSTS.map((host, index) => (index === 0 ? { ...host, name } : host));

export const OnlineHost: Story = { args: { hosts: HOSTS }, play: confirmFor("host-a") };

export const RevokedHost: Story = { args: { hosts: HOSTS }, play: confirmFor("host-old") };

const LONG_NAME = "build-runner-".padEnd(100, "x");

export const LongName: Story = { args: { hosts: renamedFirst(LONG_NAME) }, play: confirmFor(LONG_NAME) };

const MULTILINE_NAME = "build runner\nrack 12\nrow 4";

export const MultilineName: Story = { args: { hosts: renamedFirst(MULTILINE_NAME) }, play: confirmFor(MULTILINE_NAME) };

export const OnlineHost390Px: Story = { ...OnlineHost, globals: MOBILE };
