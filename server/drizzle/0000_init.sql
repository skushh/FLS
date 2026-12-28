CREATE TABLE `departments` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`code` varchar(16) NOT NULL,
	`name` varchar(120) NOT NULL,
	`is_active` boolean NOT NULL DEFAULT true,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `departments_id` PRIMARY KEY(`id`),
	CONSTRAINT `departments_code_unique` UNIQUE(`code`)
);
--> statement-breakpoint
CREATE TABLE `divisions` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`department_id` bigint unsigned NOT NULL,
	`code` varchar(16) NOT NULL,
	`name` varchar(120) NOT NULL,
	`is_active` boolean NOT NULL DEFAULT true,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `divisions_id` PRIMARY KEY(`id`),
	CONSTRAINT `divisions_code_unique` UNIQUE(`code`)
);
--> statement-breakpoint
CREATE TABLE `employee_assignments` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`employee_id` bigint unsigned NOT NULL,
	`sub_office_id` bigint unsigned NOT NULL,
	`effective_from` date NOT NULL,
	`effective_to` date,
	`reshuffling_activity_id` bigint unsigned,
	`assigned_by` bigint unsigned NOT NULL,
	`remarks` text,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`open_marker` tinyint GENERATED ALWAYS AS ((case when effective_to is null then 1 else null end)) STORED,
	CONSTRAINT `employee_assignments_id` PRIMARY KEY(`id`),
	CONSTRAINT `employee_assignments_one_open_uq` UNIQUE(`employee_id`,`open_marker`)
);
--> statement-breakpoint
CREATE TABLE `employees` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`employee_no` varchar(32) NOT NULL,
	`full_name` varchar(160) NOT NULL,
	`position` varchar(120),
	`email` varchar(160),
	`contact_no` varchar(40),
	`department_id` bigint unsigned NOT NULL,
	`division_id` bigint unsigned,
	`is_active` boolean NOT NULL DEFAULT true,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`deleted_at` datetime(3),
	CONSTRAINT `employees_id` PRIMARY KEY(`id`),
	CONSTRAINT `employees_employee_no_unique` UNIQUE(`employee_no`)
);
--> statement-breakpoint
CREATE TABLE `sub_offices` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`code` varchar(16) NOT NULL,
	`name` varchar(120) NOT NULL,
	`sort_order` tinyint NOT NULL DEFAULT 0,
	`is_active` boolean NOT NULL DEFAULT true,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `sub_offices_id` PRIMARY KEY(`id`),
	CONSTRAINT `sub_offices_code_unique` UNIQUE(`code`)
);
--> statement-breakpoint
CREATE TABLE `permissions` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`code` varchar(64) NOT NULL,
	`module` varchar(32) NOT NULL,
	`description` varchar(255) NOT NULL,
	CONSTRAINT `permissions_id` PRIMARY KEY(`id`),
	CONSTRAINT `permissions_code_unique` UNIQUE(`code`)
);
--> statement-breakpoint
CREATE TABLE `role_permissions` (
	`role_id` bigint unsigned NOT NULL,
	`permission_id` bigint unsigned NOT NULL,
	CONSTRAINT `role_permissions_role_id_permission_id_pk` PRIMARY KEY(`role_id`,`permission_id`)
);
--> statement-breakpoint
CREATE TABLE `roles` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`code` varchar(32) NOT NULL,
	`name` varchar(120) NOT NULL,
	`description` text,
	`rank` smallint unsigned NOT NULL,
	`is_system` boolean NOT NULL DEFAULT false,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `roles_id` PRIMARY KEY(`id`),
	CONSTRAINT `roles_code_unique` UNIQUE(`code`)
);
--> statement-breakpoint
CREATE TABLE `sessions` (
	`id` char(64) NOT NULL,
	`user_id` bigint unsigned NOT NULL,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`last_seen_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`expires_at` datetime(3) NOT NULL,
	`revoked_at` datetime(3),
	`ip` varchar(64),
	`user_agent` varchar(255),
	CONSTRAINT `sessions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `user_roles` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`user_id` bigint unsigned NOT NULL,
	`role_id` bigint unsigned NOT NULL,
	`scope_type` enum('GLOBAL','DIVISION','SUB_OFFICE') NOT NULL DEFAULT 'GLOBAL',
	`scope_id` int unsigned NOT NULL DEFAULT 0,
	`granted_by` bigint unsigned,
	`granted_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`revoked_by` bigint unsigned,
	`revoked_at` datetime(3),
	`active_marker` tinyint GENERATED ALWAYS AS ((case when revoked_at is null then 1 else null end)) STORED,
	CONSTRAINT `user_roles_id` PRIMARY KEY(`id`),
	CONSTRAINT `user_roles_active_uq` UNIQUE(`user_id`,`role_id`,`scope_type`,`scope_id`,`active_marker`)
);
--> statement-breakpoint
CREATE TABLE `users` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`employee_id` bigint unsigned NOT NULL,
	`username` varchar(64) NOT NULL,
	`password_hash` varchar(255) NOT NULL,
	`status` enum('ACTIVE','DISABLED','LOCKED') NOT NULL DEFAULT 'ACTIVE',
	`must_change_password` boolean NOT NULL DEFAULT true,
	`failed_login_count` smallint unsigned NOT NULL DEFAULT 0,
	`locked_until` datetime(3),
	`last_login_at` datetime(3),
	`password_changed_at` datetime(3),
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`deleted_at` datetime(3),
	CONSTRAINT `users_id` PRIMARY KEY(`id`),
	CONSTRAINT `users_employee_id_unique` UNIQUE(`employee_id`),
	CONSTRAINT `users_username_unique` UNIQUE(`username`)
);
--> statement-breakpoint
CREATE TABLE `categories` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`division_id` bigint unsigned NOT NULL,
	`parent_id` bigint unsigned,
	`code` varchar(32) NOT NULL,
	`name` varchar(160) NOT NULL,
	`description` text,
	`requires_sub_office` boolean NOT NULL DEFAULT false,
	`period_granularity` enum('NONE','DAY','MONTH','YEAR') NOT NULL DEFAULT 'NONE',
	`sort_order` smallint NOT NULL DEFAULT 0,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`archived_at` datetime(3),
	`parent_key` bigint unsigned GENERATED ALWAYS AS ((coalesce(parent_id, 0))) STORED,
	CONSTRAINT `categories_id` PRIMARY KEY(`id`),
	CONSTRAINT `categories_code_uq` UNIQUE(`division_id`,`parent_key`,`code`)
);
--> statement-breakpoint
CREATE TABLE `category_fields` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`category_id` bigint unsigned NOT NULL,
	`field_key` varchar(48) NOT NULL,
	`label` varchar(120) NOT NULL,
	`field_type` enum('TEXT','NUMBER','DATE','SELECT','BOOLEAN') NOT NULL,
	`is_required` boolean NOT NULL DEFAULT false,
	`options` json,
	`sort_order` smallint NOT NULL DEFAULT 0,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`archived_at` datetime(3),
	CONSTRAINT `category_fields_id` PRIMARY KEY(`id`),
	CONSTRAINT `category_fields_key_uq` UNIQUE(`category_id`,`field_key`)
);
--> statement-breakpoint
CREATE TABLE `location_type_rules` (
	`child_type_id` bigint unsigned NOT NULL,
	`parent_type_id` bigint unsigned NOT NULL,
	CONSTRAINT `location_type_rules_child_type_id_parent_type_id_pk` PRIMARY KEY(`child_type_id`,`parent_type_id`)
);
--> statement-breakpoint
CREATE TABLE `location_types` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`code` varchar(16) NOT NULL,
	`name` varchar(60) NOT NULL,
	`level` tinyint unsigned NOT NULL,
	`is_root` boolean NOT NULL DEFAULT false,
	`can_hold_files` boolean NOT NULL DEFAULT true,
	CONSTRAINT `location_types_id` PRIMARY KEY(`id`),
	CONSTRAINT `location_types_code_unique` UNIQUE(`code`)
);
--> statement-breakpoint
CREATE TABLE `storage_locations` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`type_id` bigint unsigned NOT NULL,
	`parent_id` bigint unsigned,
	`code` varchar(32) NOT NULL,
	`name` varchar(120) NOT NULL,
	`path` varchar(500) NOT NULL,
	`depth` tinyint unsigned NOT NULL DEFAULT 0,
	`capacity` int unsigned,
	`description` text,
	`sort_order` smallint NOT NULL DEFAULT 0,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`archived_at` datetime(3),
	`parent_key` bigint unsigned GENERATED ALWAYS AS ((coalesce(parent_id, 0))) STORED,
	CONSTRAINT `storage_locations_id` PRIMARY KEY(`id`),
	CONSTRAINT `storage_locations_code_uq` UNIQUE(`parent_key`,`code`),
	CONSTRAINT `storage_locations_path_uq` UNIQUE(`path`)
);
--> statement-breakpoint
CREATE TABLE `file_movements` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`file_id` bigint unsigned NOT NULL,
	`movement_type` enum('REGISTERED','LOCATION_ASSIGNED','TRANSFER_STARTED','TRANSFERRED','TRANSFER_CANCELLED','BORROWED','RETURNED','RESHUFFLED','ARCHIVED','RESTORED','MARKED_MISSING','MARKED_FOUND','DETAILS_UPDATED') NOT NULL,
	`from_location_id` bigint unsigned,
	`to_location_id` bigint unsigned,
	`from_status` enum('AVAILABLE','BORROWED','UNDER_TRANSFER','ARCHIVED','MISSING'),
	`to_status` enum('AVAILABLE','BORROWED','UNDER_TRANSFER','ARCHIVED','MISSING'),
	`before_data` json,
	`after_data` json,
	`reference_type` varchar(32),
	`reference_id` bigint unsigned,
	`actor_user_id` bigint unsigned NOT NULL,
	`actor_sub_office_id` bigint unsigned,
	`reason` varchar(255),
	`remarks` text,
	`occurred_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `file_movements_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `files` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`file_code` varchar(40) NOT NULL,
	`qr_token` char(22) NOT NULL,
	`natural_key` varchar(191) NOT NULL,
	`title` varchar(255) NOT NULL,
	`description` text,
	`division_id` bigint unsigned NOT NULL,
	`category_id` bigint unsigned NOT NULL,
	`sub_office_id` bigint unsigned,
	`period_year` smallint unsigned,
	`period_month` tinyint unsigned,
	`coverage_from` date,
	`coverage_to` date,
	`volume_no` smallint unsigned NOT NULL DEFAULT 1,
	`document_date` date,
	`date_received` date,
	`status` enum('AVAILABLE','BORROWED','UNDER_TRANSFER','ARCHIVED','MISSING') NOT NULL DEFAULT 'AVAILABLE',
	`current_location_id` bigint unsigned,
	`metadata` json,
	`remarks` text,
	`registered_by` bigint unsigned NOT NULL,
	`updated_by` bigint unsigned,
	`archived_by` bigint unsigned,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`archived_at` datetime(3),
	`version` int unsigned NOT NULL DEFAULT 1,
	CONSTRAINT `files_id` PRIMARY KEY(`id`),
	CONSTRAINT `files_file_code_unique` UNIQUE(`file_code`),
	CONSTRAINT `files_qr_token_unique` UNIQUE(`qr_token`),
	CONSTRAINT `files_natural_key_unique` UNIQUE(`natural_key`),
	CONSTRAINT `files_location_required_chk` CHECK(status <> 'AVAILABLE' or current_location_id is not null),
	CONSTRAINT `files_period_month_chk` CHECK(period_month is null or period_month between 1 and 12),
	CONSTRAINT `files_coverage_chk` CHECK(coverage_from is null or coverage_to is null or coverage_from <= coverage_to)
);
--> statement-breakpoint
CREATE TABLE `transfers` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`transfer_no` varchar(32) NOT NULL,
	`file_id` bigint unsigned NOT NULL,
	`from_location_id` bigint unsigned NOT NULL,
	`to_location_id` bigint unsigned NOT NULL,
	`status` enum('IN_TRANSIT','COMPLETED','CANCELLED') NOT NULL,
	`reason` varchar(255) NOT NULL,
	`remarks` text,
	`initiated_by` bigint unsigned NOT NULL,
	`initiated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`completed_by` bigint unsigned,
	`completed_at` datetime(3),
	`cancelled_by` bigint unsigned,
	`cancelled_at` datetime(3),
	CONSTRAINT `transfers_id` PRIMARY KEY(`id`),
	CONSTRAINT `transfers_transfer_no_unique` UNIQUE(`transfer_no`),
	CONSTRAINT `transfers_distinct_chk` CHECK(from_location_id <> to_location_id)
);
--> statement-breakpoint
CREATE TABLE `loan_reminders` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`loan_id` bigint unsigned NOT NULL,
	`channel` enum('IN_APP','EMAIL','VERBAL','WRITTEN') NOT NULL,
	`message` text,
	`sent_by` bigint unsigned NOT NULL,
	`sent_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `loan_reminders_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `loan_returns` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`loan_id` bigint unsigned NOT NULL,
	`returned_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`received_by` bigint unsigned NOT NULL,
	`condition` enum('GOOD','DAMAGED','INCOMPLETE') NOT NULL DEFAULT 'GOOD',
	`return_location_id` bigint unsigned NOT NULL,
	`remarks` text,
	CONSTRAINT `loan_returns_id` PRIMARY KEY(`id`),
	CONSTRAINT `loan_returns_loan_id_unique` UNIQUE(`loan_id`)
);
--> statement-breakpoint
CREATE TABLE `loans` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`loan_no` varchar(32) NOT NULL,
	`file_id` bigint unsigned NOT NULL,
	`borrower_employee_id` bigint unsigned NOT NULL,
	`borrower_department_id` bigint unsigned NOT NULL,
	`borrower_division_id` bigint unsigned,
	`purpose` varchar(255) NOT NULL,
	`borrowed_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`due_at` datetime(3) NOT NULL,
	`from_location_id` bigint unsigned,
	`released_by` bigint unsigned NOT NULL,
	`remarks` text,
	`status` enum('OPEN','RETURNED') NOT NULL DEFAULT 'OPEN',
	`reminder_count` smallint unsigned NOT NULL DEFAULT 0,
	`last_reminded_at` datetime(3),
	`open_marker` tinyint GENERATED ALWAYS AS ((case when status = 'OPEN' then 1 else null end)) STORED,
	CONSTRAINT `loans_id` PRIMARY KEY(`id`),
	CONSTRAINT `loans_loan_no_unique` UNIQUE(`loan_no`),
	CONSTRAINT `loans_one_open_per_file_uq` UNIQUE(`file_id`,`open_marker`),
	CONSTRAINT `loans_due_after_borrow_chk` CHECK(due_at > borrowed_at)
);
--> statement-breakpoint
CREATE TABLE `reshuffling_activities` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`ref_no` varchar(32) NOT NULL,
	`title` varchar(160) NOT NULL,
	`description` text,
	`effective_date` date NOT NULL,
	`status` enum('DRAFT','APPLIED','CANCELLED') NOT NULL DEFAULT 'DRAFT',
	`created_by` bigint unsigned NOT NULL,
	`applied_by` bigint unsigned,
	`applied_at` datetime(3),
	`cancelled_by` bigint unsigned,
	`cancelled_at` datetime(3),
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `reshuffling_activities_id` PRIMARY KEY(`id`),
	CONSTRAINT `reshuffling_activities_ref_no_unique` UNIQUE(`ref_no`)
);
--> statement-breakpoint
CREATE TABLE `reshuffling_items` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`activity_id` bigint unsigned NOT NULL,
	`employee_id` bigint unsigned NOT NULL,
	`from_sub_office_id` bigint unsigned,
	`to_sub_office_id` bigint unsigned NOT NULL,
	`remarks` text,
	CONSTRAINT `reshuffling_items_id` PRIMARY KEY(`id`),
	CONSTRAINT `reshuffling_items_employee_uq` UNIQUE(`activity_id`,`employee_id`)
);
--> statement-breakpoint
CREATE TABLE `audit_logs` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`actor_user_id` bigint unsigned,
	`actor_username` varchar(64),
	`action` varchar(64) NOT NULL,
	`entity_type` varchar(48),
	`entity_id` varchar(64),
	`before_data` json,
	`after_data` json,
	`remarks` text,
	`ip` varchar(64),
	`user_agent` varchar(255),
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `audit_logs_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `backup_logs` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`backup_type` enum('SCHEDULED','MANUAL') NOT NULL,
	`status` enum('RUNNING','SUCCESS','FAILED') NOT NULL DEFAULT 'RUNNING',
	`started_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`finished_at` datetime(3),
	`file_name` varchar(255),
	`storage_uri` varchar(500),
	`size_bytes` bigint unsigned,
	`checksum_sha256` char(64),
	`triggered_by` bigint unsigned,
	`error_message` text,
	CONSTRAINT `backup_logs_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `notifications` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`recipient_user_id` bigint unsigned NOT NULL,
	`type` varchar(48) NOT NULL,
	`title` varchar(160) NOT NULL,
	`body` text,
	`entity_type` varchar(48),
	`entity_id` varchar(64),
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`read_at` datetime(3),
	CONSTRAINT `notifications_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `sequences` (
	`seq_key` varchar(64) NOT NULL,
	`next_value` bigint unsigned NOT NULL DEFAULT 1,
	CONSTRAINT `sequences_seq_key` PRIMARY KEY(`seq_key`)
);
--> statement-breakpoint
CREATE TABLE `system_settings` (
	`setting_key` varchar(64) NOT NULL,
	`value` json NOT NULL,
	`description` varchar(255),
	`updated_by` bigint unsigned,
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `system_settings_setting_key` PRIMARY KEY(`setting_key`)
);
--> statement-breakpoint
ALTER TABLE `divisions` ADD CONSTRAINT `divisions_department_id_departments_id_fk` FOREIGN KEY (`department_id`) REFERENCES `departments`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `employee_assignments` ADD CONSTRAINT `employee_assignments_employee_id_employees_id_fk` FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `employee_assignments` ADD CONSTRAINT `employee_assignments_sub_office_id_sub_offices_id_fk` FOREIGN KEY (`sub_office_id`) REFERENCES `sub_offices`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `employee_assignments` ADD CONSTRAINT `employee_assignments_assigned_by_users_id_fk` FOREIGN KEY (`assigned_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `employee_assignments` ADD CONSTRAINT `employee_assignments_activity_fk` FOREIGN KEY (`reshuffling_activity_id`) REFERENCES `reshuffling_activities`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `employees` ADD CONSTRAINT `employees_department_id_departments_id_fk` FOREIGN KEY (`department_id`) REFERENCES `departments`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `employees` ADD CONSTRAINT `employees_division_id_divisions_id_fk` FOREIGN KEY (`division_id`) REFERENCES `divisions`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `role_permissions` ADD CONSTRAINT `role_permissions_role_id_roles_id_fk` FOREIGN KEY (`role_id`) REFERENCES `roles`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `role_permissions` ADD CONSTRAINT `role_permissions_permission_id_permissions_id_fk` FOREIGN KEY (`permission_id`) REFERENCES `permissions`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `sessions` ADD CONSTRAINT `sessions_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `user_roles` ADD CONSTRAINT `user_roles_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `user_roles` ADD CONSTRAINT `user_roles_role_id_roles_id_fk` FOREIGN KEY (`role_id`) REFERENCES `roles`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `user_roles` ADD CONSTRAINT `user_roles_granted_by_users_id_fk` FOREIGN KEY (`granted_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `user_roles` ADD CONSTRAINT `user_roles_revoked_by_users_id_fk` FOREIGN KEY (`revoked_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `users` ADD CONSTRAINT `users_employee_id_employees_id_fk` FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `categories` ADD CONSTRAINT `categories_division_id_divisions_id_fk` FOREIGN KEY (`division_id`) REFERENCES `divisions`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `categories` ADD CONSTRAINT `categories_parent_id_categories_id_fk` FOREIGN KEY (`parent_id`) REFERENCES `categories`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `category_fields` ADD CONSTRAINT `category_fields_category_id_categories_id_fk` FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `location_type_rules` ADD CONSTRAINT `location_type_rules_child_type_id_location_types_id_fk` FOREIGN KEY (`child_type_id`) REFERENCES `location_types`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `location_type_rules` ADD CONSTRAINT `location_type_rules_parent_type_id_location_types_id_fk` FOREIGN KEY (`parent_type_id`) REFERENCES `location_types`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `storage_locations` ADD CONSTRAINT `storage_locations_type_id_location_types_id_fk` FOREIGN KEY (`type_id`) REFERENCES `location_types`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `storage_locations` ADD CONSTRAINT `storage_locations_parent_id_storage_locations_id_fk` FOREIGN KEY (`parent_id`) REFERENCES `storage_locations`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `file_movements` ADD CONSTRAINT `file_movements_file_id_files_id_fk` FOREIGN KEY (`file_id`) REFERENCES `files`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `file_movements` ADD CONSTRAINT `file_movements_from_location_id_storage_locations_id_fk` FOREIGN KEY (`from_location_id`) REFERENCES `storage_locations`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `file_movements` ADD CONSTRAINT `file_movements_to_location_id_storage_locations_id_fk` FOREIGN KEY (`to_location_id`) REFERENCES `storage_locations`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `file_movements` ADD CONSTRAINT `file_movements_actor_user_id_users_id_fk` FOREIGN KEY (`actor_user_id`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `file_movements` ADD CONSTRAINT `file_movements_actor_sub_office_id_sub_offices_id_fk` FOREIGN KEY (`actor_sub_office_id`) REFERENCES `sub_offices`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `files` ADD CONSTRAINT `files_division_id_divisions_id_fk` FOREIGN KEY (`division_id`) REFERENCES `divisions`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `files` ADD CONSTRAINT `files_category_id_categories_id_fk` FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `files` ADD CONSTRAINT `files_sub_office_id_sub_offices_id_fk` FOREIGN KEY (`sub_office_id`) REFERENCES `sub_offices`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `files` ADD CONSTRAINT `files_current_location_id_storage_locations_id_fk` FOREIGN KEY (`current_location_id`) REFERENCES `storage_locations`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `files` ADD CONSTRAINT `files_registered_by_users_id_fk` FOREIGN KEY (`registered_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `files` ADD CONSTRAINT `files_updated_by_users_id_fk` FOREIGN KEY (`updated_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `files` ADD CONSTRAINT `files_archived_by_users_id_fk` FOREIGN KEY (`archived_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `transfers` ADD CONSTRAINT `transfers_file_id_files_id_fk` FOREIGN KEY (`file_id`) REFERENCES `files`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `transfers` ADD CONSTRAINT `transfers_from_location_id_storage_locations_id_fk` FOREIGN KEY (`from_location_id`) REFERENCES `storage_locations`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `transfers` ADD CONSTRAINT `transfers_to_location_id_storage_locations_id_fk` FOREIGN KEY (`to_location_id`) REFERENCES `storage_locations`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `transfers` ADD CONSTRAINT `transfers_initiated_by_users_id_fk` FOREIGN KEY (`initiated_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `transfers` ADD CONSTRAINT `transfers_completed_by_users_id_fk` FOREIGN KEY (`completed_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `transfers` ADD CONSTRAINT `transfers_cancelled_by_users_id_fk` FOREIGN KEY (`cancelled_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `loan_reminders` ADD CONSTRAINT `loan_reminders_loan_id_loans_id_fk` FOREIGN KEY (`loan_id`) REFERENCES `loans`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `loan_reminders` ADD CONSTRAINT `loan_reminders_sent_by_users_id_fk` FOREIGN KEY (`sent_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `loan_returns` ADD CONSTRAINT `loan_returns_loan_id_loans_id_fk` FOREIGN KEY (`loan_id`) REFERENCES `loans`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `loan_returns` ADD CONSTRAINT `loan_returns_received_by_users_id_fk` FOREIGN KEY (`received_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `loan_returns` ADD CONSTRAINT `loan_returns_return_location_id_storage_locations_id_fk` FOREIGN KEY (`return_location_id`) REFERENCES `storage_locations`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `loans` ADD CONSTRAINT `loans_file_id_files_id_fk` FOREIGN KEY (`file_id`) REFERENCES `files`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `loans` ADD CONSTRAINT `loans_borrower_employee_id_employees_id_fk` FOREIGN KEY (`borrower_employee_id`) REFERENCES `employees`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `loans` ADD CONSTRAINT `loans_borrower_department_id_departments_id_fk` FOREIGN KEY (`borrower_department_id`) REFERENCES `departments`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `loans` ADD CONSTRAINT `loans_borrower_division_id_divisions_id_fk` FOREIGN KEY (`borrower_division_id`) REFERENCES `divisions`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `loans` ADD CONSTRAINT `loans_from_location_id_storage_locations_id_fk` FOREIGN KEY (`from_location_id`) REFERENCES `storage_locations`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `loans` ADD CONSTRAINT `loans_released_by_users_id_fk` FOREIGN KEY (`released_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `reshuffling_activities` ADD CONSTRAINT `reshuffling_activities_created_by_users_id_fk` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `reshuffling_activities` ADD CONSTRAINT `reshuffling_activities_applied_by_users_id_fk` FOREIGN KEY (`applied_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `reshuffling_activities` ADD CONSTRAINT `reshuffling_activities_cancelled_by_users_id_fk` FOREIGN KEY (`cancelled_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `reshuffling_items` ADD CONSTRAINT `reshuffling_items_activity_id_reshuffling_activities_id_fk` FOREIGN KEY (`activity_id`) REFERENCES `reshuffling_activities`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `reshuffling_items` ADD CONSTRAINT `reshuffling_items_employee_id_employees_id_fk` FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `reshuffling_items` ADD CONSTRAINT `reshuffling_items_from_sub_office_id_sub_offices_id_fk` FOREIGN KEY (`from_sub_office_id`) REFERENCES `sub_offices`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `reshuffling_items` ADD CONSTRAINT `reshuffling_items_to_sub_office_id_sub_offices_id_fk` FOREIGN KEY (`to_sub_office_id`) REFERENCES `sub_offices`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `audit_logs` ADD CONSTRAINT `audit_logs_actor_user_id_users_id_fk` FOREIGN KEY (`actor_user_id`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `backup_logs` ADD CONSTRAINT `backup_logs_triggered_by_users_id_fk` FOREIGN KEY (`triggered_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `notifications` ADD CONSTRAINT `notifications_recipient_user_id_users_id_fk` FOREIGN KEY (`recipient_user_id`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `system_settings` ADD CONSTRAINT `system_settings_updated_by_users_id_fk` FOREIGN KEY (`updated_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `divisions_department_idx` ON `divisions` (`department_id`);--> statement-breakpoint
CREATE INDEX `employee_assignments_employee_idx` ON `employee_assignments` (`employee_id`,`effective_from`);--> statement-breakpoint
CREATE INDEX `employee_assignments_sub_office_idx` ON `employee_assignments` (`sub_office_id`);--> statement-breakpoint
CREATE INDEX `employees_name_idx` ON `employees` (`full_name`);--> statement-breakpoint
CREATE INDEX `employees_department_idx` ON `employees` (`department_id`);--> statement-breakpoint
CREATE INDEX `employees_division_idx` ON `employees` (`division_id`);--> statement-breakpoint
CREATE INDEX `sessions_user_idx` ON `sessions` (`user_id`);--> statement-breakpoint
CREATE INDEX `sessions_expires_idx` ON `sessions` (`expires_at`);--> statement-breakpoint
CREATE INDEX `user_roles_user_idx` ON `user_roles` (`user_id`);--> statement-breakpoint
CREATE INDEX `users_status_idx` ON `users` (`status`);--> statement-breakpoint
CREATE INDEX `categories_parent_idx` ON `categories` (`parent_id`);--> statement-breakpoint
CREATE INDEX `storage_locations_parent_idx` ON `storage_locations` (`parent_id`);--> statement-breakpoint
CREATE INDEX `storage_locations_type_idx` ON `storage_locations` (`type_id`);--> statement-breakpoint
CREATE INDEX `file_movements_file_idx` ON `file_movements` (`file_id`,`occurred_at`);--> statement-breakpoint
CREATE INDEX `file_movements_type_idx` ON `file_movements` (`movement_type`,`occurred_at`);--> statement-breakpoint
CREATE INDEX `file_movements_actor_idx` ON `file_movements` (`actor_user_id`,`occurred_at`);--> statement-breakpoint
CREATE INDEX `file_movements_occurred_idx` ON `file_movements` (`occurred_at`);--> statement-breakpoint
CREATE INDEX `files_division_idx` ON `files` (`division_id`,`status`);--> statement-breakpoint
CREATE INDEX `files_category_idx` ON `files` (`category_id`,`period_year`,`period_month`);--> statement-breakpoint
CREATE INDEX `files_sub_office_idx` ON `files` (`sub_office_id`);--> statement-breakpoint
CREATE INDEX `files_location_idx` ON `files` (`current_location_id`);--> statement-breakpoint
CREATE INDEX `files_status_idx` ON `files` (`status`);--> statement-breakpoint
CREATE INDEX `files_title_idx` ON `files` (`title`);--> statement-breakpoint
CREATE INDEX `transfers_file_idx` ON `transfers` (`file_id`,`initiated_at`);--> statement-breakpoint
CREATE INDEX `transfers_status_idx` ON `transfers` (`status`);--> statement-breakpoint
CREATE INDEX `loan_reminders_loan_idx` ON `loan_reminders` (`loan_id`,`sent_at`);--> statement-breakpoint
CREATE INDEX `loans_borrower_idx` ON `loans` (`borrower_employee_id`,`borrowed_at`);--> statement-breakpoint
CREATE INDEX `loans_status_due_idx` ON `loans` (`status`,`due_at`);--> statement-breakpoint
CREATE INDEX `loans_file_idx` ON `loans` (`file_id`,`borrowed_at`);--> statement-breakpoint
CREATE INDEX `reshuffling_status_idx` ON `reshuffling_activities` (`status`,`effective_date`);--> statement-breakpoint
CREATE INDEX `audit_logs_created_idx` ON `audit_logs` (`created_at`);--> statement-breakpoint
CREATE INDEX `audit_logs_actor_idx` ON `audit_logs` (`actor_user_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `audit_logs_entity_idx` ON `audit_logs` (`entity_type`,`entity_id`);--> statement-breakpoint
CREATE INDEX `audit_logs_action_idx` ON `audit_logs` (`action`,`created_at`);--> statement-breakpoint
CREATE INDEX `backup_logs_started_idx` ON `backup_logs` (`started_at`);--> statement-breakpoint
CREATE INDEX `notifications_recipient_idx` ON `notifications` (`recipient_user_id`,`read_at`,`created_at`);