import type { Meta, StoryObj } from "@storybook/react-vite";
import { fireEvent, within } from "storybook/test";
import { fakeApi, never, PERSONAS, StoryApp, tenantPath } from "./harness";

const meta: Meta<typeof StoryApp> = { title: "Dashboard/Personas/PersonaForm", component: StoryApp };
export default meta;

type Story = StoryObj<typeof StoryApp>;

const MOBILE = { viewport: { value: "390-844", isRotated: false } };

const editPath = tenantPath("/personas/prs_placeholder01?file=.claude%2FCLAUDE.md");

const typeIntoFile = async (canvasElement: HTMLElement, kib: number): Promise<void> => {
  const editor = await within(canvasElement).findByLabelText(".claude/CLAUDE.md", undefined, { timeout: 5000 });
  fireEvent.change(editor, { target: { value: `# Ticket worker\n${"x".repeat(kib * 1024)}` } });
};

export const Edit: Story = { args: { path: editPath } };

export const Edit390Px: Story = { args: Edit.args, globals: MOBILE };

export const Create: Story = { args: { path: tenantPath("/personas/new?harness=ClaudeCode") } };

export const Create390Px: Story = { args: Create.args, globals: MOBILE };

export const Uploading: Story = {
  args: { path: editPath, api: fakeApi({ uploadPersonaFile: never }) },
  play: async ({ canvasElement }) => {
    await typeIntoFile(canvasElement, 84);
    await within(canvasElement).findByText("85 KiB, Changed");
    fireEvent.click(within(canvasElement).getByRole("button", { name: "Save" }));
  },
};

export const TooLarge: Story = {
  args: { path: editPath },
  play: async ({ canvasElement }) => {
    await typeIntoFile(canvasElement, 295);
  },
};

export const TooLarge390Px: Story = { args: TooLarge.args, globals: MOBILE };

const LONG_PATH = ".claude/agents/a-particularly-long-reviewer-agent-name-that-keeps-going/reviewer.md";

export const LongFilePath390Px: Story = {
  args: {
    path: tenantPath(`/personas/prs_placeholder01?file=${encodeURIComponent(LONG_PATH)}`),
    api: fakeApi({
      getPersona: async () => {
        const found = PERSONAS.find((item) => item.personaId === "prs_placeholder01");
        if (found === undefined) throw new Error("Story persona prs_placeholder01 is missing from the fixtures.");
        const stored = found.files.find((entry) => entry.path === ".claude/CLAUDE.md");
        if (stored === undefined) throw new Error("Story persona prs_placeholder01 has no .claude/CLAUDE.md file.");
        return { ...found, files: [{ ...stored, path: LONG_PATH }] };
      },
    }),
  },
  globals: MOBILE,
};

export const CreateVibe: Story = { args: { path: tenantPath("/personas/new?harness=MistralAgent") } };

export const EditVibe: Story = { args: { path: tenantPath("/personas/prs_placeholder04?file=.vibe%2Fconfig.toml") } };

export const MaxIdle: Story = { args: { path: tenantPath("/personas/prs_placeholder02") } };

export const MaxIdleZero: Story = { args: { path: tenantPath("/personas/prs_placeholder03") } };

export const NoMaxIdle: Story = { args: { path: tenantPath("/personas/prs_placeholder01") } };
