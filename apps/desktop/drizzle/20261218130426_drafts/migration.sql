CREATE TABLE `content_version_assets` (
	`version_id` text NOT NULL,
	`asset_id` text NOT NULL,
	`workspace_id` text NOT NULL,
	`position` integer NOT NULL,
	CONSTRAINT `content_version_assets_pk` PRIMARY KEY(`version_id`, `position`),
	CONSTRAINT `fk_content_version_assets_version_id_workspace_id_content_versions_id_workspace_id_fk` FOREIGN KEY (`version_id`,`workspace_id`) REFERENCES `content_versions`(`id`,`workspace_id`) ON DELETE CASCADE,
	CONSTRAINT `fk_content_version_assets_asset_id_workspace_id_assets_id_workspace_id_fk` FOREIGN KEY (`asset_id`,`workspace_id`) REFERENCES `assets`(`id`,`workspace_id`)
);
--> statement-breakpoint
CREATE TABLE `content_versions` (
	`id` text PRIMARY KEY,
	`content_id` text NOT NULL,
	`workspace_id` text NOT NULL,
	`number` integer NOT NULL,
	`caption` text NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT `fk_content_versions_content_id_workspace_id_contents_id_workspace_id_fk` FOREIGN KEY (`content_id`,`workspace_id`) REFERENCES `contents`(`id`,`workspace_id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `contents` (
	`id` text PRIMARY KEY,
	`workspace_id` text NOT NULL,
	`created_at` integer NOT NULL,
	`archived_at` integer,
	CONSTRAINT `fk_contents_workspace_id_workspaces_id_fk` FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE UNIQUE INDEX `assets_id_workspace` ON `assets` (`id`,`workspace_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `content_versions_content_number` ON `content_versions` (`content_id`,`number`);--> statement-breakpoint
CREATE UNIQUE INDEX `content_versions_id_workspace` ON `content_versions` (`id`,`workspace_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `contents_id_workspace` ON `contents` (`id`,`workspace_id`);