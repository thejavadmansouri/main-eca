"use client";

import * as React from "react";
import { KardoCommandPalette } from "@/components/layout/kardo-command-palette";

export function openCommandPalette() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("kardo:open-command-palette"));
  }
}

export function CommandPaletteDialog() {
  const [open, setOpen] = React.useState(false);

  return <KardoCommandPalette open={open} onOpenChange={setOpen} />;
}
