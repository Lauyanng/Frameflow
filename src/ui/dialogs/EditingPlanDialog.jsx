import React, { useState } from 'react';
import { Button, Modal } from '../components/ui.jsx';
import api from '../api.js';
import useStore from '../store.js';
import { assembleEditingPlan, isPlanAsset, saveEditingPlan } from '../../engine/editingPlan.js';
import { createShot, LIMITS } from '../../engine/model.js';

const readPlan = (project) => ({
  script: project.brief?.script || '',
  referenceSummary: project.brief?.referenceSummary || '',
  shots: project.storyboard,
});
const fingerprint = (project) => JSON.stringify(readPlan(project));
const numberOrNull = (value) => value === '' ? null : Number(value);

export default function EditingPlanDialog({ onClose }) {
  const project = useStore((state) => state.project);
  const filePath = useStore((state) => state.liveWatch.filePath);
  const [draft, setDraft] = useState(null);
  const [base, setBase] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const plan = draft || readPlan(project);
  const assets = Object.values(project.assets).filter(isPlanAsset);
  const changedOutside = draft && base !== fingerprint(project);

  const update = (patch) => {
    if (!draft) setBase(fingerprint(project));
    setDraft({ ...plan, ...patch });
    setConfirm(false);
    setError('');
  };
  const updateShot = (index, patch) => update({
    shots: plan.shots.map((shot, i) => i === index ? { ...shot, ...patch } : shot),
  });
  const moveShot = (from, to) => {
    const shots = [...plan.shots];
    const [shot] = shots.splice(from, 1);
    shots.splice(to, 0, shot);
    update({ shots });
  };

  async function copyPrompt() {
    if (!filePath) return;
    const store = useStore.getState();
    if (draft) {
      setError('请先保存方案，再把工程交给 Agent。');
      return;
    }
    try {
      await store.saveNow();
      if (useStore.getState().saveState === 'error') throw new Error('工程未能保存');
      await navigator.clipboard.writeText(
        '$frameflow 请先读取此工程：' + filePath
        + '\n结合素材、创作意图和可选的参考拆片结果，与我确认脚本和分镜。'
        + '\n用 setEditingPlan 保存定稿，填写每镜的素材 ID、源起止时间、字幕和旁白。'
        + '先让我在 Cine 的「脚本与分镜」里查看和确认。',
      );
      store.toast('已复制 Agent 指令', 'ok');
    } catch (cause) { setError(cause.message); }
  }

  async function analyzeReference() {
    const sourcePlan = fingerprint(project);
    setBusy(true);
    setError('');
    try {
      const files = await api.call('dialog:openFiles', {
        title: '选择参考视频', multi: false,
        filters: [{ name: '视频', extensions: ['mp4', 'mov', 'mkv', 'webm', 'avi', 'm4v'] }],
      });
      if (!files?.length) return;
      const result = await api.job('analysis:start', { path: files[0], useAI: false });
      const shots = result.shots || [];
      const seconds = shots.reduce((sum, shot) => sum + Math.max(0, shot.end - shot.start), 0);
      const timing = shots.slice(0, 100).map(shot => shot.start.toFixed(2) + '–' + shot.end.toFixed(2) + 's').join('，');
      if (!draft) setBase(sourcePlan);
      setDraft({ ...plan, referenceSummary: result.title + ' · ' + shots.length + ' 镜'
        + (shots.length ? ' · 平均 ' + (seconds / shots.length).toFixed(1) + ' 秒/镜\n' + timing : '') });
      setConfirm(false);
    } catch (cause) { setError(cause.message); }
    finally { setBusy(false); }
  }

  function save(assemble) {
    const store = useStore.getState();
    if (changedOutside || !store.project || store.project.id !== project.id) return;
    try {
      const next = saveEditingPlan(store.project, plan);
      if (assemble && store.project.tracks.video.length && !confirm) {
        assembleEditingPlan(next);
        setConfirm(true);
        return;
      }
      const result = store.commit(() => assemble ? assembleEditingPlan(next) : next, assemble ? '按分镜组装初剪' : '保存脚本与分镜');
      if (!result.ok) throw new Error(result.errors.join('；'));
      if (assemble) store.setPlayhead(0);
      store.toast(assemble ? '已组装初剪，可在时间线上继续调整' : '已保存脚本与分镜', 'ok');
      onClose();
    } catch (cause) { setError(cause.message); }
  }

  return <Modal title="脚本与分镜" wide className="editing-plan" onClose={busy ? undefined : onClose} footer={
    <>
      <Button variant="ghost" disabled={!filePath || busy || !!draft} onClick={copyPrompt}>复制 Agent 指令</Button>
      <span className="grow" />
      <Button disabled={busy || changedOutside} onClick={() => save(false)}>保存方案</Button>
      <Button variant="primary" disabled={busy || changedOutside || !plan.shots.length} onClick={() => save(true)}>
        {confirm ? '确认替换主视频轨' : '确认并组装初剪'}
      </Button>
    </>
  }>
    <fieldset className="ep-fields" disabled={busy}>
      <label className="ep-field"><span>创作意图 / 脚本</span>
        <textarea rows={4} value={plan.script} onChange={(event) => update({ script: event.target.value })}
          placeholder="写下成片目标、叙事顺序或旁白稿" />
      </label>
      <div className="row ep-reference">
        <Button size="sm" icon="film" onClick={analyzeReference}>{busy ? '正在检测切镜…' : '拆片参考视频（可选）'}</Button>
        {plan.referenceSummary && <Button size="sm" variant="ghost" onClick={() => update({ referenceSummary: '' })}>移除参考</Button>}
      </div>
      {plan.referenceSummary && <details className="ep-reference-note">
        <summary>{plan.referenceSummary.split('\n')[0]}</summary>
        <p>{plan.referenceSummary.split('\n').slice(1).join('\n')}</p>
      </details>}
      <div className="row ep-heading"><strong>分镜</strong><span className="grow" />
        <Button size="sm" icon="plus" disabled={plan.shots.length >= LIMITS.maxClips}
          onClick={() => update({ shots: [...plan.shots, createShot({ title: '镜头 ' + (plan.shots.length + 1) })] })}>添加分镜</Button>
      </div>
      {!plan.shots.length && <p className="muted">添加分镜，或让外部 Agent 把商量好的方案写入工程。</p>}
      {plan.shots.map((shot, index) => <section className="ep-shot" key={shot.id}>
        <div className="ep-shot-head">
          <span className="muted mono">{index + 1}</span>
          <input aria-label={'第 ' + (index + 1) + ' 镜标题'} value={shot.title} onChange={(event) => updateShot(index, { title: event.target.value })} />
          <Button size="sm" variant="ghost" disabled={index === 0} onClick={() => moveShot(index, index - 1)}>上移</Button>
          <Button size="sm" variant="ghost" disabled={index === plan.shots.length - 1} onClick={() => moveShot(index, index + 1)}>下移</Button>
          <Button size="sm" variant="ghost" onClick={() => update({ shots: plan.shots.filter((_, i) => i !== index) })}>删除</Button>
        </div>
        <div className="ep-source">
          <label className="ep-field"><span>素材</span>
            <select value={shot.assetId || ''} onChange={(event) => updateShot(index, { assetId: event.target.value || null, sourceIn: 0, sourceOut: null })}>
              <option value="">待选择</option>
              {shot.assetId && !assets.some(asset => asset.id === shot.assetId) && <option value={shot.assetId}>素材不可用</option>}
              {assets.map(asset => <option key={asset.id} value={asset.id}>{asset.name}{asset.kind === 'video' ? ' · ' + asset.duration + 's' : ''}</option>)}
            </select>
          </label>
          <label className="ep-field"><span>入点（秒）</span>
            <input type="number" min="0" step="0.01" value={shot.sourceIn ?? 0} onChange={(event) => updateShot(index, { sourceIn: numberOrNull(event.target.value) })} />
          </label>
          <label className="ep-field"><span>出点（秒）</span>
            <input type="number" min="0" step="0.01" placeholder={'默认 ' + shot.duration + ' 秒'} value={shot.sourceOut ?? ''} onChange={(event) => updateShot(index, { sourceOut: numberOrNull(event.target.value) })} />
          </label>
        </div>
        <label className="ep-field"><span>画面说明</span>
          <input value={shot.action || ''} onChange={(event) => updateShot(index, { action: event.target.value })} />
        </label>
        <div className="ep-copy">
          <label className="ep-field"><span>字幕</span>
            <input value={shot.caption || ''} onChange={(event) => updateShot(index, { caption: event.target.value })} />
          </label>
          <label className="ep-field"><span>旁白稿</span>
            <input value={shot.voiceover || ''} onChange={(event) => updateShot(index, { voiceover: event.target.value })} />
          </label>
        </div>
      </section>)}
    </fieldset>
    {confirm && <p className="ep-notice" role="status">组装会替换现有主视频轨和分镜字幕，保留其他轨道。完成后可撤销。</p>}
    {error && <p className="ep-notice" role="alert">{error}</p>}
    {changedOutside && <div className="row ep-notice" role="status">工程里的方案已被更新。
      <Button size="sm" onClick={() => { setDraft(null); setConfirm(false); setError(''); }}>载入工程里的方案</Button>
    </div>}
  </Modal>;
}
