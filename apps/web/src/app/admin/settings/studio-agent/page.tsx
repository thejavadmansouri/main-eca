"use client";

import { Bot } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { StudioAgentSettingsPanel } from "@/components/studio-agent/StudioAgentSettingsPanel";

export default function StudioAgentSettingsPage() {
  return (
    <div className="space-y-4">
      <PageHeader
        title="دستیار طراحی و اتصال MCP"
        description="مدیریت توکن‌های دسترسی، اتصال به هر ایجنت بیرونی (Claude/Cursor/n8n) و زیرساخت تلگرام"
        icon={Bot}
      />
      <StudioAgentSettingsPanel embedded />
    </div>
  );
}
