import type { Meta, StoryObj } from "@storybook/react-vite";
import { fakeApi, StoryApp, tenantPath } from "./harness";

const meta: Meta<typeof StoryApp> = { title: "Dashboard/Home/TenantHome", component: StoryApp };
export default meta;

type Story = StoryObj<typeof StoryApp>;

const MOBILE = { viewport: { value: "390-844", isRotated: false } };

const path = tenantPath("/");

export const SetupComplete: Story = { args: { path } };

export const SetupComplete390Px: Story = { args: { path }, globals: MOBILE };

export const SetupOpen: Story = { args: { path, api: fakeApi({}, []) } };

export const SetupOpen390Px: Story = { args: { path, api: fakeApi({}, []) }, globals: MOBILE };
