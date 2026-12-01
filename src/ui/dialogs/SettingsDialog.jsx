// 设置：左侧分类导航 + 右侧内容。分类：常规 / 外观 / 素材 / AI 视频和图片 / AI 助手 / 语音识别 / 剪辑 / 导出 / 存储与缓存 / 隐私与联网 / 关于
// 草稿换算、API 预设、服务商列表合并与排查提示为纯函数，放在 settingsDialogUtils.js（有单测）。
import React, { useEffect, useMemo, useRef, useState } from 'react';
import useStore from '../store.js';
import api from '../api.js';
import { setLocale, useLocale, useT } from '../i18n.js';
import { Modal, Button, Select, Segmented, Switch, Spinner, Chip, Icon, ICON_NAMES } from '../components/ui.jsx';
import { Logo } from '../components/TopBar.jsx';
import { hasConsentLocal, requestConsent } from '../consent.js';
import { SUPPORTED_LOCALES, toDraft, validate, toPatch } from './settingsDialogUtils.js';
export { cliStatusOf } from './settingsDialogUtils.js';

// 图标未注册时退回到兜底图标
const iconOr = (name, fallback) => (Array.isArray(ICON_NAMES) && ICON_NAMES.includes(name) ? name : fallback);

const NAV = [
  { value: 'general', labelKey: 'settings.nav.general', icon: 'settings' },
  { value: 'appearance', labelKey: 'settings.nav.appearance', icon: 'palette' },
  { value: 'editing', labelKey: 'settings.nav.editing', icon: 'scissors' },
  { value: 'export', labelKey: 'settings.nav.export', icon: 'export' },
  { value: 'cache', labelKey: 'settings.nav.cache', icon: 'folder' },
  { value: 'privacy', labelKey: 'settings.nav.privacy', icon: iconOr('shield', 'lock') },
  { value: 'about', labelKey: 'settings.nav.about', icon: 'info' },
];
// 旧入口兼容（initialTab='web'/'storage'），以及其他界面可能用到的叫法
const TAB_ALIAS = {
  web: 'media', storage: 'cache', stock: 'media', pexels: 'media', sources: 'media', network: 'privacy', consent: 'privacy',
  jimeng: 'videogen', ark: 'videogen', seedance: 'videogen', seedream: 'videogen', image: 'videogen', video: 'videogen',
};
// 视频站使用须知的同意项
const CONSENT_KEY = 'videoSites';
const VALIDATION_EN = {
  'Base URL 需要以 http:// 或 https:// 开头': 'Base URL must start with http:// or https://',
  '接口地址需要以 http:// 或 https:// 开头': 'Endpoint URL must start with http:// or https://',
  '密钥中间不能有空格或换行，请重新复制完整的一串': 'API keys cannot contain spaces or line breaks — please copy the full key again',
  '最长下载时长需要在 10 到 3600 秒之间': 'Max download duration must be between 10 and 3600 seconds',
  '图片默认时长需在 0.5–60 秒之间': 'Default image duration must be between 0.5 and 60 seconds',
  '转场时长需在 0.1–2 秒之间': 'Transition duration must be between 0.1 and 2 seconds',
};

function StatusLine({ label, value, mono }) {
  return (
    <div className="st-kv">
      <span className="st-k">{label}</span>
      <span className={'st-v selectable ellipsis' + (mono ? ' mono' : '')} title={typeof value === 'string' ? value : undefined}>{value}</span>
    </div>
  );
}

function Row({ title, desc, children }) {
  return (
    <div className="sx-row">
      <div className="sx-row-text"><b>{title}</b>{desc && <span>{desc}</span>}</div>
      <div className="sx-row-ctl">{children}</div>
    </div>
  );
}

function PaneHead({ icon, title, desc }) {
  return (
    <header className="sx-head">
      <span className="sx-head-icon"><Icon name={icon} size={20} /></span>
      <div><h3>{title}</h3>{desc && <p>{desc}</p>}</div>
    </header>
  );
}

// 局部样式（设置对话框专用；颜色全部取自设计令牌）
const STYLE = `
.sx-modal.modal{width:min(1040px,94vw);max-width:none;height:min(720px,90vh);display:flex;flex-direction:column}
.sx-modal .modal-body{padding:0;flex:1;min-height:0;overflow:hidden}
.sx-layout{display:grid;grid-template-columns:208px 1fr;height:100%;min-height:0}
.sx-nav{border-right:0;box-shadow:inset -1px 0 0 rgba(255,255,255,.04);padding:12px 8px;display:flex;flex-direction:column;gap:3px;overflow:auto;background:rgba(12,13,17,.45)}
.sx-nav button{all:unset;cursor:pointer;display:flex;align-items:center;gap:10px;padding:8px 12px;border-radius:var(--radius-sm,8px);color:var(--text-1,#c9ccd1);font-size:var(--fs-13,13px);transition:background var(--dur-2,.15s),color var(--dur-2,.15s),transform var(--dur-1,.09s) var(--ease-spring,ease)}
.sx-nav button:hover{background:rgba(255,255,255,.06);color:var(--text-0,#fff)}
.sx-nav button:active{transform:scale(.97)}
.sx-nav button.active{background:rgba(255,255,255,.1);color:var(--text-0,#fff);box-shadow:var(--shadow-s),inset 2.5px 0 0 var(--accent,#c8e250)}
.sx-nav button.ai svg{color:var(--ai,#9d8cff)}
.sx-nav .sx-nav-dot{margin-left:auto;width:6px;height:6px;border-radius:50%;background:var(--ok,#5bd18b)}
.sx-nav-sep{height:1px;background:linear-gradient(90deg,transparent,var(--line-strong),transparent);margin:8px 6px}
.sx-pane{overflow:auto;padding:24px 32px 32px;min-height:0}
.sx-head{display:flex;gap:12px;align-items:flex-start;margin-bottom:20px}
.sx-head h3{margin:0;font-size:var(--fs-18,18px);font-weight:600;color:var(--text-0,#fff)}
.sx-head p{margin:4px 0 0;color:var(--text-2,#8b9098);font-size:var(--fs-13,13px);line-height:1.6}
.sx-head-icon{width:36px;height:36px;border-radius:var(--radius-md,12px);display:grid;place-items:center;background:rgba(255,255,255,.06);box-shadow:var(--shadow-s);color:var(--accent,#c8e250);flex:none}
.sx-card{border:0;border-radius:var(--radius-md,12px);background:rgba(255,255,255,.04);box-shadow:var(--shadow-card);padding:16px 20px;margin-bottom:16px}
.sx-card>h4{margin:0 0 12px;font-size:var(--fs-13,13px);font-weight:600;color:var(--text-0,#fff);display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.sx-row{display:flex;align-items:center;gap:16px;padding:12px 0;border-top:1px solid var(--line,#2a2d33)}
.sx-card>.sx-row:first-of-type,.sx-card>h4+.sx-row{border-top:0;padding-top:4px}
.sx-row-text{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.sx-row-text b{font-weight:500;font-size:var(--fs-13,13px);color:var(--text-0,#fff)}
.sx-row-text span{font-size:var(--fs-12,12px);color:var(--text-2,#8b9098);line-height:1.5}
.sx-row-ctl{flex:none;display:flex;align-items:center;gap:8px}
.sx-row-ctl .input{width:120px}
.sx-providers{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:10px;margin-bottom:16px}
.sx-prov{all:unset;cursor:pointer;border:0;border-radius:var(--radius-md,12px);padding:12px 14px;background:rgba(255,255,255,.045);box-shadow:var(--shadow-card);display:flex;flex-direction:column;gap:6px;position:relative;transition:transform var(--dur-2,.15s) var(--ease-spring,ease),box-shadow var(--dur-2,.15s),background var(--dur-2,.15s)}
.sx-prov:hover{background:rgba(255,255,255,.08);box-shadow:var(--shadow-card-hover);transform:translateY(-2px)}
.sx-prov:active{transform:scale(.98)}
.sx-prov.active{background:var(--sel-surface-ai);box-shadow:var(--sel-glow-ai);transform:translateY(-1px)}
.sx-prov-top{display:flex;align-items:center;gap:8px;padding-right:64px}
.sx-prov-radio{width:14px;height:14px;border-radius:50%;border:1.5px solid var(--text-3,#5b6068);flex:none}
.sx-prov.active .sx-prov-radio{border-color:var(--ai,#9d8cff);box-shadow:inset 0 0 0 3px var(--bg-1,#15171a);background:var(--ai,#9d8cff)}
.sx-prov b{font-size:var(--fs-13,13px);font-weight:600;color:var(--text-0,#fff)}
.sx-prov small{font-size:var(--fs-11,11px);color:var(--text-2,#8b9098)}
.sx-prov .sx-prov-status{position:absolute;top:12px;right:12px}
.sx-presets{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px}
.sx-preset{all:unset;cursor:pointer;display:inline-flex;align-items:center;gap:6px;padding:6px 11px;border-radius:var(--radius-sm,8px);border:0;background:rgba(255,255,255,.055);box-shadow:var(--shadow-s);color:var(--text-1,#c9ccd1);font-size:var(--fs-12,12px);font-weight:500;transition:transform var(--dur-1,.09s) var(--ease-spring,ease),background .15s,color .15s,box-shadow .15s}
.sx-preset:hover{background:rgba(255,255,255,.1);color:var(--text-0,#fff);box-shadow:var(--shadow-card)}
.sx-preset:active{transform:scale(.96)}
.sx-preset.active{background:var(--sel-surface-ai);box-shadow:var(--sel-glow-ai);color:var(--text-0,#fff);transform:translateY(-.5px)}
.sx-preset:focus-visible{outline:2px solid var(--accent);outline-offset:1px}
.sx-preset-tag{font-size:10px;padding:1px 5px;border-radius:999px;background:rgba(255,255,255,.08);color:var(--text-2,#8b9098)}
.sx-codeblock{margin:10px 0 0;padding:10px 12px;border-radius:var(--radius-s,8px);border:0;box-shadow:var(--shadow-well);background:rgba(9,10,13,.6);color:var(--text-1,#c9ccd1);font-size:var(--fs-12,12px);line-height:1.6;overflow:auto;white-space:pre-wrap;word-break:break-word}
.sx-price{font-size:var(--fs-12,12px);color:var(--text-1,#c9ccd1)}
.sx-note{font-size:var(--fs-12,12px);color:var(--text-2,#8b9098);line-height:1.6;margin:8px 0 0}
.sx-note a{color:var(--accent,#c8e250);cursor:pointer}
.sx-actions{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-top:12px}
.sx-grid2{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.sx-grid3{display:grid;grid-template-columns:1fr 1fr 1fr;gap:12px}
.sx-about{display:flex;gap:16px;align-items:center}
.sx-logo{width:56px;height:56px;border-radius:16px;background:linear-gradient(135deg,var(--accent,#c8e250),var(--ai,#9d8cff));display:grid;place-items:center;color:var(--accent-ink);font-weight:700;font-size:22px}
.sx-badge{display:inline-flex;align-items:center;gap:6px;padding:2px 8px;border-radius:999px;font-size:var(--fs-11,11px);background:var(--bg-2,#1d2024);color:var(--text-1,#c9ccd1)}
.sx-nav button:focus-visible,.sx-prov:focus-visible{outline:2px solid var(--accent);outline-offset:-2px}
.sx-guide{display:flex;gap:10px;align-items:flex-start;margin-bottom:16px}
.sx-guide>.icon{flex:none;margin-top:2px;color:var(--ai)}
.sx-guide b{color:var(--text-0);font-weight:600}
.sx-guide .sx-actions{margin-top:8px}
.sx-net{list-style:none;margin:0;padding:0;display:flex;flex-direction:column}
.sx-net li{display:grid;grid-template-columns:32px minmax(0,1fr);gap:12px;padding:12px 0;border-top:1px solid var(--line)}
.sx-net li:first-child{border-top:0;padding-top:2px}
.sx-net-ico{width:32px;height:32px;border-radius:var(--radius-s);display:grid;place-items:center;background:var(--bg-2);color:var(--text-1)}
.sx-net-title{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap;color:var(--text-0);font-size:var(--fs-13);font-weight:600}
.sx-net-when{color:var(--text-2);font-size:var(--fs-11);font-weight:400}
.sx-net-kv{display:grid;grid-template-columns:minmax(56px,max-content) minmax(0,1fr);gap:2px 10px;margin-top:4px;font-size:var(--fs-12);line-height:1.55}
.sx-net-kv dt{color:var(--text-2)}
.sx-net-kv dd{margin:0;color:var(--text-1)}
.sx-consent{display:flex;align-items:center;gap:12px}
.sx-links{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}
.sx-note a{text-decoration:underline;text-underline-offset:2px;border-radius:var(--radius-xs)}
.sx-note a:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.sx-card>h4 .sx-h4-side{margin-left:auto;font-weight:400;font-size:var(--fs-12);color:var(--text-2)}
.sx-sub{margin:24px 0 4px;font-size:var(--fs-13);font-weight:600;color:var(--text-0)}
.sx-sub+.sx-note{margin:0 0 12px}
.sx-src{list-style:none;margin:0;padding:0}
.sx-src li{display:grid;grid-template-columns:minmax(0,1.3fr) minmax(0,.7fr) minmax(0,1.4fr) auto;gap:12px;align-items:center;min-height:40px;padding:6px 0;border-top:1px solid var(--line);font-size:var(--fs-12);color:var(--text-1)}
.sx-src li:first-child{border-top:0}
.sx-src-name{display:flex;flex-direction:column;gap:2px;min-width:0}
.sx-src-name b{font-size:var(--fs-13);font-weight:500;color:var(--text-0)}
.sx-src-name small{font-size:var(--fs-11);color:var(--text-2)}
.sx-src-state{min-width:64px;display:flex;justify-content:flex-end}
.sx-tips{margin:12px 0 0;padding:0 0 0 18px;font-size:var(--fs-12);line-height:1.7;color:var(--text-2)}
.sx-tips b{color:var(--text-1);font-weight:500}
.sx-fix{margin-top:12px}
.sx-fix b{display:block;color:var(--text-0);font-weight:600}
.sx-fix ul{margin:4px 0 0;padding-left:18px}
.sx-fix-detail{color:var(--text-0);overflow-wrap:anywhere}
.sx-fix-detail+b{margin-top:8px}
.sx-imgtest{display:flex;align-items:flex-start;gap:12px;margin-top:8px;flex-wrap:wrap}
.sx-imgtest .sx-fix{flex:1 1 100%;margin-top:0}
.sx-thumb{width:160px;aspect-ratio:16/9;object-fit:cover;border-radius:var(--radius-s);border:0;box-shadow:var(--shadow-card);background:var(--bg-2)}
.sx-keys{display:flex;flex-direction:column;gap:4px}
.sx-keys .sx-actions{margin:0 0 12px}
`;

// ---------------------------------------------------------------------------
// 主对话框
// ---------------------------------------------------------------------------
export default function SettingsDialog({ onClose, initialTab }) {
  const settings = useStore((s) => s.settings);
  const appInfo = useStore((s) => s.appInfo);
  const settingsDialog = useStore((s) => s.dialogs && s.dialogs.settings);
  const toast = useStore((s) => s.toast);
  const t = useT();
  const rawLocale = useLocale();
  const activeLocale = typeof rawLocale === 'string'
    ? rawLocale
    : (rawLocale && typeof rawLocale.locale === 'string' ? rawLocale.locale : 'zh-CN');
  const isEn = activeLocale === 'en-US';
  const L = (zh, en) => (isEn ? en : zh);

  const resolveTab = (v) => {
    if (typeof v !== 'string' || !v) return null;
    const mapped = TAB_ALIAS[v] || v;
    return NAV.some((n) => n.value === mapped) ? mapped : null;
  };
  const requestedTab = initialTab || (typeof settingsDialog === 'string' ? settingsDialog : undefined);
  const [tab, setTab] = useState(() => resolveTab(requestedTab) || 'general');
  useEffect(() => {
    const next = resolveTab(requestedTab);
    if (next) setTab(next);
  }, [requestedTab]);
  const [draft, setDraft] = useState(() => toDraft(settings));
  const [baseline, setBaseline] = useState(() => JSON.stringify(toDraft(settings)));
  const [saving, setSaving] = useState(false);
  const [consentBusy, setConsentBusy] = useState(false);
  const mounted = useRef(true);

  const set = (patch) => setDraft((d) => ({ ...d, ...patch }));
  const dirty = useMemo(() => JSON.stringify(draft) !== baseline, [draft, baseline]);

  useEffect(() => {
    mounted.current = true;
    if (!settings) {
      api.call('settings:get').then((s) => {
        if (!mounted.current || !s) return;
        useStore.setState({ settings: s });
        setDraft(toDraft(s)); setBaseline(JSON.stringify(toDraft(s)));
      }).catch(() => {});
    }
    return () => {
      mounted.current = false;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const refreshAppInfo = async () => { try { useStore.setState({ appInfo: await api.call('app:info', { editingOnly: true }) }); } catch { /* 保留旧值 */ } };

  const persist = async () => {
    const bad = validate(draft);
    if (bad && resolveTab(bad.tab)) {
      setTab(bad.tab);
      toast(isEn ? (VALIDATION_EN[bad.message] || bad.message) : bad.message, 'warn');
      return null;
    }
    const { export: exportSettings, ui, general, editing } = toPatch(draft);
    const patch = { export: exportSettings, ui, general, editing };
    const next = await api.call('settings:set', patch);
    setLocale(patch.ui.locale);
    const st = useStore.getState();
    if (st.refreshSettings) await st.refreshSettings();
    await refreshAppInfo();
    if (mounted.current) {
      const nd = toDraft(next || useStore.getState().settings);
      setDraft(nd); setBaseline(JSON.stringify(nd));
    }
    return next || true;
  };

  const save = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const r = await persist();
      if (r) { toast(t('settings.saved'), 'ok'); if (onClose) onClose(); }
    } catch (e) { toast(t('settings.saveFailed', { error: e.message }), 'error'); } finally { if (mounted.current) setSaving(false); }
  };

  /** 提前阅读并同意视频站使用须知（同意后设置会刷新，状态跟着变） */
  const readConsent = async () => {
    if (consentBusy) return;
    setConsentBusy(true);
    try {
      await requestConsent(CONSENT_KEY);
    } catch (e) {
      toast(L('没能打开使用须知：', 'Failed to open terms notice: ') + ((e && e.message) || L('未知原因', 'Unknown error')), 'error');
    } finally {
      if (mounted.current) setConsentBusy(false);
    }
  };
  /** 撤回视频站使用须知的同意（优先走 web:consent，兼容 consent:revoke / settings:set） */
  const revokeConsentAction = async () => {
    if (consentBusy) return;
    setConsentBusy(true);
    try {
      const channels = [
        ['web:consent', { key: CONSENT_KEY, action: 'revoke', granted: false, revoke: true }],
        ['consent:revoke', { key: CONSENT_KEY }],
        ['settings:set', { consent: { [CONSENT_KEY]: { version: 0, at: new Date().toISOString() } } }],
      ];
      let done = false;
      for (const [ch, payload] of channels) {
        try {
          await api.call(ch, payload);
          done = true;
          break;
        } catch (e) {
          if (!/No handler registered|未知的通道|unknown channel/i.test((e && e.message) || '')) throw e;
        }
      }
      if (done) {
        await useStore.getState().refreshSettings?.();
        if (hasConsentLocal(CONSENT_KEY)) {
          toast(L('当前版本暂不支持在此撤回同意状态', 'Revoking consent from Settings is not supported in this build'), 'warn');
        } else {
          toast(L('已撤回视频站使用须知同意，下次使用时将重新确认', 'Video site consent revoked — you will be asked again next time'), 'ok');
        }
      }
    } catch (e) {
      toast(L('撤回同意失败：', 'Failed to revoke consent: ') + ((e && e.message) || L('未知原因', 'Unknown error')), 'error');
    } finally {
      if (mounted.current) setConsentBusy(false);
    }
  };

  const pickFolder = async (field) => {
    try { const dir = await api.call('dialog:openFolder'); if (dir) set({ [field]: dir }); } catch (e) { toast(L('选择文件夹失败：', 'Failed to choose folder: ') + e.message, 'error'); }
  };
  const openPath = (p) => { if (p) api.call('shell:openPath', { path: p }).catch((e) => toast(L('打开目录失败：', 'Failed to open folder: ') + e.message, 'error')); };

  const currentRoot = (appInfo && appInfo.dataRoot) || '';
  const savedLocale = (settings && settings.ui && settings.ui.locale) || 'zh-CN';

  // 视频站使用须知：以设置里记录的同意时间为准
  const consentRec = settings && settings.consent && settings.consent[CONSENT_KEY];
  const consentOk = hasConsentLocal(CONSENT_KEY);
  const consentAt = consentRec && consentRec.at ? new Date(consentRec.at) : null;
  const consentDate = consentAt && !Number.isNaN(consentAt.getTime())
    ? (isEn
        ? `${consentAt.getFullYear()}-${String(consentAt.getMonth() + 1).padStart(2, '0')}-${String(consentAt.getDate()).padStart(2, '0')}`
        : `${consentAt.getFullYear()}年${consentAt.getMonth() + 1}月${consentAt.getDate()}日`)
    : '';
  const licensesPath = (appInfo && appInfo.licensesPath) || '';
  const privacyPath = (appInfo && appInfo.privacyPath) || '';

  const discardAndClose = () => {
    if (draft.locale !== savedLocale) setLocale(savedLocale);
    if (onClose) onClose();
  };

  const requestClose = () => {
    if (saving) return;
    if (dirty) { toast(t('settings.unsavedWarning'), 'warn'); return; }
    discardAndClose();
  };

  return (
    <Modal title={t('settings.title')} onClose={requestClose} wide className="st-modal sx-modal"
      footer={(
        <>
          <span className="grow hint">{dirty ? t('settings.dirtyHint') : t('settings.cleanHint')}</span>
          <Button onClick={discardAndClose} disabled={saving}>{dirty ? t('settings.discard') : t('app.close')}</Button>
          <Button variant="primary" onClick={save} disabled={saving || !dirty}>{saving ? <><Spinner /> {t('app.saving')}</> : t('app.save')}</Button>
        </>
      )}
    >
      <style>{STYLE}</style>
      <div className="sx-layout">
        <nav className="sx-nav" aria-label={t('settings.navAria')}>
          {NAV.map((n, i) => (
            <React.Fragment key={n.value}>
              {(i === 3 || i === 6 || i === 8) && <div className="sx-nav-sep" />}
              <button type="button" data-tab={n.value} className={(tab === n.value ? 'active ' : '') + (n.ai ? 'ai' : '')} onClick={() => setTab(n.value)}>
                <Icon name={n.icon} size={16} />
                {t(n.labelKey)}
              </button>
            </React.Fragment>
          ))}
        </nav>

        <div className="sx-pane" data-pane={tab}>
          {tab === 'general' && (
            <>
              <PaneHead icon="settings" title={t('settings.general.title')} desc={t('settings.general.desc')} />
              <div className="sx-card">
                <Row title={t('settings.general.autosave')} desc={t('settings.general.autosaveDesc')}><Switch checked={draft.autosave} onChange={(v) => set({ autosave: v })} /></Row>
                <Row title={t('settings.general.openLast')} desc={t('settings.general.openLastDesc')}><Switch checked={draft.openLastProject} onChange={(v) => set({ openLastProject: v })} /></Row>
              </div>
            </>
          )}

          {tab === 'appearance' && (
            <>
              <PaneHead icon="palette" title={t('settings.appearance.title')} desc={L('切换界面语言与缩放比例，适配不同语言习惯与屏幕分辨率。', t('settings.appearance.desc'))} />
              <div className="sx-card">
                <Row title={L('界面语言 / Interface Language', 'Interface Language')} desc={L('立即生效，保存后持久化到本地设置。', 'Takes effect immediately; click Save to persist across launches.')}>
                  <Segmented
                    value={draft.locale}
                    onChange={(v) => { set({ locale: v }); setLocale(v); }}
                    options={SUPPORTED_LOCALES}
                    label={L('界面语言 / Interface Language', 'Interface Language')}
                  />
                </Row>
                <Row title={t('settings.appearance.scale')} desc={t('settings.appearance.scaleDesc')}>
                  <Segmented value={draft.uiScale} onChange={(v) => set({ uiScale: v })} options={[{ value: 0.9, label: '90%' }, { value: 1, label: '100%' }, { value: 1.1, label: '110%' }, { value: 1.25, label: '125%' }]} />
                </Row>
              </div>
            </>
          )}

          {tab === 'editing' && (
            <>
              <PaneHead icon="scissors" title={t('settings.nav.editing')} desc={L('新建项目和添加素材时使用的默认值。', 'Defaults applied when creating new projects or adding media.')} />
              <div className="sx-card">
                <Row title={L('默认画幅', 'Default Aspect Ratio')} desc={L('新建项目时预选。', 'Preselected for new projects.')}>
                  <Segmented
                    value={draft.edAspect}
                    onChange={(v) => set({ edAspect: v })}
                    options={[
                      { value: '16:9', label: L('16:9 横屏', '16:9 Landscape') },
                      { value: '9:16', label: L('9:16 竖屏', '9:16 Vertical') },
                      { value: '1:1', label: '1:1' },
                      { value: '4:3', label: '4:3' },
                    ]}
                  />
                </Row>
                <Row title={L('默认帧率', 'Default Frame Rate')}>
                  <Select value={String(draft.edFps)} onChange={(v) => set({ edFps: Number(v) })} options={['24', '25', '30', '50', '60'].map((f) => ({ value: f, label: L(`${f} 帧/秒`, `${f} fps`) }))} />
                </Row>
                <Row title={L('图片默认时长', 'Default Image Duration')} desc={L('图片放上时间线时的长度。', 'Duration used when placing images onto the timeline.')}>
                  <input className="input st-num" type="number" min={0.5} max={60} step={0.5} value={draft.edImageDuration} onChange={(e) => set({ edImageDuration: e.target.value })} />{L(' 秒', ' s')}
                </Row>
                <Row title={L('转场默认时长', 'Default Transition Duration')} desc={L('转场面板添加转场时的默认时长（0.1–2 秒）。', 'Default length when adding transitions (0.1–2s).')}>
                  <input className="input st-num" type="number" min={0.1} max={2} step={0.1} value={draft.edTransitionDuration} onChange={(e) => set({ edTransitionDuration: e.target.value })} />{L(' 秒', ' s')}
                </Row>
                <Row title={L('预览质量', 'Preview Quality')} desc={L('电脑较慢时选「流畅」，预览更顺滑，不影响导出画质。', 'Choose "Smooth" on slower hardware for fluid playback—export quality is unaffected.')}>
                  <Segmented
                    value={draft.edPreviewQuality}
                    onChange={(v) => set({ edPreviewQuality: v })}
                    options={[
                      { value: 'auto', label: L('自动', 'Auto') },
                      { value: 'full', label: L('高清', 'Full HD') },
                      { value: 'half', label: L('流畅', 'Smooth') },
                    ]}
                  />
                </Row>
              </div>
            </>
          )}

          {tab === 'export' && (
            <>
              <PaneHead icon="export" title={t('settings.nav.export')} desc={L('打开导出窗口时预选这些选项，导出时仍可临时修改。', 'Preselected defaults in the Export dialog; you can override them per export.')} />
              <div className="sx-card">
                <Row title={L('分辨率', 'Resolution')}>
                  <Select
                    value={draft.exportResolution}
                    onChange={(v) => set({ exportResolution: v })}
                    options={[
                      { value: 'full', label: L('原始尺寸', 'Original') },
                      { value: '720p', label: L('720p（更快更小）', '720p (Faster & smaller)') },
                    ]}
                  />
                </Row>
                <Row title={L('帧率', 'Frame Rate')}>
                  <Select value={String(draft.exportFps)} onChange={(v) => set({ exportFps: Number(v) })} options={['24', '25', '30', '60'].map((f) => ({ value: f, label: L(`${f} 帧/秒`, `${f} fps`) }))} />
                </Row>
                <Row title={L('画质', 'Quality')}>
                  <Segmented
                    value={draft.exportQuality}
                    onChange={(v) => set({ exportQuality: v })}
                    options={[
                      { value: 'high', label: L('高', 'High') },
                      { value: 'standard', label: L('标准', 'Standard') },
                      { value: 'small', label: L('小文件', 'Compact') },
                    ]}
                  />
                </Row>
                <Row title={L('硬件加速', 'Hardware Acceleration')} desc={L('使用显卡编码，导出更快；遇到花屏或失败时请关闭。', 'Uses GPU encoding for faster exports; turn off if you encounter artifacts or errors.')}>
                  <Segmented
                    value={draft.exportHwaccel}
                    onChange={(v) => set({ exportHwaccel: v })}
                    options={[
                      { value: 'auto', label: L('自动', 'Auto') },
                      { value: 'off', label: L('关闭', 'Off') },
                    ]}
                  />
                </Row>
                <Row title={L('默认保存位置', 'Default Output Folder')} desc={draft.exportFolder || L('文档文件夹', 'Documents folder')}>
                  <Button size="sm" icon="folder" onClick={() => pickFolder('exportFolder')}>{L('选择…', 'Browse…')}</Button>
                  {draft.exportFolder && <Button size="sm" variant="ghost" onClick={() => set({ exportFolder: '' })}>{t('app.reset')}</Button>}
                </Row>
              </div>
            </>
          )}

          {tab === 'cache' && (
            <>
              <PaneHead icon="folder" title={t('settings.nav.cache')} desc={L('项目、拆片库、AI 生成的视频、代理文件和缓存都放在数据目录。', 'Projects, Breakdown Library, AI-generated clips, proxies, and cache live in your data folder.')} />
              <div className="sx-card">
                <h4>{L('数据目录', 'Data Folder')}</h4>
                <div className="st-path">
                  <Icon name="folder" size={16} />
                  <span className="selectable mono ellipsis" title={currentRoot}>
                    {currentRoot}
                  </span>
                </div>
                <div className="sx-actions">
                  <Button size="sm" icon="external" onClick={() => openPath(currentRoot)} disabled={!currentRoot}>{L('打开当前目录', 'Open Current Folder')}</Button>
                </div>
                <p className="hint">{L('可在首页切换工作区。', 'Switch workspaces from the home screen.')}</p>
              </div>
              <div className="sx-card">
                <h4>{L('缓存', 'Cache')}</h4>
                <Row title={L('缓存文件夹', 'Cache Folder')} desc={L('缩略图、波形、代理文件。删除后会在需要时自动重新生成。', 'Thumbnails, waveforms, and proxy files—safely regenerated as needed if cleared.')}>
                  <Button size="sm" icon="external" onClick={() => openPath(currentRoot ? currentRoot + '\\cache' : '')} disabled={!currentRoot}>{t('app.open')}</Button>
                </Row>
                <Row title={L('运行日志', 'Application Logs')} desc={L('遇到问题时可以把日志发给我们。', 'Helpful diagnostic logs when troubleshooting issues.')}>
                  <Button size="sm" icon="log" onClick={() => api.call('app:openLogs').catch((e) => toast(L('打开日志失败：', 'Failed to open logs: ') + e.message, 'error'))}>{L('打开日志', 'Open Logs')}</Button>
                </Row>
              </div>
            </>
          )}

          {tab === 'privacy' && (
            <>
              <PaneHead icon={iconOr('shield', 'lock')} title={t('settings.privacy.title')} desc={L('媒体和工程保存在本机。外部 Agent 的模型和联网行为由其宿主管理。', 'Media and projects stay on this device. External agents manage their own models and network access.')} />
              <div className="sx-card">
                <h4>{t('settings.privacy.consentTitle')} {consentOk ? <Chip kind="ok" dot>{t('settings.privacy.consented')}</Chip> : <Chip dot>{t('settings.privacy.notConsented')}</Chip>}</h4>
                <div className="sx-consent">
                  <div className="sx-row-text">
                    <b>
                      {consentOk
                        ? L(`已于 ${consentDate || '此前'} 同意视频站使用须知`, consentDate ? `Accepted on ${consentDate}` : 'Video site parsing notice accepted')
                        : L('尚未同意视频站使用须知', 'Video site parsing notice not yet accepted')}
                    </b>
                    <span>
                      {consentOk
                        ? L(
                            '使用 B 站、YouTube 等视频站搜索和下载参考素材时不再重复询问；随时可以撤回。',
                            'You will not be prompted again when searching or downloading reference videos from YouTube, Bilibili, and other sites; you can revoke consent anytime.',
                          )
                        : L(
                            '首次搜索或下载视频站参考素材前，需要先阅读并同意使用须知。',
                            'You must review and accept the notice before searching or downloading online reference videos.',
                          )}
                    </span>
                  </div>
                  <div className="sx-row-ctl">
                    {consentOk ? (
                      <Button size="sm" variant="ghost" onClick={revokeConsentAction} disabled={consentBusy}>{t('settings.privacy.revokeConsent')}</Button>
                    ) : (
                      <Button size="sm" onClick={readConsent} disabled={consentBusy}>{t('settings.privacy.readConsent')}</Button>
                    )}
                  </div>
                </div>
              </div>
              <div className="sx-card">
                <h4>{L('隐私说明与开源许可', 'Privacy Notice & Open-Source Licenses')}</h4>
                <p className="sx-note" style={{ marginTop: 0 }}>{L(
                  '所有密钥均通过系统加密存储在本机，不会写进项目文件。你可以随时查看完整的隐私说明和第三方开源许可清单。',
                  'All API keys are encrypted locally via OS credential storage and never written to project files. Review the full privacy notice and third-party licenses anytime.',
                )}</p>
                <div className="sx-links">
                  <Button size="sm" icon="external" onClick={() => openPath(privacyPath)} disabled={!privacyPath}>{t('settings.privacy.openPrivacy')}</Button>
                  <Button size="sm" icon="external" onClick={() => openPath(licensesPath)} disabled={!licensesPath}>{t('settings.privacy.openLicenses')}</Button>
                </div>
              </div>
            </>
          )}

          {tab === 'about' && (
            <>
              <PaneHead icon="info" title={t('settings.about.title')} />
              <div className="sx-card">
                <div className="sx-about">
                  <Logo size={56} />
                  <div>
                    <h4 style={{ margin: 0 }}>{t('app.brand')}</h4>
                    <p className="sx-note" style={{ margin: '4px 0 0' }}>{t('settings.about.subtitle')}</p>
                    <div className="sx-actions" style={{ marginTop: 8 }}>
                      <span className="sx-badge">{t('settings.about.version', { version: (appInfo && (appInfo.version || appInfo.appVersion)) || '—' })}</span>
                      {appInfo && appInfo.ffmpeg && appInfo.ffmpeg.ok && <span className="sx-badge">{t('settings.about.ffmpegReady')}</span>}
                    </div>
                  </div>
                </div>
              </div>
              <div className="sx-card">
                <h4>{t('settings.about.thirdPartyTitle')}</h4>
                <p className="sx-note" style={{ marginTop: 0 }}>{L(
                  '实拍素材来自 Wikimedia Commons、Openverse、Internet Archive、NASA 影像库以及 Pexels、Pixabay，遵循各自许可。AI 文本、图片与视频由你选择的服务商或本地模型生成，费用与内容政策以对应服务商为准。',
                  t('settings.about.thirdPartyDesc'),
                )}</p>
              </div>
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}
