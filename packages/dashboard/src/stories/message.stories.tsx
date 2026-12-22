import type { Meta, StoryObj } from "@storybook/react-vite";
import { Bubble, BubbleContent } from "../components/ui/bubble";
import { Message, MessageContent, MessageHeader } from "../components/ui/message";
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from "../components/ui/message-scroller";

const MOBILE = { viewport: { value: "390-844", isRotated: false } };

type Line = { id: string; from: "You" | "Agent" | "Tool" | "Foreman"; text: string };

const VARIANT = { You: "default", Agent: "muted", Tool: "outline", Foreman: "tinted" } as const;

const LINES: Line[] = [
  { id: "1", from: "You", text: "The checkout test fails about one run in ten. Find out why and fix it." },
  { id: "2", from: "Agent", text: "I'll run the test in a loop first, so I can see the failure." },
  { id: "3", from: "Tool", text: "npm test -- checkout --repeat 20" },
  { id: "4", from: "Agent", text: "Two of 20 runs fail. The test clicks Pay before the total has loaded." },
  { id: "5", from: "Foreman", text: "Keep the fix in the test. The page itself is right." },
  { id: "6", from: "Tool", text: "edit test/checkout.test.ts" },
  { id: "7", from: "Agent", text: "The test now waits for the total. All 20 runs pass." },
];

const LONG: Line[] = Array.from({ length: 6 }, (_, round) =>
  LINES.map((line) => ({ ...line, id: `${round}-${line.id}` })),
).flat();

const Transcript = ({ lines }: { lines: Line[] }) => (
  <div className="flex h-svh flex-col">
    <MessageScrollerProvider autoScroll>
      <MessageScroller className="min-h-0 flex-1">
        <MessageScrollerViewport aria-label="Transcript" className="px-4 pt-4 md:px-8">
          <MessageScrollerContent className="max-w-4xl pb-4">
            {lines.map((line) => (
              <MessageScrollerItem key={line.id} messageId={line.id}>
                <Message align={line.from === "You" ? "end" : "start"}>
                  <MessageContent>
                    <MessageHeader>{line.from}</MessageHeader>
                    <Bubble variant={VARIANT[line.from]}>
                      <BubbleContent className={line.from === "Tool" ? "font-mono text-xs" : undefined}>
                        {line.text}
                      </BubbleContent>
                    </Bubble>
                  </MessageContent>
                </Message>
              </MessageScrollerItem>
            ))}
          </MessageScrollerContent>
        </MessageScrollerViewport>
        <MessageScrollerButton />
      </MessageScroller>
    </MessageScrollerProvider>
  </div>
);

const meta: Meta<typeof Transcript> = { title: "Dashboard/Components/Message", component: Transcript };
export default meta;

type Story = StoryObj<typeof Transcript>;

export const Default: Story = { args: { lines: LINES } };
export const Default390Px: Story = { args: { lines: LINES }, globals: MOBILE };
export const Long: Story = { args: { lines: LONG } };
export const Long390Px: Story = { args: { lines: LONG }, globals: MOBILE };
