import test from 'node:test';
import assert from 'node:assert/strict';
import { createAsset, createProject, normalizeProject } from '../src/engine/model.js';
import { applyOps } from '../src/engine/ops.js';
import { assembleEditingPlan } from '../src/engine/editingPlan.js';

test('Agent plan preserves agreed text and assembles exact source ranges only on confirmation', () => {
  const project = createProject();
  const video = createAsset({ kind: 'video', duration: 12 });
  project.assets[video.id] = video;
  const draft = applyOps(project, [{
    type: 'setEditingPlan', script: 'Opening\nSecond line', shots: [
      { title: '开场', assetId: video.id, sourceIn: 2, sourceOut: 5, caption: '开始', voiceover: '第一段' },
      { title: '收尾', assetId: video.id, sourceIn: 8, sourceOut: 11 },
    ],
  }]);
  assert.equal(draft.ok, true, draft.errors?.join(', '));
  assert.equal(draft.project.tracks.video.length, 0);
  const saved = normalizeProject(draft.project);
  assert.equal(saved.brief.script, 'Opening\nSecond line');
  assert.equal(saved.storyboard[0].voiceover, '第一段');
  const timeline = assembleEditingPlan(saved);
  assert.deepEqual(timeline.tracks.video.map((clip) => [clip.in, clip.out]), [[2, 5], [8, 11]]);
  assert.equal(timeline.tracks.text[0].text, '开始');
  assert.equal(timeline.tracks.video[0].shotId, saved.storyboard[0].id);
});

test('Invalid ranges and incomplete plans leave the timeline untouched', () => {
  const project = createProject();
  const bad = applyOps(project, [{ type: 'setEditingPlan', shots: [{ title: '坏范围', sourceIn: 8, sourceOut: 2 }] }]);
  assert.equal(bad.ok, false);
  assert.equal(bad.project, project);
  const good = applyOps(project, [{ type: 'setEditingPlan', shots: [{ title: '未拍' }] }]);
  assert.equal(good.ok, true);
  assert.throws(() => assembleEditingPlan(good.project), /选择素材/);
});
