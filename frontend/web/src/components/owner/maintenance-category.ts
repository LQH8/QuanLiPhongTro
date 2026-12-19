import { Droplets, Lamp, Plug, Sofa, Wifi, Wrench, Zap } from "lucide-react";
import type { MaintenanceCategory } from "@smarthost/types";
import type { TileTone } from "@/components/ui/icon-tile";

/**
 * One colour + icon per repair category (owner side). Always shown with the category word, never colour alone.
 * Điện = coral (electricity), Nước = sky (water), Nội thất = amber, Thiết bị = teal, Internet = green, Khác = navy.
 */
export const MAINTENANCE_CATEGORY_LOOK: Record<MaintenanceCategory, { icon: typeof Wrench; tone: TileTone }> = {
  electric: { icon: Zap, tone: "coral" },
  plumbing: { icon: Droplets, tone: "sky" },
  furniture: { icon: Sofa, tone: "amber" },
  appliance: { icon: Plug, tone: "teal" },
  internet: { icon: Wifi, tone: "green" },
  other: { icon: Lamp, tone: "navy" },
};
