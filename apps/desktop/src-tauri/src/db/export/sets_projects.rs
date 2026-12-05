//! Data sets of projects and runs. Item statuses `done` and `failed` are the ones the runs module writes (RN01b);
//! a project counts as done for a profile when the profile completed every task of it. «Updated» is the latest of
//! creation, the last edit and the last task mark, as the projects screen shows it (J01).

use super::registry::{SetDef, number, text};

pub(super) const PROJECTS: SetDef = SetDef {
    id: "projects",
    period: false,
    columns: &[
        text("name", &["projects.name"]),
        text(
            "networks",
            &["project_networks.project_id", "project_networks.chain_key"],
        ),
        text("status", &["projects.status"]),
        number("tasks", &["project_tasks.project_id"]),
        number(
            "profiles",
            &["task_completions.project_id", "task_completions.profile_id"],
        ),
        number("done", &["task_completions.task_id"]),
        text("notes", &["projects.notes"]),
        text(
            "updated",
            &[
                "task_completions.completed_at",
                "projects.created_at",
                "projects.updated_at",
            ],
        ),
    ],
    query: "SELECT pj.id, pj.name, \
        (SELECT group_concat(n.chain_key, ' ' ORDER BY n.chain_key) FROM project_networks n WHERE n.project_id = pj.id), \
        pj.status, \
        (SELECT count(*) FROM project_tasks t WHERE t.project_id = pj.id), \
        (SELECT count(DISTINCT c.profile_id) FROM task_completions c WHERE c.project_id = pj.id), \
        (SELECT count(*) FROM (SELECT c.profile_id FROM task_completions c WHERE c.project_id = pj.id \
            GROUP BY c.profile_id HAVING count(DISTINCT c.task_id) = \
            (SELECT count(*) FROM project_tasks t WHERE t.project_id = pj.id))), \
        pj.notes, \
        max(pj.created_at, coalesce(pj.updated_at, ''), \
            coalesce((SELECT max(c.completed_at) FROM task_completions c WHERE c.project_id = pj.id), '')) \
        FROM projects pj \
        WHERE (?1 IS NULL OR pj.id IN (SELECT value FROM json_each(?1))) \
        ORDER BY pj.name, pj.id LIMIT ?2",
};

pub(super) const PROJECT_TASKS: SetDef = SetDef {
    id: "project_tasks",
    period: false,
    columns: &[
        text("project", &["project_tasks.project_id"]),
        text("task", &["project_tasks.label"]),
        text("plugin", &["project_tasks.plugin_id", "plugins.name"]),
        number("order", &["project_tasks.order_index"]),
        number(
            "done_profiles",
            &["task_completions.task_id", "task_completions.profile_id"],
        ),
        number("profiles", &["task_completions.project_id"]),
    ],
    // `order` is the place in the checklist, counted from 1.
    query: "SELECT t.id, pj.name, t.label, pl.name, t.order_index + 1, \
        (SELECT count(DISTINCT c.profile_id) FROM task_completions c WHERE c.task_id = t.id), \
        (SELECT count(DISTINCT c.profile_id) FROM task_completions c WHERE c.project_id = t.project_id) \
        FROM project_tasks t JOIN projects pj ON pj.id = t.project_id LEFT JOIN plugins pl ON pl.id = t.plugin_id \
        WHERE (?1 IS NULL OR t.id IN (SELECT value FROM json_each(?1))) \
        ORDER BY pj.name, pj.id, t.order_index LIMIT ?2",
};

/// The volume and fees of each profile in each project (J03): its wallets' transactions in the project's networks
/// (every network when it has none), pending ones left out; transactions are distinct hashes of a wallet, volume
/// the stored values of the confirmed movements, fees the stored values of the fees (migration 0012). A pair
/// without a counted transaction is no row. `?1` names projects.
pub(super) const PROJECT_VOLUME: SetDef = SetDef {
    id: "project_volume",
    period: false,
    columns: &[
        text("project", &["projects.name"]),
        text("profile", &["profiles.label"]),
        number(
            "transactions",
            &["transactions.hash", "transactions.status"],
        ),
        number(
            "volume_usd",
            &["transactions.usd_raw", "transactions.usd_decimals"],
        ),
        number(
            "fees_usd",
            &["transactions.fee_usd_raw", "transactions.fee_usd_decimals"],
        ),
    ],
    query: "SELECT pj.id || ':' || p.id, pj.name, p.label, \
        count(DISTINCT t.wallet_id || ' ' || t.chain_key || ' ' || t.hash), \
        obsyd_decimal_sum(CASE WHEN t.status = 'confirmed' THEN t.usd_raw END, t.usd_decimals), \
        obsyd_decimal_sum(t.fee_usd_raw, t.fee_usd_decimals) \
        FROM projects pj JOIN profiles p JOIN wallets w ON w.profile_id = p.id \
        JOIN transactions t ON t.wallet_id = w.id AND t.status <> 'pending' \
        WHERE (NOT EXISTS (SELECT 1 FROM project_networks n WHERE n.project_id = pj.id) \
            OR w.chain_key IN (SELECT n.chain_key FROM project_networks n WHERE n.project_id = pj.id)) \
        AND (?1 IS NULL OR pj.id || ':' || p.id IN (SELECT value FROM json_each(?1))) \
        GROUP BY pj.id, p.id \
        ORDER BY pj.name, pj.id, p.label COLLATE NOCASE, p.created_at, p.id LIMIT ?2",
};

pub(super) const RUNS: SetDef = SetDef {
    id: "runs",
    period: false,
    columns: &[
        text("run", &["runs.id"]),
        text("project", &["runs.project_id"]),
        text("plugin", &["runs.plugin_id", "plugins.name"]),
        text("version", &["plugins.version"]),
        text("status", &["runs.status"]),
        number("targets", &["run_items.run_id"]),
        number("done", &["run_items.status"]),
        number("failed", &["run_items.status"]),
        number("max_usd", &["runs.max_usd_raw", "runs.max_usd_decimals"]),
        number("max_actions", &["runs.max_actions"]),
        number(
            "spent_usd",
            &["runs.spent_usd_raw", "runs.spent_usd_decimals"],
        ),
        text("started", &["runs.started_at"]),
        text("finished", &["runs.finished_at"]),
    ],
    query: "SELECT r.id, r.id, pj.name, pl.name, pl.version, r.status, \
        (SELECT count(*) FROM run_items i WHERE i.run_id = r.id), \
        (SELECT count(*) FROM run_items i WHERE i.run_id = r.id AND i.status = 'done'), \
        (SELECT count(*) FROM run_items i WHERE i.run_id = r.id AND i.status = 'failed'), \
        obsyd_decimal(r.max_usd_raw, r.max_usd_decimals), r.max_actions, \
        obsyd_decimal(r.spent_usd_raw, r.spent_usd_decimals), r.started_at, r.finished_at \
        FROM runs r JOIN projects pj ON pj.id = r.project_id LEFT JOIN plugins pl ON pl.id = r.plugin_id \
        WHERE (?1 IS NULL OR r.id IN (SELECT value FROM json_each(?1))) \
        ORDER BY r.created_at, r.id LIMIT ?2",
};

pub(super) const RUN_EVENTS: SetDef = SetDef {
    id: "run_events",
    period: true,
    columns: &[
        text("time", &["run_events.ts"]),
        text("run", &["run_events.run_id"]),
        text("level", &["run_events.level"]),
        text("step", &["run_events.step"]),
        text("message", &["run_events.message"]),
        text(
            "item",
            &[
                "run_events.item_id",
                "run_items.profile_id",
                "run_items.wallet_id",
            ],
        ),
        number("attempt", &["run_events.attempt"]),
    ],
    // The lines the journal shows (L01, `db::Journal`), newest first: runs of projects, the keys of
    // `runs::CATALOG_KEYS` (a spend limit only), the run by its project and plugin, the target named as
    // `run_detail::TARGET_NAME` does, the attempt written with the line. `shape_log` writes the message in words.
    query: "SELECT e.id, e.ts, p.name || coalesce(' · ' || g.name, ''), e.level, e.step, e.message, \
        (SELECT coalesce(\
            (SELECT p.label FROM wallets w JOIN profiles p ON p.id = w.profile_id WHERE w.id = i.wallet_id), \
            (SELECT p.label FROM profiles p WHERE p.id = i.profile_id), \
            (SELECT nullif(w.label, '') FROM wallets w WHERE w.id = i.wallet_id), \
            (SELECT w.address FROM wallets w WHERE w.id = i.wallet_id), '') \
            FROM run_items i WHERE i.id = e.item_id), \
        e.attempt \
        FROM run_events e JOIN runs r ON r.id = e.run_id JOIN projects p ON p.id = r.project_id \
        LEFT JOIN plugins g ON g.id = r.plugin_id \
        WHERE substr(e.message, 1, instr(e.message || ';', ';') - 1) IN ('start', 'itemStart', 'itemDone', \
            'retry', 'failedItem', 'pause', 'resume', 'userStop', 'nearLimit', 'limitReached', 'limitStop', \
            'done', 'doneErrors', 'crash') \
        AND NOT (e.message LIKE 'limitReached%' AND ('; ' || e.message || ';') NOT LIKE '%; limit=spend;%') \
        AND (?1 IS NULL OR e.id IN (SELECT value FROM json_each(?1))) \
        AND (?3 IS NULL OR julianday(e.ts) >= julianday(?3)) \
        ORDER BY e.rowid DESC LIMIT ?2",
};
