export type Project = {
  id: number;
  name: string;
  color: string;
  tags: string[];
  archived_at: number | null;
  created_at: number;
};

export type Task = {
  id: number;
  project_id: number;
  name: string;
  created_at: number;
};

export type SegmentRow = {
  id: number;
  project_id: number;
  task_id: number | null;
  start_timestamp: number;
  end_timestamp: number;
  project_name: string;
  project_color: string;
  task_name: string | null;
  tags: string[];
};

export type OpenSegment = {
  id: number;
  project_id: number;
  task_id: number | null;
  start_timestamp: number;
  project_name: string;
  project_color: string;
  task_name: string | null;
  tags: string[];
};

export type ProjectTotal = {
  project_id: number;
  mins: number;
};

export type UpdateSegmentInput = {
  projectId: number;
  taskId: number | null;
  start: number;
  end: number;
  tags: string[];
};

export type TagWithCounts = {
  id: number;
  name: string;
  project_count: number;
  segment_count: number;
};
