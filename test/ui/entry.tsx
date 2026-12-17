import React from "react";
import { createRoot } from "react-dom/client";
import { VenomWorktreeField } from "../../client/new-workspace.tsx";

(globalThis as any).__renderField = (theme: any) => {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  return {
    container,
    render: () =>
      root.render(
        <VenomWorktreeField
          theme={theme}
          host={{ id: "h1", label: "windows" }}
          layout={{ compact: false, platform: "web" }}
        />,
      ),
    unmount: () => root.unmount(),
  };
};
(globalThis as any).__act = (React as any).act;
