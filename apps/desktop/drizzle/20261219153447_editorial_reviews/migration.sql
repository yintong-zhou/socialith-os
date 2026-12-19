CREATE TABLE `editorial_reviews` (
	`id` text PRIMARY KEY,
	`workspace_id` text NOT NULL,
	`content_id` text NOT NULL,
	`version_id` text NOT NULL,
	`attempt` integer NOT NULL,
	`fingerprint` text NOT NULL,
	`planned_at` integer,
	`time_zone` text,
	`decision` text,
	`decided_at` integer,
	`created_at` integer NOT NULL,
	CONSTRAINT `fk_editorial_reviews_content_id_workspace_id_contents_id_workspace_id_fk` FOREIGN KEY (`content_id`,`workspace_id`) REFERENCES `contents`(`id`,`workspace_id`) ON DELETE CASCADE,
	CONSTRAINT `fk_editorial_reviews_version_id_workspace_id_content_versions_id_workspace_id_fk` FOREIGN KEY (`version_id`,`workspace_id`) REFERENCES `content_versions`(`id`,`workspace_id`) ON DELETE CASCADE,
	CONSTRAINT "editorial_reviews_planned" CHECK(("planned_at" is null) = ("time_zone" is null)),
	CONSTRAINT "editorial_reviews_decision" CHECK(("decision" is null and "decided_at" is null) or
      ("decision" is not null and "decision" in ('approved', 'changesRequested') and "decided_at" is not null))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `editorial_reviews_content_attempt` ON `editorial_reviews` (`content_id`,`attempt`);--> statement-breakpoint
CREATE INDEX `editorial_reviews_workspace` ON `editorial_reviews` (`workspace_id`);