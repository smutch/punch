PRAGMA foreign_keys = ON;

CREATE TABLE project(
	id INTEGER PRIMARY KEY,
	name TEXT NOT NULL,
	created_at INTEGER NOT NULL DEFAULT (unixepoch('now'))
);
CREATE TABLE tag(
	id INTEGER PRIMARY KEY,
	name TEXT NOT NULL,
	created_at INTEGER NOT NULL DEFAULT (unixepoch('now'))
);
CREATE TABLE segment(
	id INTEGER PRIMARY KEY,
	start_timestamp INTEGER NOT NULL DEFAULT (unixepoch('now')),
	end_timestamp INTEGER,
	project_id INTEGER NOT NULL,
	task_id INTEGER,
	FOREIGN KEY(project_id) REFERENCES project(id) ON DELETE CASCADE
    FOREIGN KEY(task_id) REFERENCES task(id) ON DELETE SET NULL
);
CREATE TABLE segment_tag(
	segment_id INTEGER NOT NULL,
	tag_id INTEGER NOT NULL,
	PRIMARY KEY(
		segment_id,
		tag_id
	),
	FOREIGN KEY(segment_id) REFERENCES segment(id) ON DELETE CASCADE,
	FOREIGN KEY(tag_id) REFERENCES tag(id) ON DELETE CASCADE
);
CREATE TABLE project_tag(
	project_id INTEGER NOT NULL,
	tag_id INTEGER NOT NULL,
	PRIMARY KEY(
		project_id,
		tag_id
	),
	FOREIGN KEY(project_id) REFERENCES project(id) ON DELETE CASCADE,
	FOREIGN KEY(tag_id) REFERENCES tag(id) ON DELETE CASCADE
);
CREATE TABLE task(
    id         INTEGER PRIMARY KEY,
    project_id INTEGER NOT NULL,
    name       TEXT    NOT NULL,
    created_at INTEGER NOT NULL DEFAULT (unixepoch('now')),
    FOREIGN KEY (project_id) REFERENCES project(id) ON DELETE CASCADE
);

CREATE INDEX idx_segment_project_id ON segment(project_id);
CREATE INDEX idx_segment_start_timestamp ON segment(start_timestamp);
CREATE INDEX idx_segment_task_id ON segment(task_id);
CREATE INDEX idx_task_project_id ON task(project_id);
