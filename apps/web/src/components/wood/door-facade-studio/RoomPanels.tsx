import { createPortal } from "react-dom";
import React from "react";
import { X } from "lucide-react";
import { RoomVolume } from "./RoomVolume";
import { RoomFit } from "./RoomFit";
import { RoomProject } from "./RoomProject";
import { RoomUtilities } from "./RoomUtilities";
import { StudioCommandGrid } from "./StudioCommandGrid";
import { WorkshopSettingsDrawer } from "./WorkshopSettingsDrawer";
import type { Room } from "./room-model";

import { RoomWalls } from "./RoomWalls";
const panels = {
  walls: "مدیریت دیوارها",
  volume: "ساخت بدنه داخل حجم",
  fit: "جای‌گذاری در فرم",
  grid: "ورود سریع",
  utilities: "تأسیسات",
  project: "جزئیات پروژه",
  settings: "تنظیمات مهندسی",
};
export type RoomPanel = keyof typeof panels;
export function RoomPanels({
  kind,
  room,
  wall,
  selected,
  placed,
  applyWalls,
  close,
}: {
  kind: RoomPanel;
  room: Room;
  wall: number;
  selected: string;
  applyWalls: (next: Room, i: number) => void;
  placed: (id: string) => void;
  close: () => void;
}) {
  const ref = React.useRef<HTMLDialogElement>(null);
  React.useEffect(() => {
    const d = ref.current;
    if (!d) return;
    d.showModal();
    d.querySelector<HTMLInputElement>(
      '[data-testid="quick-entry-shorthand-input"]',
    )?.focus();
    return () => d.close();
  }, []);
  if (kind === "settings")
    return (
      <WorkshopSettingsDrawer
        open
        initialTab="project"
        onOpenChange={(v) => {
          if (!v) close();
        }}
      />
    );
  const body = (
    <dialog
      className={"room-cal unified-panel panel-" + kind}
      aria-label={panels[kind]}
      onKeyDown={(e) => e.stopPropagation()}
      onCancel={close}
      ref={ref}
      dir="rtl"
    >
      <div className="room-head">
        <strong>{panels[kind]}</strong>
        <button title="بستن پنجره" aria-label="بستن پنجره" onClick={close}>
          <X size={16} />
        </button>
      </div>
      {kind === "walls" ? (
        <RoomWalls room={room} wall={wall} apply={applyWalls} />
      ) : kind === "volume" ? (
        <RoomVolume room={room} wall={wall} done={placed} />
      ) : kind === "fit" ? (
        <RoomFit room={room} wall={wall} selected={selected} done={placed} />
      ) : kind === "project" ? (
        <RoomProject close={close} />
      ) : kind === "utilities" ? (
        <RoomUtilities room={room} wall={wall} close={close} />
      ) : (
        <div className="grid-holder">
          <StudioCommandGrid />
        </div>
      )}
    </dialog>
  );
  return kind === "grid" ? createPortal(body, document.body) : body;
}
