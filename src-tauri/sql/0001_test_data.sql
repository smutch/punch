-- Test data for development. Uses unixepoch('now', ...) so data is always recent.

INSERT INTO project (id, name, created_at) VALUES
  (1, 'Acme Website Redesign', unixepoch('now', '-30 days')),
  (2, 'Mobile App',            unixepoch('now', '-20 days')),
  (3, 'Internal Tools',         unixepoch('now', '-15 days'));

INSERT INTO task (id, project_id, name, created_at) VALUES
  (1, 1, 'Homepage hero',     unixepoch('now', '-10 days')),
  (2, 1, 'Pricing page',      unixepoch('now', '-8 days')),
  (3, 2, 'Login flow',        unixepoch('now', '-7 days')),
  (4, 3, 'Dashboard charts',  unixepoch('now', '-5 days'));

INSERT INTO tag (id, name, created_at) VALUES
  (1, 'billable',   unixepoch('now', '-30 days')),
  (2, 'research',   unixepoch('now', '-30 days')),
  (3, 'bug-fix',    unixepoch('now', '-30 days')),
  (4, 'meeting',    unixepoch('now', '-30 days'));

INSERT INTO project_tag (project_id, tag_id) VALUES
  (1, 1),
  (2, 1),
  (3, 2);

INSERT INTO segment (id, project_id, task_id, start_timestamp, end_timestamp) VALUES
  -- Yesterday
  (1, 1, 1, unixepoch('now', '-1 day', 'start of day', '+9 hours'),  unixepoch('now', '-1 day', 'start of day', '+10 hours', '+30 minutes')),
  (2, 1, 2, unixepoch('now', '-1 day', 'start of day', '+11 hours'), unixepoch('now', '-1 day', 'start of day', '+12 hours', '+15 minutes')),
  (3, 3, 4, unixepoch('now', '-1 day', 'start of day', '+14 hours'), unixepoch('now', '-1 day', 'start of day', '+15 hours')),
  -- 2 days ago
  (4, 2, 3, unixepoch('now', '-2 days', 'start of day', '+9 hours'),  unixepoch('now', '-2 days', 'start of day', '+12 hours')),
  (5, 1, 1, unixepoch('now', '-2 days', 'start of day', '+14 hours'), unixepoch('now', '-2 days', 'start of day', '+16 hours', '+45 minutes')),
  -- 3 days ago
  (6, 3, NULL, unixepoch('now', '-3 days', 'start of day', '+10 hours'), unixepoch('now', '-3 days', 'start of day', '+11 hours')),
  (7, 2, 3, unixepoch('now', '-3 days', 'start of day', '+13 hours'), unixepoch('now', '-3 days', 'start of day', '+14 hours', '+30 minutes')),
  -- 5 days ago (open segment, no end)
  (8, 1, 2, unixepoch('now', '-5 days', 'start of day', '+9 hours'), NULL);

INSERT INTO segment_tag (segment_id, tag_id) VALUES
  (1, 1),
  (1, 4),
  (2, 1),
  (3, 2),
  (3, 4),
  (4, 1),
  (4, 3),
  (5, 1),
  (6, 2),
  (7, 1),
  (7, 3);
