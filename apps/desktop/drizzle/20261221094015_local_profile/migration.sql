CREATE TABLE `local_profile` (
	`id` integer PRIMARY KEY,
	`display_name` text NOT NULL,
	CONSTRAINT "local_profile_singleton" CHECK("id" = 1)
);
