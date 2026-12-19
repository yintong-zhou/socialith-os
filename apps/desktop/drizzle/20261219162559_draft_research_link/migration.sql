CREATE TABLE `draft_research_ideas` (
	`draft_id` text PRIMARY KEY,
	`workspace_id` text NOT NULL,
	`idea_id` text NOT NULL,
	CONSTRAINT `fk_draft_research_ideas_draft_id_workspace_id_contents_id_workspace_id_fk` FOREIGN KEY (`draft_id`,`workspace_id`) REFERENCES `contents`(`id`,`workspace_id`) ON DELETE CASCADE,
	CONSTRAINT `fk_draft_research_ideas_idea_id_workspace_id_research_ideas_id_workspace_id_fk` FOREIGN KEY (`idea_id`,`workspace_id`) REFERENCES `research_ideas`(`id`,`workspace_id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE UNIQUE INDEX `research_ideas_id_workspace` ON `research_ideas` (`id`,`workspace_id`);