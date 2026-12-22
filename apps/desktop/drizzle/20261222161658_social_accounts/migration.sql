CREATE TABLE `publication_accounts` (
	`publication_id` text PRIMARY KEY,
	`workspace_id` text NOT NULL,
	`account_id` text NOT NULL,
	CONSTRAINT `fk_publication_accounts_publication_id_workspace_id_publications_id_workspace_id_fk` FOREIGN KEY (`publication_id`,`workspace_id`) REFERENCES `publications`(`id`,`workspace_id`) ON DELETE CASCADE,
	CONSTRAINT `fk_publication_accounts_account_id_workspace_id_social_accounts_id_workspace_id_fk` FOREIGN KEY (`account_id`,`workspace_id`) REFERENCES `social_accounts`(`id`,`workspace_id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `social_accounts` (
	`id` text PRIMARY KEY,
	`workspace_id` text NOT NULL,
	`platform` text NOT NULL,
	`handle` text NOT NULL,
	`focus` text NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT `fk_social_accounts_workspace_id_workspaces_id_fk` FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE UNIQUE INDEX `social_accounts_identity` ON `social_accounts` (`workspace_id`,`platform`,`handle`);--> statement-breakpoint
CREATE UNIQUE INDEX `social_accounts_id_workspace` ON `social_accounts` (`id`,`workspace_id`);