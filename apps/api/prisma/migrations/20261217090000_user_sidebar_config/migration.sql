-- Add per-user sidebar menu customization JSON column on User
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "sidebarConfig" JSONB;
