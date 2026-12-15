-- AlterTable
ALTER TABLE "Appointment"
  ADD COLUMN IF NOT EXISTS "sourceTranscript" TEXT,
  ADD COLUMN IF NOT EXISTS "voiceAudioPath" TEXT,
  ADD COLUMN IF NOT EXISTS "voiceAudioMime" TEXT,
  ADD COLUMN IF NOT EXISTS "voiceAudioExpiresAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "AppointmentSettings"
  ADD COLUMN IF NOT EXISTS "voiceAudioRetentionDays" INTEGER NOT NULL DEFAULT 30,
  ADD COLUMN IF NOT EXISTS "voiceAudioStorageEnabled" BOOLEAN NOT NULL DEFAULT true;
