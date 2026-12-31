-- Decision 2026-12-30: FRSD staff must not reach what the Administrator and
-- Super Administrator use. The employee directory (with emails and contact
-- numbers) is administrator-only, so `employee.view` is removed from the
-- built-in FRSD Employee role. Borrowing will use a minimal borrower lookup.
--
-- New databases: no effect (the seed creates the role without it).
-- The Head can grant it again in Roles & Permissions if the office decides so.
DELETE rp FROM `role_permissions` rp
  JOIN `roles` r ON r.`id` = rp.`role_id`
  JOIN `permissions` p ON p.`id` = rp.`permission_id`
 WHERE r.`code` = 'FRSD_STAFF' AND r.`is_system` = 1 AND p.`code` = 'employee.view';
