import type { Meta, StoryObj } from "@storybook/react-vite";
import { BotIcon } from "lucide-react";
import { useState } from "react";
import { ItemHeader } from "../components/item-header";
import { ListRow } from "../components/list-row";
import { type LabelledState, StateLabel } from "../components/state-label";
import { ThreeColumn } from "../components/three-column";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "../components/ui/empty";

const MOBILE = { viewport: { value: "390-844", isRotated: false } };

const ROWS: { id: string; name: string; state: LabelledState; age: string }[] = [
  { id: "ses_1", name: "Fix the flaky checkout test", state: "Running", age: "now" },
  { id: "ses_2", name: "Upgrade the date library", state: "Queued", age: "2 min" },
  {
    id: "ses_3",
    name: "Rename the billing settings page and every link that points to it",
    state: "Failed",
    age: "1 h",
  },
  { id: "ses_4", name: "Write the release notes", state: "Idle", age: "3 h" },
];

const SessionColumns = ({ initial }: { initial: string | null }) => {
  const [selectedId, setSelectedId] = useState(initial);
  const selected = ROWS.find((row) => row.id === selectedId);
  return (
    <div className="h-svh">
      <ThreeColumn
        listTitle="Sessions"
        name="story-sessions"
        list={
          <ul className="grid gap-1">
            {ROWS.map((row) => (
              <ListRow key={row.id} selected={row.id === selectedId} onClick={() => setSelectedId(row.id)}>
                <span className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 truncate font-label">{row.name}</span>
                  <span className="shrink-0 text-xs text-faint">{row.age}</span>
                </span>
                <span className="flex items-center gap-2">
                  <StateLabel state={row.state} />
                  <span className="truncate text-xs text-muted-foreground">owner/repo-name</span>
                </span>
              </ListRow>
            ))}
          </ul>
        }
        item={
          selected === undefined ? null : (
            <div className="px-4 pt-3 desktop:px-8 desktop:pt-6">
              <ItemHeader
                title={selected.name}
                back="Sessions"
                backLink={<button type="button" onClick={() => setSelectedId(null)} />}
                actions={null}
              >
                <StateLabel state={selected.state} />
              </ItemHeader>
            </div>
          )
        }
        empty={
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <BotIcon />
              </EmptyMedia>
              <EmptyTitle>Pick a session</EmptyTitle>
              <EmptyDescription>Its transcript shows here.</EmptyDescription>
            </EmptyHeader>
          </Empty>
        }
      />
    </div>
  );
};

const meta: Meta<typeof SessionColumns> = { title: "Dashboard/Components/ThreeColumn", component: SessionColumns };
export default meta;

type Story = StoryObj<typeof SessionColumns>;

export const Selected: Story = { args: { initial: "ses_1" } };
export const Selected390Px: Story = { args: { initial: "ses_1" }, globals: MOBILE };
export const NothingSelected: Story = { args: { initial: null } };
export const NothingSelected390Px: Story = { args: { initial: null }, globals: MOBILE };
