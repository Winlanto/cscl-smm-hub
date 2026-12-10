/*
  Warnings:

  - You are about to drop the column `content` on the `Post` table. All the data in the column will be lost.
  - You are about to drop the column `channelKey` on the `PostTarget` table. All the data in the column will be lost.
  - You are about to drop the column `customText` on the `PostTarget` table. All the data in the column will be lost.
  - A unique constraint covering the columns `[postId,platform]` on the table `PostTarget` will be added. If there are existing duplicate values, this will fail.
  - Added the required column `content` to the `PostTarget` table without a default value. This is not possible if the table is not empty.

*/
-- DropIndex
DROP INDEX "PostTarget_postId_platform_channelKey_key";

-- AlterTable
ALTER TABLE "Post" DROP COLUMN "content";

-- AlterTable
ALTER TABLE "PostTarget" DROP COLUMN "channelKey",
DROP COLUMN "customText",
ADD COLUMN     "content" TEXT NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "PostTarget_postId_platform_key" ON "PostTarget"("postId", "platform");
