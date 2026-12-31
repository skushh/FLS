-- Decision 2026-12-31: a borrowed binder is due back after 5 days by default
-- (was 7). Only changes the value if it was never customised.
-- New databases: no effect (the seed creates the setting with 5).
UPDATE `system_settings`
   SET `value` = CAST('5' AS JSON)
 WHERE `setting_key` = 'loans.default_days' AND `value` = CAST('7' AS JSON);
