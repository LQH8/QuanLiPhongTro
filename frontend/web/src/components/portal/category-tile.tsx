import { Droplets, Lamp, Plug, Refrigerator, Wifi, Wrench } from "lucide-react";
import type { MaintenanceCategory } from "@smarthost/types";
import { IconTile, type TileTone } from "@/components/ui/icon-tile";

/** One colour per repair category (same on web portal and mobile): điện = coral, nước = sky … */
export const CATEGORY_LOOK: Record<MaintenanceCategory, { icon: typeof Wrench; tone: TileTone }> = {
  electric: { icon: Plug, tone: "coral" },
  plumbing: { icon: Droplets, tone: "sky" },
  furniture: { icon: Lamp, tone: "amber" },
  appliance: { icon: Refrigerator, tone: "teal" },
  internet: { icon: Wifi, tone: "navy" },
  other: { icon: Wrench, tone: "red" },
};

/** Icon tile for a repair category. */
export function CategoryTile({ category, size }: { category: MaintenanceCategory; size?: "sm" | "md" | "lg" }) {
  const m = CATEGORY_LOOK[category] ?? CATEGORY_LOOK.other;
  return <IconTile icon={m.icon} tone={m.tone} size={size} />;
}
