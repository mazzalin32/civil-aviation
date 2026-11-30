-- Chat step 2b: delivered ticks and the "is typing…" indicator.

-- CreateTable
CREATE TABLE "ChatThreadPresence" (
    "userId" TEXT NOT NULL,
    "threadKey" TEXT NOT NULL,
    "deliveredAt" TIMESTAMP(3),
    "typingAt" TIMESTAMP(3),

    CONSTRAINT "ChatThreadPresence_pkey" PRIMARY KEY ("userId","threadKey")
);

-- CreateIndex
CREATE INDEX "ChatThreadPresence_threadKey_idx" ON "ChatThreadPresence"("threadKey");

-- AddForeignKey
ALTER TABLE "ChatThreadPresence" ADD CONSTRAINT "ChatThreadPresence_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
