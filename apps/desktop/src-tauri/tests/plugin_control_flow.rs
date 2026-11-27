//! The runner under the person's controls (PL02, ADR 0082) with the real sidecar: a pause aborts the target in
//! flight (its `ctx.signal` fires) and puts it back in the queue, a resume runs it again, a stop aborts it and the run
//! ends `stopped` with the target not started — no target is left `running`.

mod common;

use std::thread;
use std::time::{Duration, Instant};

use common::plugin::{PluginBench, fixture, plugin_bench};
use obsyd_core::db::{ItemStatus, RunStatus, Runs};
use obsyd_core::vault::{Clock, SystemClock};

fn wait_for(what: impl Fn() -> bool) {
    let until = Instant::now() + Duration::from_secs(20);
    while !what() {
        assert!(Instant::now() < until, "timed out");
        thread::sleep(Duration::from_millis(50));
    }
}

fn waits(bench: &PluginBench, run: &str) -> usize {
    bench
        .steps(run)
        .iter()
        .filter(|(step, key)| step == "wait" && key == "itemDone")
        .count()
}

fn status(bench: &PluginBench, run: &str) -> ItemStatus {
    bench.bench.book.items_of(run)[0].status
}

#[test]
fn a_pause_puts_the_target_back_a_resume_runs_it_again_and_a_stop_ends_the_run() {
    let bench = plugin_bench(false);
    let installed = bench.install(&fixture("waiter"), None).expect("installs");
    bench.enable(&installed);
    let run = bench.allow_run(
        &installed,
        std::slice::from_ref(&bench.bench.wallet),
        Vec::new(),
    );
    let (book, database) = (&bench.bench.book, bench.database());
    thread::scope(|scope| {
        let runner = scope.spawn(|| bench.run(&run));
        wait_for(|| waits(&bench, &run) == 1);
        book.pause(&database, &run, SystemClock.now_ms())
            .expect("pauses");
        wait_for(|| status(&bench, &run) == ItemStatus::Queued);
        book.resume(&database, &run, SystemClock.now_ms())
            .expect("resumes");
        wait_for(|| waits(&bench, &run) == 2);
        assert!(book.cancel(&database, &run, SystemClock.now_ms()), "stops");
        runner.join().expect("the runner").expect("runs");
    });
    assert_eq!(status(&bench, &run), ItemStatus::Stopped);
    let keys: Vec<String> = bench.steps(&run).into_iter().map(|(_, key)| key).collect();
    assert!(keys.contains(&"requeued".to_owned()), "{keys:?}");
    let record = Runs::new(database).get(&run).expect("the run");
    assert_eq!(record.status, RunStatus::Stopped);
}
