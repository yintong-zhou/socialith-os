CREATE TABLE `research_ideas` (
	`id` text PRIMARY KEY,
	`workspace_id` text NOT NULL,
	`title` text NOT NULL,
	`title_key` text NOT NULL,
	`source_url` text NOT NULL,
	`source_key` text NOT NULL,
	`niche` text NOT NULL,
	`evidence` text NOT NULL,
	`status` text NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT `fk_research_ideas_workspace_id_workspaces_id_fk` FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON DELETE CASCADE,
	CONSTRAINT "research_ideas_status" CHECK("status" in ('saved', 'shortlisted', 'archived'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `research_ideas_identity` ON `research_ideas` (`workspace_id`,`title_key`,`source_key`);