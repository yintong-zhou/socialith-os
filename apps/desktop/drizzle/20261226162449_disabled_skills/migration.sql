CREATE TABLE `disabled_skills` (
	`source_id` text NOT NULL,
	`name` text NOT NULL,
	CONSTRAINT `disabled_skills_pk` PRIMARY KEY(`source_id`, `name`)
);
