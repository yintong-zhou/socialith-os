CREATE TABLE `content_templates` (
	`id` text PRIMARY KEY,
	`workspace_id` text NOT NULL,
	`name` text NOT NULL,
	`caption` text NOT NULL,
	`script` text NOT NULL,
	`format` text,
	CONSTRAINT `fk_content_templates_workspace_id_workspaces_id_fk` FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
ALTER TABLE `content_versions` ADD `script` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `content_versions` ADD `format` text;--> statement-breakpoint
CREATE UNIQUE INDEX `content_templates_workspace_name` ON `content_templates` (`workspace_id`,`name`);