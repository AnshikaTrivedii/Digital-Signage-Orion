-- CreateTable
CREATE TABLE "DemoEnquiry" (
    "id" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "companyName" TEXT NOT NULL,
    "businessEmail" TEXT NOT NULL,
    "phoneNumber" TEXT NOT NULL,
    "numberOfScreens" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "sourceIp" TEXT,
    "userAgent" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DemoEnquiry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DemoEnquiry_createdAt_idx" ON "DemoEnquiry"("createdAt");

-- CreateIndex
CREATE INDEX "DemoEnquiry_businessEmail_idx" ON "DemoEnquiry"("businessEmail");
