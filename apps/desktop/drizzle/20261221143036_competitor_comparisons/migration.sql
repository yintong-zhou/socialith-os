CREATE TABLE `competitor_comparisons` (
	`id` text PRIMARY KEY,
	`workspace_id` text NOT NULL,
	`niche` text NOT NULL,
	`competitors` text NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT `fk_competitor_comparisons_workspace_id_workspaces_id_fk` FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX `competitor_comparisons_workspace_date` ON `competitor_comparisons` (`workspace_id`,`created_at`);