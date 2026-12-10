-- CreateTable
CREATE TABLE `Post` (
    `id` VARCHAR(191) NOT NULL,
    `title` VARCHAR(191) NULL,
    `category` ENUM('ANNOUNCEMENTS', 'STANDINGS', 'CS2_NEWS', 'SPONSOR') NOT NULL DEFAULT 'ANNOUNCEMENTS',
    `mediaUrls` JSON NOT NULL,
    `status` ENUM('DRAFT', 'PUBLISHED', 'PARTIAL', 'FAILED') NOT NULL DEFAULT 'DRAFT',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `PostTarget` (
    `id` VARCHAR(191) NOT NULL,
    `postId` VARCHAR(191) NOT NULL,
    `platform` ENUM('DISCORD', 'TELEGRAM', 'TWITTER', 'FACEIT', 'SITE') NOT NULL,
    `content` TEXT NOT NULL,
    `status` ENUM('PENDING', 'PUBLISHED', 'FAILED') NOT NULL DEFAULT 'PENDING',
    `externalId` VARCHAR(191) NULL,
    `apiResponse` JSON NULL,
    `publishedAt` DATETIME(3) NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `PostTarget_postId_platform_key`(`postId`, `platform`),
    UNIQUE INDEX `PostTarget_platform_externalId_key`(`platform`, `externalId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `PostTarget` ADD CONSTRAINT `PostTarget_postId_fkey` FOREIGN KEY (`postId`) REFERENCES `Post`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
