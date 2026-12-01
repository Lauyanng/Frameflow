// Start Page: local media import, project opening, and recent projects.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import useStore from '../store.js';
import api from '../api.js';
import { t, useLocale, useT } from '../i18n.js';
import { Icon, Button, Modal, Spinner, fmtTime } from './ui.jsx';
import { Logo, LocaleToggle } from './TopBar.jsx';
import { createSampleProject } from '../../engine/sample.js';
import { buildFirstCut } from '../../engine/firstcut.js';

export function relativeTime(iso, localeOverride = null) {
  const ts = new Date(iso).getTime();
  if (!Number.isFinite(ts)) return '';
  const diff = Date.now() - ts;
  const min = Math.floor(diff / 60000);
  if (min < 1) return t('start.time.justNow', null, localeOverride);
  if (min < 60) return t('start.time.minsAgo', { n: min }, localeOverride);
  const hour = Math.floor(min / 60);
  if (hour < 24) return t('start.time.hoursAgo', { n: hour }, localeOverride);
  const day = Math.floor(hour / 24);
  if (day === 1) return t('start.time.yesterday', null, localeOverride);
  if (day < 7) return t('start.time.daysAgo', { n: day }, localeOverride);
  if (day < 30) return t('start.time.weeksAgo', { n: Math.floor(day / 7) }, localeOverride);
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function safeFileName(name, fallback) {
  return String(name || fallback).replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').replace(/[. ]+$/, '').slice(0, 80) || fallback;
}

// ---------------------------------------------------------------------------
function ContextMenu({ x, y, items, onClose }) {
  const ref = useRef(null);
  const [pos, setPos] = useState({ left: x, top: y });

  useEffect(() => {
    const el = ref.current;
    if (el) {
      const r = el.getBoundingClientRect();
      setPos({ left: Math.max(8, Math.min(x, window.innerWidth - r.width - 8)), top: Math.max(8, Math.min(y, window.innerHeight - r.height - 8)) });
    }
    const close = (e) => { if (!ref.current || !ref.current.contains(e.target)) onClose(); };
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    window.addEventListener('mousedown', close);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('blur', onClose);
    window.addEventListener('resize', onClose);
    return () => {
      window.removeEventListener('mousedown', close);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('blur', onClose);
      window.removeEventListener('resize', onClose);
    };
  }, [x, y, onClose]);

  return (
    <div ref={ref} className="ctx-menu" role="menu" style={pos}>
      {items.map((it) => (
        <button key={it.label} type="button" role="menuitem" className={'ctx-item' + (it.danger ? ' danger' : '')} onClick={() => { onClose(); it.onClick(); }}>
          <Icon name={it.icon} size={14} />
          {it.label}
        </button>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Recent Project Card
// ---------------------------------------------------------------------------
function ProjectCard({ item, nonce, busy, isLast, onOpen, onMenu }) {
  const locale = useLocale();
  const tr = useT();
  const [broken, setBroken] = useState(false);
  useEffect(() => { setBroken(false); }, [item.thumb, nonce]);
  const src = item.thumb && !broken ? `${api.mediaUrl(item.thumb)}?v=${nonce}` : null;
  const clips = Number(item.clipCount) || 0;
  const duration = Number(item.duration) || 0;
  const displayName = item.name || tr('app.untitledProject');
  const clipLabel = clips === 1 ? tr('start.cardClipsOne') : clips > 0 ? tr('start.cardClips', { count: clips }) : tr('start.cardEmptyTimeline');
  return (
    <div
      className={'proj-card' + (busy ? ' busy' : '')}
      style={{ position: 'relative' }}
      onContextMenu={(e) => { e.preventDefault(); onMenu(item, e.clientX, e.clientY); }}
    >
      <button
        type="button"
        title={tr('start.cardOpenTitle', { name: displayName })}
        onClick={() => onOpen(item)}
        onKeyDown={(e) => {
          if (e.key === 'ContextMenu') { e.preventDefault(); const r = e.currentTarget.getBoundingClientRect(); onMenu(item, r.left + 24, r.top + 24); }
        }}
        style={{ display: 'block', width: '100%', padding: 0, margin: 0, border: 0, background: 'none', color: 'inherit', textAlign: 'left', cursor: 'inherit' }}
      >
        <div className="proj-thumb">
          {src
            ? <img src={src} alt="" draggable={false} onError={() => setBroken(true)} />
            : <span className="proj-thumb-empty"><Icon name="film" size={26} stroke={1.3} /></span>}
          {duration > 0 && <span className="proj-duration mono">{fmtTime(duration, false)}</span>}
          {isLast && <span className="proj-last">{tr('start.cardLastOpened')}</span>}
          {busy && <span className="proj-loading"><Spinner /></span>}
        </div>
        <div className="proj-info" style={{ paddingRight: 38 }}>
          <div className="proj-text">
            <div className="proj-name ellipsis">{displayName}</div>
            <div className="proj-meta ellipsis">
              {clipLabel}
              <span className="proj-meta-sep">·</span>
              {relativeTime(item.updatedAt, locale) || tr('start.cardTimeUnknown')}
            </div>
          </div>
        </div>
      </button>
      <button
        type="button"
        className="proj-more"
        title={tr('start.cardMore')}
        aria-label={tr('start.cardMoreAria', { name: displayName })}
        style={{ position: 'absolute', right: 6, bottom: 13 }}
        onClick={(e) => { e.stopPropagation(); const r = e.currentTarget.getBoundingClientRect(); onMenu(item, r.left, r.bottom + 4); }}
      >
        <Icon name="dots" size={16} stroke={2.6} />
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Start Page
// ---------------------------------------------------------------------------
export default function StartPage() {
  const locale = useLocale();
  const tr = useT();
  const projectList = useStore((s) => s.projectList);
  const workspace = useStore((s) => s.settings?.resolvedDataRoot || '');
  const savedWorkspace = useStore((s) => s.settings?.dataRoot || s.settings?.defaultDataRoot || '');
  const workspaceSwitching = useStore((s) => s.workspaceSwitching);
  const lastProjectId = useStore((s) => (s.settings && s.settings.ui ? s.settings.ui.lastProjectId : ''));
  const openDialog = useStore((s) => s.openDialog);
  const toast = useStore((s) => s.toast);
  const [busy, setBusy] = useState(null); // 'sample' | 'media' | projectId
  const [menu, setMenu] = useState(null); // { item, x, y }
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    useStore.getState().refreshProjects();
    useStore.getState().refreshSettings();
    return () => { mounted.current = false; };
  }, []);

  const nonce = useMemo(() => Date.now(), [projectList]);
  const closeMenu = useMemo(() => () => setMenu(null), []);
  const done = () => { if (mounted.current) setBusy(null); };
  const actionsBusy = !!busy || workspaceSwitching;

  const chooseWorkspace = async () => {
    if (actionsBusy) return;
    setBusy('workspace');
    try {
      const folder = await api.call('dialog:openFolder', { title: tr('start.chooseWorkspace'), defaultPath: workspace });
      if (folder) await useStore.getState().switchWorkspace(folder);
    } catch (error) {
      toast(tr('start.workspaceFailed', { error: error.message }), 'error');
    } finally {
      done();
    }
  };

  const openItem = async (item) => {
    if (actionsBusy) return;
    setBusy(item.id);
    try {
      await useStore.getState().openProject(item.id);
    } catch (e) {
      toast(tr('start.toast.openFailed', { name: item.name, error: e.message }), 'error');
    } finally {
      done();
    }
  };

  const createSample = async () => {
    if (actionsBusy) return;
    setBusy('sample');
    try {
      const seed = createSampleProject({ appInfo: useStore.getState().appInfo });
      const st = useStore.getState();
      await st.newProject({ project: seed, name: seed.name || tr('start.sampleCta'), aspect: seed.settings && seed.settings.aspect });
      const r = useStore.getState().commit((p) => buildFirstCut(p).project, tr('start.toast.sampleFirstCutLabel'));
      if (r.ok) toast(tr('start.toast.sampleReady'), 'ok', 4000, { key: 'sample-ready' });
      else toast(tr('start.toast.samplePartial', { errors: (r.errors || []).join('; ') }), 'warn');
    } catch (e) {
      toast(tr('start.toast.sampleFailed', { error: e.message }), 'error');
    } finally {
      done();
    }
  };

  const startWithMedia = async () => {
    if (actionsBusy) return;
    setBusy('media');
    try {
      const paths = await api.call('dialog:openFiles', {
        title: tr('start.importMedia'),
        multi: true,
        filters: [
          { name: tr('start.mediaFilter'), extensions: ['mp4', 'mov', 'mkv', 'webm', 'avi', 'm4v', 'jpg', 'jpeg', 'png', 'webp', 'gif', 'mp3', 'wav', 'm4a', 'aac', 'flac', 'ogg'] },
        ],
      });
      if (!paths?.length) return;
      openDialog('newProject', { paths });
    } catch (error) {
      toast(tr('start.toast.importFailed', { error: error.message }), 'error');
    } finally {
      done();
    }
  };

  const exportJson = async (item) => {
    try {
      const filters = [{ name: tr('start.projectFileFilter'), extensions: ['ffproj'] }];
      const path = await api.call('dialog:saveFile', {
        title: tr('start.toast.exportDialogTitle'),
        defaultPath: `${safeFileName(item.name, tr('start.defaultFileName'))}.ffproj`,
        filters,
      });
      if (!path) return;
      const project = await api.call('project:load', { id: item.id });
      const saved = (await api.call('project:exportJson', { project, path })) || path;
      toast(tr('start.toast.exportOk'), 'ok', 6000, {
        key: 'project-export',
        action: { label: tr('start.toast.showInFolder'), run: () => { api.call('shell:showItem', { path: saved }).catch(() => {}); } },
      });
    } catch (e) {
      toast(tr('start.toast.exportFailed', { error: e.message }), 'error');
    }
  };

  const doDelete = async () => {
    const item = confirmDelete;
    if (!item || deleting) return;
    setDeleting(true);
    try {
      await api.call('project:delete', { id: item.id });
      await useStore.getState().refreshProjects();
      toast(tr('start.toast.deleteOk', { name: item.name }), 'ok');
      setConfirmDelete(null);
    } catch (e) {
      toast(tr('start.toast.deleteFailed', { error: e.message }), 'error');
    } finally {
      setDeleting(false);
    }
  };

  const list = Array.isArray(projectList) ? projectList : [];

  return (
    <div className="start-page">
      <div className="start-inner">
        <header className="sp-brandbar">
          <Logo size={30} />
          <span className="sp-brandname"><b>Cine</b></span>
          <span className="grow" />
          <LocaleToggle />
          <Button variant="ghost" size="sm" icon="settings" onClick={() => openDialog('settings')}>{tr('start.settings')}</Button>
          <Button variant="ghost" size="sm" icon="help" onClick={() => openDialog('help')}>{tr('start.help')}</Button>
        </header>

        <section className="sp-hero">
          <div className="sp-hero-main">
            <h1>{tr('start.heroTitle')}</h1>
            <p className="sp-lead">{tr('start.heroLead')}</p>
            <div className="sp-actions">
              <Button variant="primary" size="lg" icon="upload" onClick={startWithMedia} disabled={actionsBusy}>{tr('start.importMedia')}</Button>
              <Button variant="secondary" size="lg" icon={busy === 'sample' ? undefined : 'film'} onClick={createSample} disabled={actionsBusy} data-sample="hero">
                {busy === 'sample' ? <><Spinner /> {tr('start.sampleBusy')}</> : tr('start.sampleCta')}
              </Button>
            </div>
            <div className="sp-workspace">
              <span className="sp-workspace-path" title={workspace}><Icon name="folder" size={14} />{tr('start.workspace')}<b className="ellipsis mono">{workspace}</b></span>
              <Button variant="ghost" size="sm" onClick={chooseWorkspace} disabled={actionsBusy}>{tr('start.chooseWorkspace')}</Button>
              {savedWorkspace && savedWorkspace !== workspace && (
                <Button variant="ghost" size="sm" onClick={() => useStore.getState().switchWorkspace('')} disabled={actionsBusy}>{tr('start.savedWorkspace')}</Button>
              )}
            </div>
          </div>
        </section>

        <section className="sp-recent">
          <div className="sp-section-head">
            <h2>{tr('start.recentTitle')}</h2>
            {list.length > 0 && (
              <span className="muted small">
                {list.length === 1 ? tr('start.recentMetaOne') : tr('start.recentMeta', { count: list.length })}
              </span>
            )}
          </div>
          {list.length === 0 ? <p className="sp-empty-hint">{tr('start.emptyHint')}</p> : (
            <div className="proj-grid">
              {list.map((item) => (
                <ProjectCard
                  key={item.id}
                  item={item}
                  nonce={nonce}
                  busy={busy === item.id}
                  isLast={item.id === lastProjectId}
                  onOpen={openItem}
                  onMenu={(it, x, y) => setMenu({ item: it, x, y })}
                />
              ))}
            </div>
          )}
        </section>
      </div>

      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          onClose={closeMenu}
          items={[
            { label: tr('start.ctx.open'), icon: 'folder', onClick: () => openItem(menu.item) },
            { label: tr('start.ctx.exportFile'), icon: 'download', onClick: () => exportJson(menu.item) },
            { label: tr('start.ctx.delete'), icon: 'trash', danger: true, onClick: () => setConfirmDelete(menu.item) },
          ]}
        />
      )}

      {confirmDelete && (
        <Modal
          title={tr('start.deleteTitle')}
          onClose={deleting ? undefined : () => setConfirmDelete(null)}
          className="confirm-modal"
          footer={(
            <>
              <Button onClick={() => setConfirmDelete(null)} disabled={deleting}>{tr('app.cancel')}</Button>
              <Button variant="danger" icon={deleting ? undefined : 'trash'} onClick={doDelete} disabled={deleting}>
                {deleting ? <><Spinner /> {tr('start.deleting')}</> : tr('start.deleteAction')}
              </Button>
            </>
          )}
        >
          <p className="confirm-text">
            {tr('start.deleteConfirmBefore')}<b>{confirmDelete.name || tr('app.untitledProject')}</b>{tr('start.deleteConfirmAfter')}
          </p>
          <p className="hint">{tr('start.deleteHint')}</p>
        </Modal>
      )}
    </div>
  );
}
