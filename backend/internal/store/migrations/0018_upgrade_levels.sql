-- From 26 December 2026 the old server never took an upgrade past level 1, while its price was paid.
-- Every build wrote one `build:upgrade:<id>` debit, so the debits since this casino opened are the levels paid for.
CREATE TEMP TABLE `paid_upgrades` AS
SELECT p.`player_id`, u.`id`, c.`id` AS `building`,
	max(coalesce(p.`upgrades` ->> ('$.' || u.`id`), 0), min(u.`top`, count(t.`id`)) - (c.`id` IS NOT NULL)) AS `level`
FROM `casino_profiles` p
JOIN (SELECT 'cage' AS `id`, 5 AS `top` UNION ALL SELECT 'marketing', 5 UNION ALL SELECT 'hospitality', 8) u
JOIN `chip_transactions` t ON t.`player_id` = p.`player_id` AND t.`type` = 'debit' AND t.`reason` = 'build:upgrade:' || u.`id`
	AND t.`created_at` >= coalesce(p.`legacy` ->> '$.since', 0)
LEFT JOIN `casino_constructions` c ON c.`player_id` = p.`player_id` AND c.`kind` = 'upgrade' AND c.`target` = u.`id`
GROUP BY p.`player_id`, u.`id`;
--> statement-breakpoint
UPDATE `casino_profiles` SET `upgrades` = (
	SELECT json_group_object(`key`, `value`) FROM (
		SELECT `key`, `value` FROM json_each(`casino_profiles`.`upgrades`) WHERE `key` NOT IN (SELECT `id` FROM `paid_upgrades` f WHERE f.`player_id` = `casino_profiles`.`player_id`)
		UNION ALL SELECT `id`, `level` FROM `paid_upgrades` f WHERE f.`player_id` = `casino_profiles`.`player_id`
	)
) WHERE `player_id` IN (SELECT `player_id` FROM `paid_upgrades`);
--> statement-breakpoint
UPDATE `casino_constructions` SET `level` = (SELECT f.`level` + 1 FROM `paid_upgrades` f WHERE f.`building` = `casino_constructions`.`id`)
WHERE `id` IN (SELECT `building` FROM `paid_upgrades`);
--> statement-breakpoint
DROP TABLE `paid_upgrades`;
