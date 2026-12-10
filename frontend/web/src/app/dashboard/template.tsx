import { PageTransition } from "@/components/motion/shared-element";

/** Re-mounts on every navigation inside this section, so route content fades + rises 8 px (layout stays fixed). */
export default function Template({ children }: { children: React.ReactNode }) {
  return <PageTransition>{children}</PageTransition>;
}
