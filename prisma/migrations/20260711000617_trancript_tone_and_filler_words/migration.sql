-- AlterTable
ALTER TABLE "evaluation_reports" ADD COLUMN     "fillerWordCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "fillerWordRate" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "topFillerWords" JSONB NOT NULL DEFAULT '[]';

-- AlterTable
ALTER TABLE "transcript_segments" ADD COLUMN     "tone" TEXT;
