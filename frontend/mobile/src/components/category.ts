import { AirVent, Armchair, Droplets, Ellipsis, Wifi, Zap } from "lucide-react-native";
import type { MaintenanceCategory } from "@smarthost/types";
import type { TileTone } from "./icon-tile";

/** Repair categories in the words tenants use — one colour each (electricity coral, water sky, …). */
export const MAINTENANCE_CATEGORY_LOOK: Record<MaintenanceCategory, { label: string; icon: typeof Zap; tone: TileTone }> = {
  electric: { label: "Điện", icon: Zap, tone: "coral" },
  plumbing: { label: "Nước", icon: Droplets, tone: "sky" },
  appliance: { label: "Thiết bị", icon: AirVent, tone: "teal" },
  furniture: { label: "Nội thất", icon: Armchair, tone: "amber" },
  internet: { label: "Wi-Fi", icon: Wifi, tone: "green" },
  other: { label: "Khác", icon: Ellipsis, tone: "navy" },
};

/** Display order of the category tiles. */
export const MAINTENANCE_CATEGORY_ORDER: MaintenanceCategory[] = ["electric", "plumbing", "appliance", "furniture", "internet", "other"];
