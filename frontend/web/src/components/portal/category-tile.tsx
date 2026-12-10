import { Droplets, Lamp, Plug, Refrigerator, Wifi, Wrench } from "lucide-react";
import type { MaintenanceCategory } from "@smarthost/types";
import { IconTile, type TileTone } from "@/components/ui/icon-tile";

const MAP: Record<MaintenanceCategory, { icon: typeof Wrench; tone: TileTone }> = {
  electric: { icon: Plug, tone: "amber" },
  plumbing: { icon: Droplets, tone: "blue" },
  furniture: { icon: Lamp, tone: "navy" },
  appliance: { icon: Refrigerator, tone: "navy" },
  internet: { icon: Wifi, tone: "blue" },
  other: { icon: Wrench, tone: "red" },
};

/** Icon tile for a repair category (electric = amber, water = blue …). */
export function CategoryTile({ category }: { category: MaintenanceCategory }) {
  const m = MAP[category] ?? MAP.other;
  return <IconTile icon={m.icon} tone={m.tone} />;
}
