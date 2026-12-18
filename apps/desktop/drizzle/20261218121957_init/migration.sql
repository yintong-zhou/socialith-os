CREATE TABLE `assets` (
	`id` text PRIMARY KEY,
	`workspace_id` text NOT NULL,
	`sha256` text NOT NULL,
	`size` integer NOT NULL,
	`mime` text NOT NULL,
	`original_name` text,
	`origin` text NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT `fk_assets_workspace_id_workspaces_id_fk` FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON DELETE CASCADE,
	CONSTRAINT "assets_origin" CHECK("origin" in ('imported', 'generated'))
);
--> statement-breakpoint
CREATE TABLE `workspaces` (
	`id` text PRIMARY KEY,
	`name` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `assets_workspace_sha256` ON `assets` (`workspace_id`,`sha256`);