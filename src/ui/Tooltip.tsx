import * as RT from "@radix-ui/react-tooltip";
import type { CSSProperties, ReactElement, ReactNode } from "react";
import { theme } from "./theme";

type Side = "top" | "right" | "bottom" | "left";

/**
 * Themed wrapper over Radix Tooltip. `children` is the trigger element (a button
 * or other interactive control) and is rendered via `asChild`, so no extra DOM
 * wrapper is introduced and the tooltip inherits the trigger's own layout.
 *
 * Delay/skip-delay are configured once on the <Tooltip.Provider> in main.tsx.
 */
export function Tooltip({
  label,
  side = "left",
  children,
}: {
  label: ReactNode;
  side?: Side;
  children: ReactElement;
}) {
  return (
    <RT.Root>
      <RT.Trigger asChild>{children}</RT.Trigger>
      <RT.Portal>
        <RT.Content side={side} sideOffset={8} style={content}>
          {label}
          <RT.Arrow width={10} height={5} style={{ fill: TIP_BG }} />
        </RT.Content>
      </RT.Portal>
    </RT.Root>
  );
}

// Slightly more opaque than theme.panelBg so tooltip text stays legible over
// busy 3D content (the translucent panel surface washes out small text).
const TIP_BG = "rgba(13, 18, 28, 0.95)";

const content: CSSProperties = {
  background: TIP_BG,
  border: theme.panelBorder,
  borderRadius: 6,
  boxShadow: theme.shadow,
  color: theme.text,
  font: theme.font,
  fontSize: 12,
  padding: "5px 9px",
  maxWidth: 260,
  userSelect: "none",
  zIndex: 50,
};
