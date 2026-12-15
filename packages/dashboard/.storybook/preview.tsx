import type { Preview } from "@storybook/react-vite";
import "@fontsource-variable/figtree";
import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";
import "@fontsource-variable/manrope";
import "../src/styles.css";

const followSystem = () => {
  const dark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  if (dark) document.documentElement.setAttribute("data-theme", "dark");
  else document.documentElement.removeAttribute("data-theme");
};
followSystem();
window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", followSystem);

const preview: Preview = {
  parameters: {
    layout: "fullscreen",
    viewport: {
      options: {
        "390-844": {
          name: "Phone 390x844",
          styles: { width: "390px", height: "844px" },
        },
      },
    },
  },
};

export default preview;
