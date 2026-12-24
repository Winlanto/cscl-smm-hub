/*
  Warnings:

  - The values [SPONSOR] on the enum `Post_category` will be removed. If these variants are still used in the database, this will fail.

*/
-- AlterTable
ALTER TABLE `Post` ADD COLUMN `isSponsored` BOOLEAN NOT NULL DEFAULT false,
    MODIFY `category` ENUM('ANNOUNCEMENTS', 'STANDINGS', 'CS2_NEWS') NOT NULL DEFAULT 'ANNOUNCEMENTS';

-- AlterTable
ALTER TABLE `PostTarget` ADD COLUMN `channelKey` VARCHAR(191) NOT NULL DEFAULT 'default',
    ADD COLUMN `metadata` JSON NULL;
