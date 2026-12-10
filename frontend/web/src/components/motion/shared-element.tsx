import * as React from "react";
import { ViewTransition } from "react";

/**
 * Shared-element morph between a list item and its detail page (room tile → room detail, invoice row → invoice).
 * Put the same `name` on both sides. Uses React <ViewTransition> + the View Transitions API:
 * unsupported browsers simply navigate; reduced motion removes the morph (globals.css).
 * `default="none"` + `share="morph"` so the pair only animates when it actually morphs.
 */
export function SharedElement({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <ViewTransition name={name} share="morph" default="none">
      {children}
    </ViewTransition>
  );
}

/** Route content enter/exit (fade + 8 px rise). Used by the section template.tsx files; layouts stay fixed. */
export function PageTransition({ children }: { children: React.ReactNode }) {
  return (
    <ViewTransition enter="page-content" exit="page-content" default="none">
      {children}
    </ViewTransition>
  );
}
