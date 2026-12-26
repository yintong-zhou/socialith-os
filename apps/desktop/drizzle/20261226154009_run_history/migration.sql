CREATE TABLE `run_history` (
	`id` text PRIMARY KEY,
	`workspace_id` text,
	`kind` text NOT NULL,
	`provider` text,
	`model` text,
	`outcome` text NOT NULL,
	`started_at` integer NOT NULL,
	`duration_ms` integer NOT NULL,
	`steps` text NOT NULL,
	CONSTRAINT `fk_run_history_workspace_id_workspaces_id_fk` FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON DELETE CASCADE,
	CONSTRAINT "run_history_outcome" CHECK("outcome" in ('completed', 'cancelled', 'timed_out', 'failed')),
	CONSTRAINT "run_history_duration" CHECK("duration_ms" >= 0)
);
--> statement-breakpoint
CREATE INDEX `run_history_workspace_date` ON `run_history` (`workspace_id`,`started_at`);--> statement-breakpoint
CREATE INDEX `run_history_kind_date` ON `run_history` (`kind`,`started_at`);