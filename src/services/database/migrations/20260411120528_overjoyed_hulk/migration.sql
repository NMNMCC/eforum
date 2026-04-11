CREATE TABLE `extension_groups` (
	`id` blob PRIMARY KEY,
	`name` text NOT NULL UNIQUE,
	`category` text DEFAULT 'none' NOT NULL,
	`allow_group` integer DEFAULT true NOT NULL,
	`max_filesize` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `extensions` (
	`id` blob PRIMARY KEY,
	`group_id` blob NOT NULL,
	`extension` text NOT NULL,
	CONSTRAINT `fk_extensions_group_id_extension_groups_id_fk` FOREIGN KEY (`group_id`) REFERENCES `extension_groups`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
ALTER TABLE `attachments` ADD `target` text;--> statement-breakpoint
ALTER TABLE `attachments` ADD `target_id` blob;--> statement-breakpoint
ALTER TABLE `attachments` ADD `extension` text NOT NULL;--> statement-breakpoint
ALTER TABLE `attachments` ADD `key` text NOT NULL;--> statement-breakpoint
ALTER TABLE `attachments` ADD `group_id` blob REFERENCES extension_groups(id);--> statement-breakpoint
ALTER TABLE `attachments` ADD `is_orphan` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `attachments` ADD `download_count` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `attachments` ADD `has_thumbnail` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `attachments` ADD `thumbnail_key` text;--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_attachments` (
	`id` blob PRIMARY KEY,
	`user_id` text NOT NULL,
	`target` text,
	`target_id` blob,
	`filename` text NOT NULL,
	`extension` text NOT NULL,
	`content_type` text NOT NULL,
	`size` integer NOT NULL,
	`key` text NOT NULL,
	`group_id` blob,
	`is_orphan` integer DEFAULT true NOT NULL,
	`download_count` integer DEFAULT 0 NOT NULL,
	`has_thumbnail` integer DEFAULT false NOT NULL,
	`thumbnail_key` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	CONSTRAINT `fk_attachments_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_attachments_group_id_extension_groups_id_fk` FOREIGN KEY (`group_id`) REFERENCES `extension_groups`(`id`) ON DELETE SET NULL
);
--> statement-breakpoint
INSERT INTO `__new_attachments`(`id`, `user_id`, `filename`, `content_type`, `size`, `created_at`, `updated_at`) SELECT `id`, `user_id`, `filename`, `content_type`, `size`, `created_at`, `updated_at` FROM `attachments`;--> statement-breakpoint
DROP TABLE `attachments`;--> statement-breakpoint
ALTER TABLE `__new_attachments` RENAME TO `attachments`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
DROP INDEX IF EXISTS `user_roles_user_role_section_idx`;--> statement-breakpoint
CREATE INDEX `attachments_target_idx` ON `attachments` (`target`,`target_id`);--> statement-breakpoint
CREATE INDEX `attachments_user_created_idx` ON `attachments` (`user_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `attachments_orphan_created_idx` ON `attachments` (`is_orphan`,`created_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `extensions_ext_unique_idx` ON `extensions` (`extension`);--> statement-breakpoint
CREATE INDEX `extensions_group_idx` ON `extensions` (`group_id`);
