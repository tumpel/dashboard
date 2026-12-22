import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { CrewsShell } from "./crews-shell";
import { DesignFrame } from "./design-frame";
import { SessionPage, type SessionPageProps } from "./session-page-design";
import { DESIGN_SESSIONS } from "./session-page-fixtures";

const MOBILE = { viewport: { value: "390-844", isRotated: false } };

const SessionPageStory = ({ open, ...page }: Partial<SessionPageProps> & { open?: string }) => {
  const [pages] = useState(() => ({
    "/sessions/{-$sessionId}": () => <SessionPage sessions={DESIGN_SESSIONS} {...page} />,
  }));
  return <DesignFrame path={open === undefined ? "/sessions" : `/sessions/${open}`} pages={pages} shell={CrewsShell} />;
};

const meta: Meta<typeof SessionPageStory> = { title: "Design/Session page", component: SessionPageStory };
export default meta;

type Story = StoryObj<typeof SessionPageStory>;

export const Running: Story = { args: { open: "ses_running" } };
export const Running390Px: Story = { ...Running, globals: MOBILE };

export const Idle: Story = { args: { open: "ses_idle" } };
export const Idle390Px: Story = { ...Idle, globals: MOBILE };

export const TurnFailed: Story = { args: { open: "ses_failed" } };
export const TurnFailed390Px: Story = { ...TurnFailed, globals: MOBILE };

export const Queued: Story = { args: { open: "ses_queued" } };
export const Queued390Px: Story = { ...Queued, globals: MOBILE };

export const Archived: Story = { args: { open: "ses_archived" } };
export const Archived390Px: Story = { ...Archived, globals: MOBILE };

export const FromAnIssue: Story = { args: { open: "ses_issue" } };
export const FromAnIssue390Px: Story = { ...FromAnIssue, globals: MOBILE };

export const RawTranscript: Story = { args: { open: "ses_idle", opensRaw: true } };
export const RawTranscript390Px: Story = { ...RawTranscript, globals: MOBILE };

export const LongSession: Story = { args: { open: "ses_long" } };
export const LongSession390Px: Story = { ...LongSession, globals: MOBILE };

const scrollToTop: Story["play"] = async ({ canvas, canvasElement }) => {
  await canvas.findByText("Loading earlier turns...");
  const viewport = canvasElement.querySelector('[data-slot="message-scroller-viewport"]');
  if (viewport !== null) viewport.scrollTop = 0;
};

export const LoadingEarlierTurns: Story = { args: { open: "ses_long", loadsEarlier: false }, play: scrollToTop };
export const LoadingEarlierTurns390Px: Story = { ...LoadingEarlierTurns, globals: MOBILE };

export const DetailsPanel: Story = { args: { open: "ses_foreman", opensPanel: true } };
export const DetailsPanel390Px: Story = { ...DetailsPanel, globals: MOBILE };

const scrollToCost: Story["play"] = async ({ canvas }) => {
  (await canvas.findByRole("heading", { name: "Cost" })).scrollIntoView();
};

export const DetailsPanelCostAndSnapshots: Story = { ...DetailsPanel, play: scrollToCost };
export const DetailsPanelCostAndSnapshots390Px: Story = { ...DetailsPanelCostAndSnapshots, globals: MOBILE };

export const List: Story = {};
export const List390Px: Story = { globals: MOBILE };

export const NoSessionsYet: Story = { args: { sessions: [] } };
export const NoSessionsYet390Px: Story = { ...NoSessionsYet, globals: MOBILE };

export const NoMatch: Story = { args: { search: "invoice export" } };
export const NoMatch390Px: Story = { ...NoMatch, globals: MOBILE };
