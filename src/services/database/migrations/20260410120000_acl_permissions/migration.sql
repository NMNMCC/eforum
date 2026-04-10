-- Drop old RBAC table
DROP TABLE IF EXISTS `user_roles`;
--> statement-breakpoint

-- ACL Groups
CREATE TABLE `acl_groups` (
  `id` blob PRIMARY KEY,
  `name` text NOT NULL,
  `description` text,
  `is_system` integer DEFAULT false NOT NULL,
  `sort_order` integer DEFAULT 0 NOT NULL,
  `created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
  `updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `acl_groups_name_unique` ON `acl_groups`(`name`);
--> statement-breakpoint

-- ACL User-Group membership
CREATE TABLE `acl_user_groups` (
  `user_id` text NOT NULL REFERENCES `users`(`id`) ON DELETE CASCADE,
  `group_id` blob NOT NULL REFERENCES `acl_groups`(`id`) ON DELETE CASCADE,
  `created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
  `updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
  PRIMARY KEY (`user_id`, `group_id`)
);
--> statement-breakpoint

-- ACL Role templates
CREATE TABLE `acl_roles` (
  `id` blob PRIMARY KEY,
  `name` text NOT NULL,
  `description` text,
  `role_type` text NOT NULL,
  `is_system` integer DEFAULT false NOT NULL,
  `sort_order` integer DEFAULT 0 NOT NULL,
  `created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
  `updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `acl_roles_name_unique` ON `acl_roles`(`name`);
--> statement-breakpoint

-- ACL Role permission data
CREATE TABLE `acl_role_permissions` (
  `role_id` blob NOT NULL REFERENCES `acl_roles`(`id`) ON DELETE CASCADE,
  `permission` text NOT NULL,
  `setting` integer NOT NULL,
  PRIMARY KEY (`role_id`, `permission`)
);
--> statement-breakpoint

-- ACL Entries (unified permission assignments)
CREATE TABLE `acl_entries` (
  `id` blob PRIMARY KEY,
  `subject_type` text NOT NULL,
  `subject_id` text NOT NULL,
  `section_id` blob REFERENCES `sections`(`id`),
  `role_id` blob REFERENCES `acl_roles`(`id`) ON DELETE CASCADE,
  `permission` text,
  `setting` integer,
  `created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
  `updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `acl_entries_subject_idx` ON `acl_entries`(`subject_type`, `subject_id`);
--> statement-breakpoint
CREATE INDEX `acl_entries_section_idx` ON `acl_entries`(`section_id`);
--> statement-breakpoint
CREATE UNIQUE INDEX `acl_entries_role_unique_idx` ON `acl_entries`(`subject_type`, `subject_id`, `section_id`, `role_id`);
--> statement-breakpoint
CREATE UNIQUE INDEX `acl_entries_perm_unique_idx` ON `acl_entries`(`subject_type`, `subject_id`, `section_id`, `permission`);
