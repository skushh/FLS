CREATE TABLE `account_requests` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`employee_no` varchar(32) NOT NULL,
	`full_name` varchar(160) NOT NULL,
	`email` varchar(160) NOT NULL,
	`username` varchar(64) NOT NULL,
	`password_hash` varchar(255) NOT NULL,
	`department_id` bigint unsigned NOT NULL,
	`division_id` bigint unsigned,
	`position` varchar(120),
	`status` enum('PENDING_VERIFICATION','PENDING_APPROVAL','APPROVED','REJECTED','EXPIRED') NOT NULL DEFAULT 'PENDING_VERIFICATION',
	`verify_token_hash` char(64),
	`verify_expires_at` datetime(3),
	`email_verified_at` datetime(3),
	`requested_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`request_ip` varchar(64),
	`decided_by` bigint unsigned,
	`decided_at` datetime(3),
	`decision_remarks` varchar(255),
	`user_id` bigint unsigned,
	`active_marker` tinyint GENERATED ALWAYS AS ((case when status in ('PENDING_VERIFICATION','PENDING_APPROVAL') then 1 else null end)) STORED,
	CONSTRAINT `account_requests_id` PRIMARY KEY(`id`),
	CONSTRAINT `account_requests_username_uq` UNIQUE(`username`,`active_marker`),
	CONSTRAINT `account_requests_email_uq` UNIQUE(`email`,`active_marker`),
	CONSTRAINT `account_requests_token_uq` UNIQUE(`verify_token_hash`)
);
--> statement-breakpoint
ALTER TABLE `users` ADD `email` varchar(160);--> statement-breakpoint
ALTER TABLE `users` ADD CONSTRAINT `users_email_unique` UNIQUE(`email`);--> statement-breakpoint
ALTER TABLE `account_requests` ADD CONSTRAINT `account_requests_department_id_departments_id_fk` FOREIGN KEY (`department_id`) REFERENCES `departments`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `account_requests` ADD CONSTRAINT `account_requests_division_id_divisions_id_fk` FOREIGN KEY (`division_id`) REFERENCES `divisions`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `account_requests` ADD CONSTRAINT `account_requests_decided_by_users_id_fk` FOREIGN KEY (`decided_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `account_requests` ADD CONSTRAINT `account_requests_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `account_requests_status_idx` ON `account_requests` (`status`,`requested_at`);