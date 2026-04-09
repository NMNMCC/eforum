CREATE TABLE `user_bans` (
	`id` blob PRIMARY KEY,
	`user_id` text NOT NULL UNIQUE,
	`reason` text,
	`banned_by` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	CONSTRAINT `fk_user_bans_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_user_bans_banned_by_users_id_fk` FOREIGN KEY (`banned_by`) REFERENCES `users`(`id`)
);
--> statement-breakpoint
ALTER TABLE `announcements` ADD `author_id` text REFERENCES users(id);