/// <reference types="vite/client" />
import Database from "@tauri-apps/plugin-sql";
import { findTaskByName, uniqueTasksByName } from "./tasks.ts";
import { todayBounds } from "./time.ts";
import type {
  OpenSegment,
  Project,
  ProjectTotal,
  SegmentRow,
  TagWithCounts,
  Task,
  UpdateSegmentInput,
} from "./types.ts";

const DB_URI = import.meta.env.DEV ? "sqlite:punch-dev.db" : "sqlite:punch.db";
let dbPromise: Promise<Database> | null = null;

function db(): Promise<Database> {
  if (!dbPromise) dbPromise = Database.load(DB_URI);
  return dbPromise;
}

function normalizeTag(name: string): string {
  return name.trim().toLowerCase();
}

function splitTags(csv: string | null): string[] {
  if (!csv) return [];
  return csv
    .split(",")
    .map((t) => t.trim())
    .filter((t) => t.length > 0);
}

type RawProject = {
  id: number;
  name: string;
  color: string;
  tags: string | null;
  archived_at: number | null;
  created_at: number;
};

export async function listProjects(opts?: {
  includeArchived?: boolean;
}): Promise<Project[]> {
  const conn = await db();
  const where = opts?.includeArchived ? "" : "WHERE archived_at IS NULL";
  const rows = await conn.select<RawProject[]>(
    `SELECT p.id, p.name, p.color,
		        (SELECT group_concat(tag.name, ',') FROM project_tag AS pt
		         JOIN tag ON tag.id = pt.tag_id
		         WHERE pt.project_id = p.id) AS tags,
		        p.archived_at, p.created_at
		 FROM project p
		 ${where}
		 ORDER BY created_at, id;`,
  );
  return rows.map((r) => {
    return {
      id: r.id,
      name: r.name,
      color: r.color,
      tags: splitTags(r.tags),
      archived_at: r.archived_at,
      created_at: r.created_at,
    };
  });
}

export async function createProject(
  name: string,
  color: string,
): Promise<number> {
  const conn = await db();
  const res = await conn.execute(
    "INSERT INTO project (name, color) VALUES (?, ?);",
    [name.trim(), color],
  );
  if (res.lastInsertId == null) throw new Error("createProject: no insert id");
  return res.lastInsertId;
}

export async function archiveProject(
  id: number,
  archived: boolean,
): Promise<void> {
  const conn = await db();
  if (archived) {
    await conn.execute(
      "UPDATE project SET archived_at = unixepoch('now') WHERE id = ?;",
      [id],
    );
  } else {
    await conn.execute("UPDATE project SET archived_at = NULL WHERE id = ?;", [
      id,
    ]);
  }
}

export async function deleteProject(id: number): Promise<void> {
  const conn = await db();
  const res = await conn.execute(
    "DELETE FROM project WHERE id = ? AND archived_at IS NOT NULL;",
    [id],
  );
  if (res.rowsAffected === 0) {
    throw new Error("Project not found or is not archived.");
  }
  await conn.execute(
    `DELETE FROM tag
     WHERE id NOT IN (
       SELECT tag_id FROM project_tag
       UNION
       SELECT tag_id FROM segment_tag
     );`,
  );
}

type RawSeg = {
  id: number;
  project_id: number;
  task_id: number | null;
  start_timestamp: number;
  end_timestamp: number | null;
  project_name: string;
  project_color: string;
  task_name: string | null;
  tags: string | null;
};

const SEG_SQL = `SELECT s.id, s.project_id, s.task_id, s.start_timestamp, s.end_timestamp,
		p.name AS project_name, p.color AS project_color,
		t.name AS task_name,
		(SELECT group_concat(tag.name, ',') FROM segment_tag st
		 JOIN tag ON tag.id = st.tag_id WHERE st.segment_id = s.id) AS tags
	 FROM segment s
	 JOIN project p ON p.id = s.project_id
	 LEFT JOIN task t ON t.id = s.task_id`;

function mapOpenSeg(r: RawSeg): OpenSegment {
  return {
    id: r.id,
    project_id: r.project_id,
    task_id: r.task_id,
    start_timestamp: r.start_timestamp,
    project_name: r.project_name,
    project_color: r.project_color,
    task_name: r.task_name,
    tags: splitTags(r.tags),
  };
}

function mapSegRow(r: RawSeg): SegmentRow {
  return {
    id: r.id,
    project_id: r.project_id,
    task_id: r.task_id,
    start_timestamp: r.start_timestamp,
    end_timestamp: r.end_timestamp as number,
    project_name: r.project_name,
    project_color: r.project_color,
    task_name: r.task_name,
    tags: splitTags(r.tags),
  };
}

export async function getOpenSegment(): Promise<OpenSegment | null> {
  const conn = await db();
  const rows = await conn.select<RawSeg[]>(
    SEG_SQL +
      " WHERE s.end_timestamp IS NULL ORDER BY s.start_timestamp DESC LIMIT 1;",
  );
  if (rows.length === 0) return null;
  return mapOpenSeg(rows[0]);
}

export async function punchIn(
  projectId: number,
  taskId: number | null,
): Promise<number> {
  const conn = await db();
  const open = await conn.select<Array<{ c: number }>>(
    "SELECT count(*) AS c FROM segment WHERE end_timestamp IS NULL;",
  );
  if (open[0].c > 0) {
    throw new Error("An open segment already exists. Punch out first.");
  }
  const res = await conn.execute(
    "INSERT INTO segment (project_id, task_id, start_timestamp) VALUES (?, ?, unixepoch('now'));",
    [projectId, taskId],
  );
  if (res.lastInsertId == null) throw new Error("punchIn: no insert id");
  return res.lastInsertId;
}

export async function punchOut(segmentId: number): Promise<void> {
  const conn = await db();
  await conn.execute(
    "UPDATE segment SET end_timestamp = unixepoch('now') WHERE id = ?;",
    [segmentId],
  );
}

export async function resumeSegment(segmentId: number): Promise<void> {
  const conn = await db();
  const open = await conn.select<Array<{ c: number }>>(
    "SELECT count(*) AS c FROM segment WHERE end_timestamp IS NULL;",
  );
  if (open[0].c > 0) {
    throw new Error("An open segment already exists. Punch out first.");
  }
  const res = await conn.execute(
    "UPDATE segment SET end_timestamp = NULL WHERE id = ? AND end_timestamp IS NOT NULL;",
    [segmentId],
  );
  if (res.rowsAffected === 0) {
    throw new Error("Segment not found or is already running.");
  }
}

export async function updateSegment(
  id: number,
  input: UpdateSegmentInput,
): Promise<void> {
  const conn = await db();
  const res = await conn.execute(
    "UPDATE segment SET project_id = ?, task_id = ?, start_timestamp = ?, end_timestamp = ? WHERE id = ? AND end_timestamp IS NOT NULL;",
    [input.projectId, input.taskId, input.start, input.end, id],
  );
  if (res.rowsAffected === 0) {
    throw new Error("Segment not found or is still running.");
  }
  await setSegmentTags(id, input.tags);
}

export async function updateRunningSegment(
  id: number,
  projectId: number,
  taskId: number | null,
): Promise<void> {
  const conn = await db();
  await conn.execute(
    "UPDATE segment SET project_id = ?, task_id = ? WHERE id = ?;",
    [projectId, taskId, id],
  );
}

export async function getPreviousSegmentEnd(
  segmentId: number,
  currentStart: number,
): Promise<number | null> {
  const conn = await db();
  const rows = await conn.select<Array<{ end_timestamp: number }>>(
    "SELECT end_timestamp FROM segment WHERE id != ? AND end_timestamp IS NOT NULL AND end_timestamp < ? ORDER BY end_timestamp DESC LIMIT 1;",
    [segmentId, currentStart],
  );
  return rows[0]?.end_timestamp ?? null;
}

export async function updateRunningSegmentStart(
  id: number,
  start: number,
): Promise<void> {
  const conn = await db();
  await conn.execute(
    "UPDATE segment SET start_timestamp = ? WHERE id = ? AND end_timestamp IS NULL;",
    [start, id],
  );
}

export async function deleteSegment(id: number): Promise<void> {
  const conn = await db();
  await conn.execute("DELETE FROM segment WHERE id = ?;", [id]);
}

export async function getTodaySegments(): Promise<SegmentRow[]> {
  const conn = await db();
  const { start, end } = todayBounds(new Date());
  const rows = await conn.select<RawSeg[]>(
    SEG_SQL +
      " WHERE s.end_timestamp IS NOT NULL AND s.start_timestamp >= ? AND s.start_timestamp < ? ORDER BY s.start_timestamp DESC;",
    [start, end],
  );
  return rows.map(mapSegRow);
}

export async function getSegmentsByRange(
  start: number,
  end: number | null,
): Promise<SegmentRow[]> {
  const conn = await db();
  const sql =
    SEG_SQL +
    " WHERE s.end_timestamp IS NOT NULL AND s.start_timestamp >= ?" +
    (end == null ? "" : " AND s.start_timestamp < ?") +
    " ORDER BY s.start_timestamp DESC;";
  const rows = await conn.select<RawSeg[]>(
    sql,
    end == null ? [start] : [start, end],
  );
  return rows.map(mapSegRow);
}

export async function createSegment(input: {
  projectId: number;
  taskId: number | null;
  start: number;
  end: number;
  tags: string[];
}): Promise<number> {
  if (!(input.end > input.start)) {
    throw new Error("createSegment: end must be after start");
  }
  const conn = await db();
  const res = await conn.execute(
    "INSERT INTO segment (project_id, task_id, start_timestamp, end_timestamp) VALUES (?, ?, ?, ?);",
    [input.projectId, input.taskId, input.start, input.end],
  );
  if (res.lastInsertId == null) throw new Error("createSegment: no insert id");
  const id = res.lastInsertId;
  await setSegmentTags(id, input.tags);
  return id;
}

export async function getProjectTotals(
  start: number,
  end: number | null,
): Promise<ProjectTotal[]> {
  const conn = await db();
  const rows = await conn.select<Array<{ project_id: number; mins: number }>>(
    `SELECT s.project_id,
					SUM((s.end_timestamp - s.start_timestamp) / 60) AS mins
		 FROM segment s
		 WHERE s.end_timestamp IS NOT NULL
			 AND s.start_timestamp >= ?
			 ${end == null ? "" : "AND s.start_timestamp < ?"}
		 GROUP BY s.project_id;`,
    end == null ? [start] : [start, end],
  );
  return rows.map((r) => ({
    project_id: r.project_id,
    mins: r.mins == null ? 0 : Number(r.mins),
  }));
}

export async function listTasksForProject(projectId: number): Promise<Task[]> {
  const conn = await db();
  const rows = await conn.select<Task[]>(
    "SELECT id, project_id, name, created_at FROM task WHERE project_id = ? ORDER BY name, id;",
    [projectId],
  );
  return uniqueTasksByName(rows);
}

export async function createTask(
  projectId: number,
  name: string,
): Promise<number> {
  const conn = await db();
  const res = await conn.execute(
    "INSERT INTO task (project_id, name) VALUES (?, ?);",
    [projectId, name.trim()],
  );
  if (res.lastInsertId == null) throw new Error("createTask: no insert id");
  return res.lastInsertId;
}

export async function resolveOrCreateTask(
  projectId: number,
  taskText: string,
  tasks: Task[],
): Promise<number | null> {
  const trimmed = taskText.trim();
  if (!trimmed) return null;
  const existing = findTaskByName(tasks, trimmed);
  if (existing) return existing.id;
  return createTask(projectId, trimmed);
}

export async function listAllProjectTags(): Promise<string[]> {
  const conn = await db();
  const rows = await conn.select<Array<{ name: string }>>(
    `SELECT DISTINCT tag.name
		 FROM tag
		 JOIN project_tag ON project_tag.tag_id = tag.id
		 ORDER BY tag.name;`,
  );
  return rows.map((r) => r.name);
}

export async function listSegmentTagsForActiveProjects(): Promise<string[]> {
  const conn = await db();
  const rows = await conn.select<Array<{ name: string }>>(
    `SELECT DISTINCT tag.name
		 FROM tag
		 JOIN segment_tag ON segment_tag.tag_id = tag.id
		 JOIN segment ON segment.id = segment_tag.segment_id
		 JOIN project ON project.id = segment.project_id
		 WHERE project.archived_at IS NULL
		 ORDER BY tag.name;`,
  );
  return rows.map((r) => r.name);
}

export async function ensureTag(name: string): Promise<number> {
  const conn = await db();
  const norm = normalizeTag(name);
  const rows = await conn.select<Array<{ id: number }>>(
    "SELECT id FROM tag WHERE LOWER(name) = ? LIMIT 1;",
    [norm],
  );
  if (rows.length > 0) return rows[0].id;
  const res = await conn.execute("INSERT INTO tag (name) VALUES (?);", [norm]);
  if (res.lastInsertId == null) throw new Error("ensureTag: no insert id");
  return res.lastInsertId;
}

export async function setSegmentTags(
  segmentId: number,
  tagNames: string[],
): Promise<void> {
  const conn = await db();
  await conn.execute("DELETE FROM segment_tag WHERE segment_id = ?;", [
    segmentId,
  ]);
  for (const raw of tagNames) {
    const norm = normalizeTag(raw);
    if (!norm) continue;
    const tagId = await ensureTag(norm);
    await conn.execute(
      "INSERT OR IGNORE INTO segment_tag (segment_id, tag_id) VALUES (?, ?);",
      [segmentId, tagId],
    );
  }
}

export async function updateProject(
  id: number,
  input: { name: string; color: string },
): Promise<void> {
  const conn = await db();
  const res = await conn.execute(
    "UPDATE project SET name = ?, color = ? WHERE id = ?;",
    [input.name.trim(), input.color, id],
  );
  if (res.rowsAffected === 0) {
    throw new Error("Project not found.");
  }
}

export async function setProjectTags(
  projectId: number,
  tagNames: string[],
): Promise<void> {
  const conn = await db();
  await conn.execute("DELETE FROM project_tag WHERE project_id = ?;", [
    projectId,
  ]);
  for (const raw of tagNames) {
    const norm = normalizeTag(raw);
    if (!norm) continue;
    const tagId = await ensureTag(norm);
    await conn.execute(
      "INSERT OR IGNORE INTO project_tag (project_id, tag_id) VALUES (?, ?);",
      [projectId, tagId],
    );
  }
}

export async function listAllTagsWithCounts(): Promise<TagWithCounts[]> {
  const conn = await db();
  const rows = await conn.select<
    Array<{
      id: number;
      name: string;
      project_count: number;
      segment_count: number;
    }>
  >(
    `SELECT tag.id, tag.name,
		   COUNT(DISTINCT project_tag.project_id) AS project_count,
		   COUNT(DISTINCT segment_tag.segment_id) AS segment_count
		 FROM tag
		 LEFT JOIN project_tag ON project_tag.tag_id = tag.id
		 LEFT JOIN segment_tag ON segment_tag.tag_id = tag.id
		 GROUP BY tag.id
		 ORDER BY tag.name;`,
  );
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    project_count: Number(r.project_count),
    segment_count: Number(r.segment_count),
  }));
}

export async function findTagByName(name: string): Promise<number | null> {
  const conn = await db();
  const rows = await conn.select<Array<{ id: number }>>(
    "SELECT id FROM tag WHERE name = ? LIMIT 1;",
    [normalizeTag(name)],
  );
  return rows.length > 0 ? rows[0].id : null;
}

export async function renameTag(id: number, newName: string): Promise<void> {
  const conn = await db();
  const res = await conn.execute("UPDATE tag SET name = ? WHERE id = ?;", [
    normalizeTag(newName),
    id,
  ]);
  if (res.rowsAffected === 0) {
    throw new Error("Tag not found.");
  }
}

export async function mergeTags(
  sourceId: number,
  targetId: number,
): Promise<void> {
  if (sourceId === targetId) return;
  const conn = await db();
  await conn.execute(
    "INSERT OR IGNORE INTO segment_tag (segment_id, tag_id) SELECT segment_id, ? FROM segment_tag WHERE tag_id = ?;",
    [targetId, sourceId],
  );
  await conn.execute(
    "INSERT OR IGNORE INTO project_tag (project_id, tag_id) SELECT project_id, ? FROM project_tag WHERE tag_id = ?;",
    [targetId, sourceId],
  );
  await conn.execute("DELETE FROM tag WHERE id = ?;", [sourceId]);
}

export async function deleteTag(id: number): Promise<void> {
  const conn = await db();
  await conn.execute("DELETE FROM tag WHERE id = ?;", [id]);
}
