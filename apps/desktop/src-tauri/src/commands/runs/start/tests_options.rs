//! The choices of the wizard (RN03, ADR 0087): every project with its status, its profiles and the plugins its
//! tasks use; every task plugin with whether it is on (a disabled one is shown and cannot be chosen, criterion 2);
//! the groups of profiles. An exchange adapter is not a choice.

use super::options_with;
use crate::commands::projects::ProjectStatus;
use crate::db::{NewProfile, PluginInstall, Plugins, Profiles, ProjectTasks};
use crate::runs::testing::Bench;

fn install(bench: &Bench, key: &str, kind: &str, enabled: bool) -> String {
    let plugins = Plugins::new(bench.database.clone());
    let id = plugins
        .install(&PluginInstall {
            key: key.to_owned(),
            name: key.to_owned(),
            version: "1.0.0".to_owned(),
            code_hash: "cd".repeat(32),
            manifest: format!("{{\"id\":\"{key}\",\"kind\":\"{kind}\"}}"),
        })
        .expect("installs")
        .id;
    plugins.set_enabled(&id, enabled).expect("switches");
    id
}

#[test]
fn the_options_name_projects_task_plugins_and_groups() {
    let bench = Bench::new();
    let claim = install(&bench, "claim", "task", true);
    let check = install(&bench, "check", "task", false);
    install(&bench, "acme-ex", "adapter", true);
    let tasks = ProjectTasks::new(bench.database.clone());
    tasks
        .add(&bench.project, "Claim", Some(&claim))
        .expect("adds");
    tasks
        .add(&bench.project, "Check", Some(&check))
        .expect("adds");
    tasks
        .add(&bench.project, "Claim again", Some(&claim))
        .expect("adds");
    let profiles = Profiles::new(bench.database.clone());
    let group = profiles.create_group("Main farm").expect("a group");
    for label in ["Farm 001", "Farm 002"] {
        profiles
            .create(NewProfile {
                label: label.to_owned(),
                group_id: Some(group.clone()),
                proxy_id: None,
                notes: String::new(),
            })
            .expect("a profile");
    }

    let options = options_with(&bench.database).expect("reads");

    assert_eq!(options.projects.len(), 1);
    let project = &options.projects[0];
    assert_eq!(project.id, bench.project);
    assert_eq!(project.status, ProjectStatus::Active);
    assert_eq!(project.profiles, 2);
    assert_eq!(project.plugins, [claim.clone(), check.clone()]);
    let plugins: Vec<(&str, bool)> = options
        .plugins
        .iter()
        .map(|p| (p.name.as_str(), p.enabled))
        .collect();
    assert_eq!(plugins, [("check", false), ("claim", true)]);
    assert_eq!(options.groups.len(), 1);
    assert_eq!(options.groups[0].name, "Main farm");
}
