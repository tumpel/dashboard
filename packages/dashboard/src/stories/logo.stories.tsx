import type { Meta, StoryObj } from "@storybook/react-vite";
import { type ReactNode, useEffect } from "react";
import { Logo, LogoMark } from "../components/logo";

const MOBILE = { viewport: { value: "390-844", isRotated: false } };

const Page = ({ children }: { children: ReactNode }) => (
  <div className="min-h-dvh bg-background text-foreground">
    <header className="flex h-14 items-center border-b bg-card px-4">
      <Logo />
    </header>
    <main className="grid gap-4 p-4">{children}</main>
  </div>
);

const Theme = ({ mode, children }: { mode: "light" | "dark"; children: ReactNode }) => {
  useEffect(() => {
    const root = document.documentElement;
    const previous = root.getAttribute("data-theme");
    root.setAttribute("data-theme", mode);
    return () => {
      if (previous === null) root.removeAttribute("data-theme");
      else root.setAttribute("data-theme", previous);
    };
  }, [mode]);
  return <>{children}</>;
};

const meta: Meta<typeof Page> = { title: "Dashboard/Brand/Logo", component: Page };
export default meta;

type Story = StoryObj<typeof Page>;

const Preview = () => (
  <Page>
    <div className="flex items-center justify-center rounded-lg border border-dashed bg-card px-6 py-10">
      <LogoMark size={48} />
    </div>
  </Page>
);

export const Light390Px: Story = {
  globals: MOBILE,
  render: () => (
    <Theme mode="light">
      <Preview />
    </Theme>
  ),
};

export const Dark390Px: Story = {
  globals: MOBILE,
  render: () => (
    <Theme mode="dark">
      <Preview />
    </Theme>
  ),
};
