use tauri_plugin_sql::{Migration, MigrationKind};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let mut migrations = vec![Migration {
        version: 1,
        description: "create_initial_tables",
        sql: include_str!("../sql/0000_init.sql"),
        kind: MigrationKind::Up,
    }];

    // Seed migration (version 2) runs only in debug builds so release binaries
    // never inject fake demo data. Caveat: a database that was ever opened under
    // a debug build has version 2 recorded in _sqlx_migrations; reopening that
    // same DB under a release build will fail sqlx validation with VersionMissing(2).
    // Fresh production installs are unaffected. To reuse a debug-seeded DB in a
    // release build, reset the database.
    if cfg!(debug_assertions) {
        migrations.push(Migration {
            version: 2,
            description: "seed_test_data",
            sql: include_str!("../sql/0001_test_data.sql"),
            kind: MigrationKind::Up,
        });
    }

    migrations.push(Migration {
        version: 3,
        description: "project_color_and_archived",
        sql: include_str!("../sql/0002_project_color.sql"),
        kind: MigrationKind::Up,
    });

    migrations.push(Migration {
        version: 4,
        description: "tag_name_unique",
        sql: include_str!("../sql/0003_tag_name_unique.sql"),
        kind: MigrationKind::Up,
    });

    tauri::Builder::default()
        .plugin(
            tauri_plugin_sql::Builder::default()
                .add_migrations("sqlite:time-tracker.db", migrations)
                .build(),
        )
        .plugin(tauri_plugin_opener::init())
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
