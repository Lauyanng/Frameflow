// 属性 · 字幕：逐句编辑、合并/拆分、统一样式、导出 SRT。
import React, { useMemo, useState } from 'react';
import useStore from '../../store.js';
import { Button, Icon, fmtTime } from '../../components/ui.jsx';
import { InspSection, CAPTIONS, runOp, T_NONE } from './InspCommon.jsx';
import { TextStyle } from './InspTextAudio.jsx';
import { isCaptionText } from '../../../engine/model.js';

// 语音识别的字幕和初剪按镜头文案生成的字幕都算字幕（与引擎的 clearCaptions / updateCaptionStyle 一致）
const isCaption = isCaptionText;
const srtTime = (s) => {
  const ms = Math.max(0, Math.round(s * 1000));
  const p = (n, w = 2) => String(n).padStart(w, '0');
  return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)},${p(ms % 1000, 3)}`;
};
export function localSrt(texts) {
  return texts.map((t, i) => `${i + 1}\n${srtTime(t.start)} --> ${srtTime(t.start + t.duration)}\n${t.text}\n`).join('\n');
}

export default function CaptionPanel({ focusId, active = true }) {
  const project = useStore((s) => s.project);
  const activeCapId = useStore((s) => {
    if (!active || !s.project) return null;
    const t = s.playhead;
    const list = s.project.tracks.text || [];
    for (let i = 0; i < list.length; i += 1) {
      const c = list[i];
      if (isCaption(c) && t >= c.start && t < c.start + c.duration) return c.id;
    }
    return null;
  });
  const caps = useMemo(() => (project.tracks.text || []).filter(isCaption).sort((a, b) => a.start - b.start), [project.tracks.text]);
  const first = caps.find((c) => c.id === focusId) || caps[0];
  const st = () => useStore.getState();
  const upd = (c, patch, label) => runOp({ type: 'updateText', target: T_NONE, textId: c.id, text: patch }, label, { mergeKey: 'cap:' + c.id });
  const merge = (i) => {
    const a = caps[i]; const b = caps[i + 1]; if (!a || !b) return;
    st().commit((p) => ({
      ...p,
      tracks: {
        ...p.tracks,
        text: p.tracks.text.filter((t) => t.id !== b.id).map((t) => (t.id === a.id ? { ...t, text: `${a.text}${a.text && b.text ? ' ' : ''}${b.text}`, duration: Math.max(0.3, b.start + b.duration - a.start) } : t)),
      },
    }), '合并字幕');
  };
  const split = (c) => {
    const s = String(c.text || '');
    const at = Math.max(1, Math.round(s.length / 2));
    const ph = st().playhead;
    const local = ph > c.start + 0.2 && ph < c.start + c.duration - 0.2 ? ph - c.start : c.duration / 2;
    const id2 = `${c.id}_b${Date.now().toString(36).slice(-4)}`;
    st().commit((p) => {
      const out = [];
      for (const t of p.tracks.text) {
        if (t.id !== c.id) { out.push(t); continue; }
        out.push({ ...t, text: s.slice(0, at).trim(), duration: local });
        out.push({ ...t, id: id2, text: s.slice(at).trim(), start: t.start + local, duration: t.duration - local });
      }
      return { ...p, tracks: { ...p.tracks, text: out } };
    }, '拆分字幕');
  };
  const remove = (c) => st().commit([{ type: 'removeText', target: T_NONE, textId: c.id }], '删除字幕');
  const clearAll = () => runOp({ type: 'clearCaptions' }, '清空字幕', { fallback: (p) => ({ ...p, tracks: { ...p.tracks, text: p.tracks.text.filter((t) => !isCaption(t)) } }) });

  const exportSrt = () => {
    if (!caps.length) return;
    const body = typeof CAPTIONS.textsToSrt === 'function' ? CAPTIONS.textsToSrt(caps) : localSrt(caps);
    const blob = new Blob(['﻿' + body], { type: 'application/x-subrip;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${(project.name || '字幕').replace(/[\\/:*?"<>|]/g, '_')}.srt`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    st().toast('字幕已导出为 SRT', 'ok');
  };

  /** 统一样式：改第一句的样式时同步到所有字幕 */
  const StyleAll = first ? <UnifiedStyle sample={first} /> : null;

  return (
    <div className="insp">
      <div className="insp-head">
        <div className="insp-head-icon text"><Icon name="text" size={18} /></div>
        <div className="grow" style={{ minWidth: 0 }}>
          <div className="insp-head-title">字幕</div>
          <div className="xs muted">{caps.length ? `${caps.length} 句` : '暂无字幕'}</div>
        </div>
        {caps.length > 0 && <Button size="sm" variant="ghost" icon="download" title="导出 SRT 字幕文件" onClick={exportSrt} />}
      </div>

      {caps.length > 0 && (
        <InspSection id="cap-list" title="逐句编辑" icon="list" badge={`${caps.length} 句`}
          actions={<Button size="sm" variant="ghost" onClick={clearAll}>清空</Button>}>
          <ol className="cap-list">
            {caps.map((c, i) => {
              const on = activeCapId === c.id;
              return (
                <li key={c.id} className={'cap-item' + (on ? ' on' : '')}>
                  <button type="button" className="cap-time mono" title="跳到这句" onClick={() => { st().setPlayhead(c.start); st().selectText && st().selectText(c.id); }}>
                    {fmtTime(c.start, false)}
                  </button>
                  <CapText cap={c} onCommit={(text) => upd(c, { text }, '修改字幕')} />
                  <span className="cap-ops">
                    <button type="button" title="拆分（在播放头或中间）" onClick={() => split(c)}><Icon name="scissors" size={12} /></button>
                    {i < caps.length - 1 && <button type="button" title="与下一句合并" onClick={() => merge(i)}><Icon name="plus" size={12} /></button>}
                    <button type="button" title="删除" onClick={() => remove(c)}><Icon name="close" size={12} /></button>
                  </span>
                  <span className="cap-dur mono">{c.duration.toFixed(1)}s</span>
                </li>
              );
            })}
          </ol>
        </InspSection>
      )}
      {StyleAll}
    </div>
  );
}

function CapText({ cap, onCommit }) {
  const [v, setV] = useState(cap.text || '');
  const [focus, setFocus] = useState(false);
  React.useEffect(() => { if (!focus) setV(cap.text || ''); }, [cap.text, focus]);
  return (
    <input className="cap-text" value={v} onFocus={() => setFocus(true)} onChange={(e) => setV(e.target.value)}
      onBlur={() => { setFocus(false); if (v !== cap.text) onCommit(v); }}
      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { setV(cap.text || ''); e.currentTarget.blur(); } }} />
  );
}

/** 统一样式：样式控件直接走 updateCaptionStyle，对全部字幕生效 */
function UnifiedStyle({ sample }) {
  const makeSet = React.useCallback((patch) => ({
    ops: [{ type: 'updateCaptionStyle', patch }],
    fb: (p) => ({ ...p, tracks: { ...p.tracks, text: p.tracks.text.map((t) => (isCaption(t) ? { ...t, ...patch } : t)) } }),
  }), []);
  return (
    <div className="cap-style">
      <div className="insp-subtitle">统一样式</div>
      <TextStyle text={sample} compact makeSet={makeSet} />
    </div>
  );
}