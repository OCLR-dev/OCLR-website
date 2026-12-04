// Adapted from shadcn/ui Table under the MIT license (see LICENSES/shadcn-ui-MIT.md).
import type { ComponentProps } from "react";

export function ResponsiveTable({
  scrollLabel,
  ...props
}: ComponentProps<"table"> & { scrollLabel: string }) {
  return (
    <div
      className="table-scroll"
      role="region"
      aria-label={scrollLabel}
      tabIndex={0}
    >
      <table {...props} />
    </div>
  );
}
