-- Append-only history (business rules 4, 9 and 10).
-- audit_logs and file_movements can be inserted into and read, never changed or
-- removed, by anyone including administrators. Corrections are made by adding
-- a new entry that references the old one.
--
-- Managed cloud MySQL note: if binary logging is on and the migration account
-- lacks SUPER, set the server parameter log_bin_trust_function_creators = 1
-- (a parameter-group / flags setting on most providers) before running this.

CREATE TRIGGER `audit_logs_no_update` BEFORE UPDATE ON `audit_logs`
FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'audit_logs is append-only';
--> statement-breakpoint
CREATE TRIGGER `audit_logs_no_delete` BEFORE DELETE ON `audit_logs`
FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'audit_logs is append-only';
--> statement-breakpoint
CREATE TRIGGER `file_movements_no_update` BEFORE UPDATE ON `file_movements`
FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'file_movements is append-only';
--> statement-breakpoint
CREATE TRIGGER `file_movements_no_delete` BEFORE DELETE ON `file_movements`
FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'file_movements is append-only';
