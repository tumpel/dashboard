import type { Meta, StoryObj } from "@storybook/react-vite";
import { ConfigurationList, type ConfigurationRow } from "../screens/prebuild/configuration-list";
import { TENANT_ID } from "./harness";
import { CONFIGURATION_ROWS, MOBILE_390, Page } from "./prebuild-fixtures";

const ListPage = ({ rows, isOwner }: { rows: ConfigurationRow[] | null; isOwner: boolean }) => (
  <Page>
    <ConfigurationList tenantId={TENANT_ID} rows={rows} isOwner={isOwner} />
  </Page>
);

const meta: Meta<typeof ListPage> = { title: "Dashboard/Prebuilds/List", component: ListPage };
export default meta;

type Story = StoryObj<typeof ListPage>;

export const EveryStatus: Story = { args: { rows: CONFIGURATION_ROWS, isOwner: true } };
export const Member: Story = { args: { rows: CONFIGURATION_ROWS, isOwner: false } };
export const Empty: Story = { args: { rows: [], isOwner: true } };
export const Loading: Story = { args: { rows: null, isOwner: true } };

export const EveryStatus390Px: Story = { ...EveryStatus, globals: MOBILE_390 };
export const Member390Px: Story = { ...Member, globals: MOBILE_390 };
export const Empty390Px: Story = { ...Empty, globals: MOBILE_390 };
