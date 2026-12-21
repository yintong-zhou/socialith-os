CREATE TABLE `niche_briefs` (
	`workspace_id` text PRIMARY KEY,
	`comparison_id` text,
	`niche` text NOT NULL,
	`audience` text NOT NULL,
	`positioning` text NOT NULL,
	`voice` text NOT NULL,
	`pillars` text NOT NULL,
	`formats` text NOT NULL,
	`assessment` text,
	`decision` text NOT NULL,
	`decision_note` text NOT NULL,
	`decided_at` integer,
	`updated_at` integer NOT NULL,
	CONSTRAINT `fk_niche_briefs_workspace_id_workspaces_id_fk` FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_niche_briefs_comparison_id_competitor_comparisons_id_fk` FOREIGN KEY (`comparison_id`) REFERENCES `competitor_comparisons`(`id`) ON DELETE SET NULL,
	CONSTRAINT "niche_briefs_decision" CHECK(("decision" = 'undecided' and "decided_at" is null) or
  ("decision" in ('go', 'no_go') and "decided_at" is not null))
);
