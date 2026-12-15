import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ReactNode } from "react";
import { Logo, LogoMark } from "../components/logo";

const MOBILE = { viewport: { value: "390-844", isRotated: false } };

const DARK_FABRIC_TOKENS = `:root{color-scheme:dark;--fabric-bg:#111318;--fabric-surface:#1a1d24;--fabric-ink:#e7eaf0;--fabric-dim:#9aa3b2;--fabric-faint:#868f9e;--fabric-line:#2a2f3a;--fabric-line2:#394050}`;

const Page = ({ children }: { children: ReactNode }) => (
  <div className="min-h-dvh bg-background text-foreground">
    <header className="flex h-14 items-center border-b bg-card px-4">
      <Logo />
    </header>
    <main className="grid gap-4 p-4">{children}</main>
  </div>
);

const meta: Meta<typeof Page> = { title: "Dashboard/Brand/Logo", component: Page };
export default meta;

type Story = StoryObj<typeof Page>;

export const Light390Px: Story = {
  globals: MOBILE,
  render: () => (
    <Page>
      <div className="flex items-center justify-center rounded-lg border border-dashed bg-card px-6 py-10">
        <LogoMark size={48} />
      </div>
    </Page>
  ),
};

export const Dark390Px: Story = {
  globals: MOBILE,
  render: () => (
    <>
      <style>{DARK_FABRIC_TOKENS}</style>
      <Page>
        <div className="flex items-center justify-center rounded-lg border border-dashed bg-card px-6 py-10">
          <LogoMark size={48} />
        </div>
      </Page>
    </>
  ),
};
