-- Chat step 2a: reactions, starred messages, "delete for me", forwarded-from label.

-- AlterTable
ALTER TABLE "GroupMessage" ADD COLUMN     "forwardedFrom" TEXT;

-- AlterTable
ALTER TABLE "MatterMessage" ADD COLUMN     "forwardedFrom" TEXT;

-- CreateTable
CREATE TABLE "MessageReaction" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "emoji" TEXT NOT NULL,
    "matterMessageId" TEXT,
    "groupMessageId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MessageReaction_pkey" PRIMARY KEY ("id"),
    -- A reaction belongs to exactly one message: a case message or a department message.
    CONSTRAINT "MessageReaction_one_message" CHECK (("matterMessageId" IS NULL) <> ("groupMessageId" IS NULL))
);

-- CreateTable
CREATE TABLE "MessageUserState" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "matterMessageId" TEXT,
    "groupMessageId" TEXT,
    "starred" BOOLEAN NOT NULL DEFAULT false,
    "hidden" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MessageUserState_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "MessageUserState_one_message" CHECK (("matterMessageId" IS NULL) <> ("groupMessageId" IS NULL))
);

-- CreateIndex
CREATE INDEX "MessageReaction_matterMessageId_idx" ON "MessageReaction"("matterMessageId");

-- CreateIndex
CREATE INDEX "MessageReaction_groupMessageId_idx" ON "MessageReaction"("groupMessageId");

-- CreateIndex
CREATE UNIQUE INDEX "MessageReaction_userId_matterMessageId_emoji_key" ON "MessageReaction"("userId", "matterMessageId", "emoji");

-- CreateIndex
CREATE UNIQUE INDEX "MessageReaction_userId_groupMessageId_emoji_key" ON "MessageReaction"("userId", "groupMessageId", "emoji");

-- CreateIndex
CREATE INDEX "MessageUserState_matterMessageId_idx" ON "MessageUserState"("matterMessageId");

-- CreateIndex
CREATE INDEX "MessageUserState_groupMessageId_idx" ON "MessageUserState"("groupMessageId");

-- CreateIndex
CREATE UNIQUE INDEX "MessageUserState_userId_matterMessageId_key" ON "MessageUserState"("userId", "matterMessageId");

-- CreateIndex
CREATE UNIQUE INDEX "MessageUserState_userId_groupMessageId_key" ON "MessageUserState"("userId", "groupMessageId");

-- AddForeignKey
ALTER TABLE "MessageReaction" ADD CONSTRAINT "MessageReaction_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MessageReaction" ADD CONSTRAINT "MessageReaction_matterMessageId_fkey" FOREIGN KEY ("matterMessageId") REFERENCES "MatterMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MessageReaction" ADD CONSTRAINT "MessageReaction_groupMessageId_fkey" FOREIGN KEY ("groupMessageId") REFERENCES "GroupMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MessageUserState" ADD CONSTRAINT "MessageUserState_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MessageUserState" ADD CONSTRAINT "MessageUserState_matterMessageId_fkey" FOREIGN KEY ("matterMessageId") REFERENCES "MatterMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MessageUserState" ADD CONSTRAINT "MessageUserState_groupMessageId_fkey" FOREIGN KEY ("groupMessageId") REFERENCES "GroupMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE;
