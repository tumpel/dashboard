import type { Meta, StoryObj } from "@storybook/react-vite";
import { useListSearch } from "../list-search";
import { CONFIGURATION_SORTS, ConfigurationList, type ConfigurationRow } from "../screens/prebuild/configuration-list";
import { TENANT_ID } from "./harness";
import { CONFIGURATION_ROWS, MOBILE_390, Page } from "./prebuild-fixtures";

const Listed = ({ rows, isOwner }: { rows: ConfigurationRow[] | null; isOwner: boolean }) => (
  <ConfigurationList
    tenantId={TENANT_ID}
    list={useListSearch(CONFIGURATION_SORTS, "UpdatedDescending")}
    page={rows === null ? undefined : { items: rows, nextCursor: null, before: 0 }}
    isEmpty={rows?.length === 0}
    refreshing={false}
    isOwner={isOwner}
  />
);

const ListPage = (props: { rows: ConfigurationRow[] | null; isOwner: boolean }) => (
  <Page>
    <Listed {...props} />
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
