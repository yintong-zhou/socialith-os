CREATE TABLE `agent_audit_events` (
	`id` text PRIMARY KEY,
	`workspace_id` text NOT NULL,
	`actor_type` text NOT NULL,
	`actor_id` text NOT NULL,
	`operation` text NOT NULL,
	`target_id` text,
	`outcome` text NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT "agent_audit_actor_type" CHECK("actor_type" in ('agent', 'human')),
	CONSTRAINT "agent_audit_outcome" CHECK("outcome" in ('succeeded', 'denied', 'failed'))
);
--> statement-breakpoint
CREATE INDEX `agent_audit_workspace_date` ON `agent_audit_events` (`workspace_id`,`created_at`);
--> statement-breakpoint
CREATE TRIGGER `agent_audit_events_no_update`
BEFORE UPDATE ON `agent_audit_events`
BEGIN
  SELECT RAISE(ABORT, 'Agent audit events are append-only');
END;
--> statement-breakpoint
CREATE TRIGGER `agent_audit_events_no_delete`
BEFORE DELETE ON `agent_audit_events`
BEGIN
  SELECT RAISE(ABORT, 'Agent audit events are append-only');
END;
