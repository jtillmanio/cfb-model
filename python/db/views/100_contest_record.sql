-- contest_record: your contest record and the model's top N's, per contest week and to date
-- (TASK-068, D-171, docs/03-data-model.md › Views). Never stored (hard rule 1).
--
-- One row per live contest, picker ('you', or 'model' per version with contest picks in it,
-- found once per contest), contest week (every period the contest has lines for) and breakdown:
-- 'week' (that week alone) or 'to_date' (the contest through it; the newest week is the season so
-- far). A week with nothing graded yet still has its rows, with 0 points (F-32's "this week so
-- far").
--   wins, losses, pushes, voids, pending: contest_results' rows by result.
--   points: the sum of contest_results.points (the push rule applied there), 0 when none count.
-- Grouped by a plain GROUP BY on contest_id, so a read filtered by contest is applied below it.
-- The versions with picks in a contest are found from its lines, reading the picks on each line
-- through a lateral Postgres can't flatten (OFFSET 0), as contest_results does (TASK-080).
CREATE OR REPLACE VIEW contest_record AS
SELECT
    k.contest_id,
    k.picker,
    k.model_version_id,
    k.period,
    b.breakdown,
    count(r.result) FILTER (WHERE r.result = 'won') AS wins,
    count(r.result) FILTER (WHERE r.result = 'lost') AS losses,
    count(r.result) FILTER (WHERE r.result = 'push') AS pushes,
    count(r.result) FILTER (WHERE r.result = 'void') AS voids,
    count(r.result) FILTER (WHERE r.result = 'pending') AS pending,
    coalesce(sum(r.points), 0.0) AS points
FROM (
    SELECT p.contest_id, p.period, who.picker, who.model_version_id
    FROM (
        SELECT DISTINCT l.contest_id, l.period
        FROM contest_lines l
        JOIN contests c ON c.id = l.contest_id
        WHERE c.deleted_at IS NULL
    ) p
    JOIN (
        SELECT c.id AS contest_id, 'you' AS picker, NULL::bigint AS model_version_id
        FROM contests c
        UNION ALL
        SELECT DISTINCT l.contest_id, 'model', pk.model_version_id
        FROM contest_lines l
        CROSS JOIN LATERAL (
            SELECT pl.model_version_id FROM picks pl WHERE pl.contest_line_id = l.id OFFSET 0
        ) pk
    ) who ON who.contest_id = p.contest_id
) k
CROSS JOIN (VALUES ('week'), ('to_date')) b (breakdown)
LEFT JOIN contest_results r
    ON r.contest_id = k.contest_id
    AND r.picker = k.picker
    AND r.model_version_id IS NOT DISTINCT FROM k.model_version_id
    AND (r.period = k.period OR (b.breakdown = 'to_date' AND r.period < k.period))
GROUP BY k.contest_id, k.picker, k.model_version_id, k.period, b.breakdown;
