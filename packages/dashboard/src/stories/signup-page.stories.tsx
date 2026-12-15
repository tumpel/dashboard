import type { Meta, StoryObj } from "@storybook/react-vite";
import { signUpPage } from "@tumpel/pages";
import { LINKS, ServerPage, WHO } from "./server-pages";

const meta: Meta<typeof ServerPage> = { title: "ControlPlane/SignUpPage", component: ServerPage };
export default meta;

type Story = StoryObj<typeof ServerPage>;

const MOBILE = { viewport: { value: "390-844", isRotated: false } };

export const Idle: Story = { args: { page: signUpPage(LINKS, WHO), path: "/device" } };

export const Idle390Px: Story = { ...Idle, globals: MOBILE };
