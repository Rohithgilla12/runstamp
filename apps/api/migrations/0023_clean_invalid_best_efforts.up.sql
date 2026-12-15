-- Remove corrupt segment best efforts (e.g. 0:00 rows from sub-second route
-- timestamps or GPS teleports) that exceed a 10 m/s average running pace.
DELETE FROM activity_best_efforts
WHERE time_seconds < GREATEST(1, distance_m / 10);
