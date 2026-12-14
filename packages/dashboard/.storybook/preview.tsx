import type { Preview } from "@storybook/react-vite";
import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";
import "../src/styles.css";

const preview: Preview = {
  parameters: {
    layout: "fullscreen",
    viewport: {
      viewports: {
        "390-844": {
          name: "Phone 390x844",
          styles: { width: "390px", height: "844px" },
        },
      },
    },
  },
};

export default preview;
