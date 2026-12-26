import type { Meta, StoryObj } from "@storybook/react-vite";
import { ListTablesDesign } from "./design";

const meta: Meta<typeof ListTablesDesign> = { title: "Dashboard/ListTables/Design", component: ListTablesDesign };
export default meta;

type Story = StoryObj<typeof ListTablesDesign>;

export const Personas: Story = { args: { path: "/personas" } };
export const PersonasByName: Story = { args: { path: "/personas?order=NameAscending" } };
export const PersonasSecondPage: Story = { args: { path: "/personas?order=NameAscending&after=25" } };
export const PersonasSearched: Story = { args: { path: "/personas?q=review&order=HarnessAscending" } };
export const PersonasNoMatch: Story = { args: { path: "/personas?q=gardener" } };
export const Triggers: Story = { args: { path: "/triggers" } };
export const Hosts: Story = { args: { path: "/hosts?state=Online&order=NameAscending" } };
export const SecretSets: Story = { args: { path: "/secrets" } };
export const OneSecretSet: Story = { args: { path: "/secrets/one?order=ExpiresAscending" } };
export const Connectors: Story = { args: { path: "/connectors" } };
export const Prebuilds: Story = { args: { path: "/prebuilds?order=RepositoryAscending" } };
export const Members: Story = { args: { path: "/members" } };
export const Invites: Story = { args: { path: "/members/invites" } };
export const Devices: Story = { args: { path: "/account?order=LastUsedDescending" } };
export const Harnesses: Story = { args: { path: "/harnesses" } };
export const Arbiters: Story = { args: { path: "/harnesses/arbiters" } };
