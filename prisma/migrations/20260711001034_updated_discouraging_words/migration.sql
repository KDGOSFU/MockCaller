/*
  Warnings:

  - You are about to drop the column `fillerWordCount` on the `evaluation_reports` table. All the data in the column will be lost.
  - You are about to drop the column `fillerWordRate` on the `evaluation_reports` table. All the data in the column will be lost.
  - You are about to drop the column `topFillerWords` on the `evaluation_reports` table. All the data in the column will be lost.

*/
-- AlterTable
ALTER TABLE "evaluation_reports" DROP COLUMN "fillerWordCount",
DROP COLUMN "fillerWordRate",
DROP COLUMN "topFillerWords",
ADD COLUMN     "discouragingWordCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "discouragingWordRate" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "topDiscouragingWords" JSONB NOT NULL DEFAULT '[]';
