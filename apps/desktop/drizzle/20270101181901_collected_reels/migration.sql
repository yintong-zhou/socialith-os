CREATE TABLE `collected_reels` (
	`id` text PRIMARY KEY,
	`workspace_id` text NOT NULL,
	`account` text NOT NULL,
	`usual_views` integer,
	`views` integer NOT NULL,
	`hook` text NOT NULL,
	`followers` integer,
	`permalink` text,
	`published_on` text,
	`entered_at` integer NOT NULL,
	CONSTRAINT `fk_collected_reels_workspace_id_workspaces_id_fk` FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON DELETE CASCADE,
	CONSTRAINT "collected_reels_usual_views" CHECK("usual_views" is null or "usual_views" > 0),
	CONSTRAINT "collected_reels_counts" CHECK("views" >= 0 and ("followers" is null or "followers" >= 0))
);
--> statement-breakpoint
CREATE INDEX `collected_reels_workspace` ON `collected_reels` (`workspace_id`);