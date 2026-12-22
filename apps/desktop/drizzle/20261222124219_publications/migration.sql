CREATE TABLE `metric_snapshots` (
	`id` text PRIMARY KEY,
	`workspace_id` text NOT NULL,
	`publication_id` text NOT NULL,
	`window` text NOT NULL,
	`revision` integer NOT NULL,
	`read_at` integer,
	`source` text NOT NULL,
	`note` text NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT `fk_metric_snapshots_publication_id_workspace_id_publications_id_workspace_id_fk` FOREIGN KEY (`publication_id`,`workspace_id`) REFERENCES `publications`(`id`,`workspace_id`) ON DELETE CASCADE,
	CONSTRAINT "metric_snapshots_window" CHECK("window" in ('h24', 'h72', 'd7')),
	CONSTRAINT "metric_snapshots_source" CHECK("source" in ('manual', 'api', 'synthetic'))
);
--> statement-breakpoint
CREATE TABLE `metric_values` (
	`snapshot_id` text NOT NULL,
	`workspace_id` text NOT NULL,
	`metric` text NOT NULL,
	`value` integer,
	`quality` text NOT NULL,
	`reason` text,
	CONSTRAINT `metric_values_pk` PRIMARY KEY(`snapshot_id`, `metric`),
	CONSTRAINT `fk_metric_values_snapshot_id_workspace_id_metric_snapshots_id_workspace_id_fk` FOREIGN KEY (`snapshot_id`,`workspace_id`) REFERENCES `metric_snapshots`(`id`,`workspace_id`) ON DELETE CASCADE,
	CONSTRAINT "metric_values_metric" CHECK("metric" in ('reach', 'likes', 'comments', 'saves', 'shares', 'follows')),
	CONSTRAINT "metric_values_missing" CHECK(("quality" in ('actual', 'estimated') and "value" is not null and "value" >= 0 and "reason" is null) or
    ("quality" = 'missing' and "value" is null and "reason" is not null and
     "reason" in ('belowMinimum', 'notOffered', 'notShownYet', 'snapshotMissed', 'other')))
);
--> statement-breakpoint
CREATE TABLE `publications` (
	`id` text PRIMARY KEY,
	`workspace_id` text NOT NULL,
	`review_id` text NOT NULL,
	`mode` text NOT NULL,
	`shortcode` text NOT NULL,
	`permalink` text NOT NULL,
	`published_at` integer NOT NULL,
	`time_zone` text NOT NULL,
	`boosted` integer NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT `fk_publications_review_id_workspace_id_editorial_reviews_id_workspace_id_fk` FOREIGN KEY (`review_id`,`workspace_id`) REFERENCES `editorial_reviews`(`id`,`workspace_id`) ON DELETE CASCADE,
	CONSTRAINT "publications_mode" CHECK("mode" in ('manual', 'api'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `editorial_reviews_id_workspace` ON `editorial_reviews` (`id`,`workspace_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `metric_snapshots_revision` ON `metric_snapshots` (`publication_id`,`window`,`revision`);--> statement-breakpoint
CREATE UNIQUE INDEX `metric_snapshots_id_workspace` ON `metric_snapshots` (`id`,`workspace_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `publications_workspace_shortcode` ON `publications` (`workspace_id`,`shortcode`);--> statement-breakpoint
CREATE UNIQUE INDEX `publications_id_workspace` ON `publications` (`id`,`workspace_id`);