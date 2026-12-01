// 底部状态栏（24px）：后台任务（点击弹出 JobsTray） · Live Watch 实时协作 · 工程时长/画幅/帧率。
import React, { useEffect, useMemo, useRef, useState } from 'react';
import useStore from '../store.js';
import api from '../api.js';
import { useLocale, useT } from '../i18n.js';
import { Icon, fmtTime } from './ui.jsx';
import JobsTray, { isRunning } from './JobsTray.jsx';
import { layoutVideo, projectDuration } from '../../engine/timeline.js';

function fmtClock(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '';
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
}

async function copyTextToClipboard(text) {
  if (!text) return false;
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {}
  try {
    if (typeof document !== 'undefined' && document.body) {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return !!ok;
    }
  } catch {}
  return false;
}

function JobsButton() {
  const jobs = useStore((s) => s.jobs);
  const open = useStore((s) => s.jobsOpen);
  const setJobsOpen = useStore((s) => s.setJobsOpen);
  const t = useT();
  const ref = useRef(null);
  const list = Object.values(jobs || {}).filter(Boolean);
  const running = list.filter(isRunning);
  const failed = list.filter((j) => j.status === 'error').length;
  const avg = running.length ? running.reduce((s, j) => s + (Number.isFinite(j.progress) ? j.progress : 0), 0) / running.length : 0;
  let text = t('status.noJobs');
  if (running.length) text = `${t('status.jobsRunning', { count: running.length })}${avg > 0 ? ` · ${Math.round(avg * 100)}%` : ''}`;
  else if (failed) text = t('status.jobsFailed', { count: failed });
  else if (list.length) text = t('status.jobsDone');
  return (
    <div className="sb-jobs-wrap">
      <button type="button" ref={ref} className={'sb-item sb-jobs' + (open ? ' open' : '') + (running.length ? ' busy' : '') + (failed ? ' failed' : '')} onClick={() => setJobsOpen(!open)} title={t('status.viewJobs')}>
        {running.length ? <span className="spinner sb-spin" /> : <Icon name={failed ? 'alert' : 'clock'} size={12} />}
        <span>{text}</span>
        <Icon name="chevronUp" size={11} />
      </button>
      <JobsTray anchorRef={ref} />
    </div>
  );
}

function LiveWatchStatus() {
  const liveWatch = useStore((s) => s.liveWatch);
  const toast = useStore((s) => s.toast);
  const t = useT();
  const locale = useLocale();
  const isEn = locale === 'en-US';
  const L = (zh, en) => (isEn ? en : zh);
  if (!liveWatch || !liveWatch.active) return null;

  const syncTime = fmtClock(liveWatch.lastSyncAt);
  const agentTag = liveWatch.lastAgent ? (isEn ? ` (${liveWatch.lastAgent})` : `（${liveWatch.lastAgent}）`) : '';
  const tooltipLines = [
    L('Live Watch 实时监听中', t('status.liveWatchActive')),
    liveWatch.filePath
      ? L(`监听路径：${liveWatch.filePath}`, `Watching: ${liveWatch.filePath}`)
      : L('等待工程路径', 'Waiting for project path'),
    syncTime
      ? L(`最近外部 Agent 同步：${syncTime}${agentTag}`, `Last external agent sync: ${syncTime}${agentTag}`)
      : L('尚未收到外部 Agent 同步', 'No external agent sync yet'),
    L(
      '点击复制工程路径，可直接粘贴到 Claude Code / Antigravity / Codex 实时协作',
      'Click to copy project path for live collaboration in Claude Code / Antigravity / Codex',
    ),
  ];

  const handleCopy = async () => {
    if (!liveWatch.filePath) {
      toast(L('当前没有可复制的监听工程路径', 'No watched project path available to copy'), 'warn', 2200, { key: 'live-watch-copy' });
      return;
    }
    const ok = await copyTextToClipboard(liveWatch.filePath);
    if (ok) {
      toast(
        L(
          '已复制工程路径，可直接粘贴到 Claude Code / Antigravity / Codex 实时协作',
          'Project path copied — paste it into Claude Code / Antigravity / Codex for live collaboration',
        ),
        'ok',
        2800,
        { key: 'live-watch-copy' },
      );
    } else {
      toast(
        L('复制工程路径失败，请手动查看提示路径', 'Failed to copy project path — hover to view it manually'),
        'warn',
        2600,
        { key: 'live-watch-copy' },
      );
    }
  };

  return (
    <>
      <style>{`
        @keyframes sb-live-pulse {
          0%, 100% { opacity: 1; box-shadow: 0 0 0 0 rgba(76, 195, 138, 0.55); }
          50% { opacity: 0.72; box-shadow: 0 0 0 3px var(--ok-soft); }
        }
        @media (prefers-reduced-motion: reduce) {
          .sb-live-dot { animation: none !important; }
        }
      `}</style>
      <span className="sb-sep" />
      <button
        type="button"
        className="sb-item sb-live"
        title={tooltipLines.join('\n')}
        onClick={handleCopy}
        style={{
          height: 18,
          padding: '0 7px',
          borderRadius: 999,
          background: 'var(--ok-soft)',
          border: 0,
          boxShadow: 'inset 0 1px 0 rgba(76, 195, 138, 0.25)',
          color: 'var(--ok)',
          fontWeight: 600,
          gap: 5,
        }}
      >
        <span
          className="sb-dot sb-live-dot"
          style={{
            background: 'var(--ok)',
            animation: 'sb-live-pulse 2s ease-in-out infinite',
          }}
        />
        <span>Live Watch</span>
      </button>
    </>
  );
}

function AgentActivity({ filePath }) {
  const t = useT();
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!filePath || !api.available) return;
    let disposed = false;
    let timer;
    const poll = async () => {
      const status = await api.call('project:agentStatus').catch(() => null);
      if (disposed) return;
      setMessage(status?.filePath === filePath ? status.message : '');
      timer = setTimeout(poll, 750);
    };
    poll();
    return () => { disposed = true; clearTimeout(timer); };
  }, [filePath]);

  const label = message || t('status.agentWaiting');
  return (
    <div className={'sb-agent' + (message ? ' active' : '')} title={label}>
      <span className="sb-dot" aria-hidden="true" />
      <span className="ellipsis">{label}</span>
    </div>
  );
}

function ProjectFacts() {
  const project = useStore((s) => s.project);
  const t = useT();
  const locale = useLocale();
  const isEn = locale === 'en-US';
  const info = useMemo(() => {
    if (!project) return null;
    let dur = 0;
    try { dur = projectDuration(project, layoutVideo(project)) || 0; } catch { dur = 0; }
    const st = project.settings || {};
    return { dur, aspect: st.aspect || '16:9', size: st.width && st.height ? `${st.width}×${st.height}` : '', fps: st.fps || 30, clips: (project.tracks && project.tracks.video && project.tracks.video.length) || 0 };
  }, [project]);
  if (!info) return null;
  const clipText = isEn && info.clips === 1 ? '1 clip' : t('status.clipCount', { count: info.clips });
  return (
    <div className="sb-facts">
      <span className="sb-item static" title={t('status.totalDurationTitle')}><Icon name="clock" size={12} />{t('status.totalDuration', { time: fmtTime(info.dur) })}</span>
      <span className="sb-item static" title={t('status.clipCountTitle')}><Icon name="film" size={12} />{clipText}</span>
      <span className="sb-item static" title={t('status.projectSpecsTitle')}>{info.aspect}{info.size ? ` · ${info.size}` : ''} · {info.fps}fps</span>
    </div>
  );
}

export default function StatusBar() {
  const version = useStore((s) => (s.appInfo && s.appInfo.version) || '');
  const filePath = useStore((s) => s.liveWatch.filePath);
  return (
    <footer className="statusbar" role="status">
      <div className="sb-side"><JobsButton /><LiveWatchStatus /></div>
      <AgentActivity key={filePath || ''} filePath={filePath} />
      <div className="sb-side sb-side-end">
        <ProjectFacts />
        {version && <span className="sb-item static sb-ver">v{version}</span>}
      </div>
    </footer>
  );
}
