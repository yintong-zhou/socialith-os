CREATE TABLE `brand_checks` (
	`id` text PRIMARY KEY,
	`name` text NOT NULL,
	`description` text NOT NULL,
	`competitors` text NOT NULL,
	`similar_names` text NOT NULL,
	`lookups` text NOT NULL,
	`decision` text NOT NULL,
	`decision_note` text NOT NULL,
	`decided_at` integer,
	`created_at` integer NOT NULL,
	CONSTRAINT "brand_checks_decision" CHECK(("decision" = 'undecided' and "decided_at" is null) or
  ("decision" in ('go', 'no_go') and "decided_at" is not null))
);
