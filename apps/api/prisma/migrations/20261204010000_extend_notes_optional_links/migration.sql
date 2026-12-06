-- AlterTable
ALTER TABLE "notes"
  ALTER COLUMN "application_id" DROP NOT NULL,
  ADD COLUMN "company_id" TEXT,
  ADD COLUMN "title" TEXT;

-- CreateIndex
CREATE INDEX "notes_company_id_idx" ON "notes"("company_id");

-- AddForeignKey
ALTER TABLE "notes" ADD CONSTRAINT "notes_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE SET NULL ON UPDATE CASCADE;
