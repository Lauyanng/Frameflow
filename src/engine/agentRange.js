import { itemsInRange, layoutVideo, projectDuration } from './timeline.js';

export function snapshotAgentRange(project, range, layout = layoutVideo(project)) {
  if (!project || !range || !Number.isFinite(range.start) || !Number.isFinite(range.end)) return null;
  const start = Math.max(0, range.start);
  const end = Math.min(projectDuration(project, layout), range.end);
  if (end - start < 0.001) return null;
  const clips = itemsInRange(layout, start, end);
  return {
    start,
    end,
    clipIds: clips.map(({ clip }) => clip.id),
    key: JSON.stringify(clips.map(({ clip, start: from, end: to }) => [clip.id, from, to])),
  };
}

export function activeAgentRange(project, saved, layout) {
  if (!saved) return null;
  const current = snapshotAgentRange(project, saved, layout);
  return current && current.key === saved.key && current.start === saved.start && current.end === saved.end ? current : null;
}
