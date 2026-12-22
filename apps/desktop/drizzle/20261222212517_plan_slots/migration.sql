CREATE TABLE `plan_slots` (
	`id` text PRIMARY KEY,
	`workspace_id` text NOT NULL,
	`planned_at` integer NOT NULL,
	`time_zone` text NOT NULL,
	`pillar` text NOT NULL,
	`recurring_format` text NOT NULL,
	`post_type` text NOT NULL,
	`angle` text NOT NULL,
	`idea_id` text,
	`draft_id` text,
	`created_at` integer NOT NULL,
	CONSTRAINT `fk_plan_slots_workspace_id_workspaces_id_fk` FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_plan_slots_idea_id_workspace_id_research_ideas_id_workspace_id_fk` FOREIGN KEY (`idea_id`,`workspace_id`) REFERENCES `research_ideas`(`id`,`workspace_id`),
	CONSTRAINT `fk_plan_slots_draft_id_workspace_id_contents_id_workspace_id_fk` FOREIGN KEY (`draft_id`,`workspace_id`) REFERENCES `contents`(`id`,`workspace_id`)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `plan_slots_draft` ON `plan_slots` (`draft_id`);--> statement-breakpoint
CREATE INDEX `plan_slots_workspace_date` ON `plan_slots` (`workspace_id`,`planned_at`);