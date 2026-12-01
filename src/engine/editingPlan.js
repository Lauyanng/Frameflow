import { createClip, createShot, LIMITS } from './model.js';
import { shotCaptionTexts } from './firstcut.js';
import { trackFlags } from './timeline.js';

export function isPlanAsset(asset) {
  return !!asset && !asset.missing && ['video', 'image', 'generated-image'].includes(asset.kind);
}

function checkRange(shot, asset) {
  const start = shot.sourceIn ?? 0;
  const end = shot.sourceOut;
  if (!Number.isFinite(start) || start < 0 || (asset?.kind !== 'video' && asset && start !== 0)
    || (end != null && (!Number.isFinite(end) || end - start < LIMITS.minClip))) {
    throw new Error('素材时间范围无效');
  }
  if (asset?.kind === 'video' && (start >= asset.duration || (end != null && end > asset.duration))) {
    throw new Error('素材时间范围超出视频时长');
  }
}

export function saveEditingPlan(project, { script, shots, referenceSummary }) {
  if (!Array.isArray(shots) || shots.length > LIMITS.maxClips) throw new Error('分镜数量超出限制或格式无效');
  const existing = new Map(project.storyboard.map(shot => [shot.id, shot]));
  const used = new Set();
  const storyboard = shots.map((shot, i) => {
    if (!shot || typeof shot !== 'object' || typeof shot.title !== 'string' || !shot.title.trim()) throw new Error('每个分镜都需要标题');
    const previous = existing.get(shot.id);
    if (previous && used.has(previous.id)) throw new Error('分镜 ID 重复');
    if (previous) used.add(previous.id);
    const assetId = shot.assetId || null;
    const asset = assetId ? project.assets[assetId] : null;
    if (assetId && !isPlanAsset(asset)) throw new Error('分镜素材未导入或不可用');
    checkRange(shot, asset);
    return createShot({
      ...previous, index: i + 1, title: shot.title, action: String(shot.action ?? ''),
      caption: String(shot.caption ?? ''), voiceover: String(shot.voiceover ?? ''),
      duration: Number.isFinite(shot.duration) && shot.duration >= LIMITS.minClip ? shot.duration : 4,
      assetId, sourceIn: shot.sourceIn ?? 0, sourceOut: shot.sourceOut ?? null,
    });
  });
  return {
    ...project,
    brief: {
      ...project.brief,
      script: script === undefined ? project.brief?.script ?? '' : String(script),
      referenceSummary: referenceSummary === undefined ? project.brief?.referenceSummary ?? '' : String(referenceSummary),
    },
    storyboard,
  };
}

export function assembleEditingPlan(project) {
  if (!project.storyboard.length) throw new Error('请先添加分镜');
  if (trackFlags(project, 'video').locked || project.tracks.video.some(clip => clip.locked)) throw new Error('请先解锁主视频轨和锁定的片段');
  const video = project.storyboard.map((shot, i) => {
    const asset = project.assets[shot.assetId];
    if (!isPlanAsset(asset)) throw new Error('请为第 ' + (i + 1) + ' 镜选择素材');
    checkRange(shot, asset);
    const start = shot.sourceIn ?? 0;
    const end = shot.sourceOut ?? (asset.kind === 'video' ? Math.min(asset.duration, start + shot.duration) : shot.duration);
    if (!Number.isFinite(end) || end - start < LIMITS.minClip) throw new Error('第 ' + (i + 1) + ' 镜素材时长不足');
    return createClip(asset, {
      in: start, out: end, label: shot.title, notes: shot.action, shotId: shot.id,
      caption: { text: shot.caption, style: 'subtitle', position: 'bottom' },
    });
  });
  if (video.reduce((sum, clip) => sum + clip.out - clip.in, 0) > LIMITS.maxDuration) throw new Error('初剪超过工程时长限制');
  const oldCaptions = project.tracks.text.some(clip => clip.source === 'shot-caption');
  const captions = shotCaptionTexts({ ...project, tracks: { ...project.tracks, video, text: [] } });
  if ((oldCaptions || captions.length) && trackFlags(project, 'text').locked) throw new Error('请先解锁文字轨');
  if (project.tracks.text.some(clip => clip.locked && clip.source === 'shot-caption')) throw new Error('请先解锁分镜字幕');
  return {
    ...project, timeline: { ...project.timeline, captionsMigrated: true },
    tracks: { ...project.tracks, video, text: [...project.tracks.text.filter(clip => clip.source !== 'shot-caption'), ...captions] },
  };
}
