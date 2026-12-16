import type { Meta, StoryObj } from "@storybook/react-vite";
import { FaviconMark } from "../components/logo";

const MOBILE = { viewport: { value: "390-844", isRotated: false } };

const TabStrip = ({ label, strip }: { label: string; strip: string }) => (
  <div className={`flex items-center gap-4 rounded-lg border px-4 py-3 ${strip}`}>
    <FaviconMark size={32} />
    <span className="text-sm">{label}</span>
  </div>
);

const Page = () => (
  <div className="grid gap-3 bg-background p-4 text-foreground">
    <TabStrip label="Light tab strip" strip="border-black/10 bg-white text-neutral-900" />
    <TabStrip label="Dark tab strip" strip="border-white/10 bg-neutral-900 text-neutral-100" />
  </div>
);

const meta: Meta<typeof Page> = { title: "Dashboard/Brand/Favicon", component: Page };
export default meta;

type Story = StoryObj<typeof Page>;

export const OnTabStrips390Px: Story = { globals: MOBILE };
