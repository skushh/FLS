-- Decision 2026-12-31: locations follow the office's real layout:
--   Room 1 (FRSD Office) → Shelf 1 → Row 1
--   Room 2 (second floor storage room) → Shelf … → Row …
-- 1. A Room may be at the top level (no Storage Area needed above it).
-- 2. New kind "Row" (a level of a shelf) that holds binders; boxes and folders
--    may sit in a row. Box and Folder move one level down to make room.
-- New databases: the seed creates the same types and rules.
UPDATE `location_types` SET `is_root` = 1 WHERE `code` = 'ROOM';--> statement-breakpoint
UPDATE `location_types` SET `level` = 7 WHERE `code` = 'FOLDER' AND `level` = 6;--> statement-breakpoint
UPDATE `location_types` SET `level` = 6 WHERE `code` = 'BOX' AND `level` = 5;--> statement-breakpoint
INSERT INTO `location_types` (`code`, `name`, `level`, `is_root`, `can_hold_files`)
VALUES ('ROW', 'Row', 5, 0, 1)
ON DUPLICATE KEY UPDATE `code` = `code`;--> statement-breakpoint
INSERT IGNORE INTO `location_type_rules` (`child_type_id`, `parent_type_id`)
SELECT c.`id`, p.`id`
  FROM `location_types` c
  JOIN `location_types` p
 WHERE (c.`code` = 'ROW' AND p.`code` = 'SHELF')
    OR (c.`code` = 'BOX' AND p.`code` = 'ROW')
    OR (c.`code` = 'FOLDER' AND p.`code` = 'ROW');
