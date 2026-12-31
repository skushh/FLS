-- Decision 2026-12-29: borrower names are visible only to the Administrator and
-- the Super Administrator. FRSD staff still lend and receive binders, but no
-- longer hold `loan.view_borrower`.
--
-- On a new database this does nothing (the roles do not exist yet; the seed
-- creates FRSD_STAFF without the permission). On an existing one it removes the
-- grant from the built-in role. The Head can grant it again in Roles & Permissions.
DELETE rp FROM `role_permissions` rp
  JOIN `roles` r ON r.`id` = rp.`role_id`
  JOIN `permissions` p ON p.`id` = rp.`permission_id`
 WHERE r.`code` = 'FRSD_STAFF' AND r.`is_system` = 1 AND p.`code` = 'loan.view_borrower';
