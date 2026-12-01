// 端到端冒烟测试：启动真实 Electron 应用，走三大流程 + 精修关键操作，截图到 e2e/shots/。
// 用法：npm run e2e   （或 node e2e/smoke.mjs，需要先 vite build）  --quick 只跑前两步
// 默认 FF_E2E_SHOW=1：窗口以 showInactive 显示（不抢焦点），配合 paintWhenInitiallyHidden + invalidate 保证每张截图都有新帧。
import { _electron as electron } from 'playwright';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const SHOTS = path.join(__dirname, 'shots');
fs.mkdirSync(SHOTS, { recursive: true });
for (const f of fs.readdirSync(SHOTS)) if (/\.png$/i.test(f)) { try { fs.unlinkSync(path.join(SHOTS, f)); } catch {} }

const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'ff-e2e-ud-'));
const dataRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ff-e2e-data-'));
const agentWorkspace = fs.mkdtempSync(path.join(os.tmpdir(), 'ff-e2e-agent-'));
const chosenWorkspace = fs.mkdtempSync(path.join(os.tmpdir(), 'ff-e2e-selected-'));
const agentDataRoot = path.join(fs.realpathSync(agentWorkspace), 'Cine');
fs.writeFileSync(path.join(userData, 'settings.json'), JSON.stringify({ dataRoot, ui: { onboarded: true } }));

const errors = [];   // 硬错误：会让退出码为 1
const warnings = []; // 软检查点未通过（UI 改版中选择器可能变化）
const results = [];  // 检查点结果
const log = (...a) => console.log('[e2e]', ...a);
const step = process.argv.includes('--quick') ? 'quick' : 'full';
const SHOW = process.env.FF_E2E_SHOW == null ? '1' : process.env.FF_E2E_SHOW;

const app = await electron.launch({
  executablePath: require('electron'),
  args: [ROOT],
  cwd: ROOT,
  env: { ...process.env, FF_E2E: '1', FF_E2E_SHOW: SHOW, FF_USER_DATA: userData, CINE_WORKSPACE: agentWorkspace },
  timeout: 60000,
});
const IGNORE_MAIN = /DevTools|Autofill|GPU process|gpu_init|cache_util|disk_cache/i;
app.process().stdout.on('data', (d) => {
  const s = String(d);
  if (/error|失败|Error/i.test(s) && !IGNORE_MAIN.test(s)) errors.push('[main] ' + s.trim().slice(0, 500));
  process.stdout.write('[main] ' + s);
});
app.process().stderr.on('data', (d) => process.stderr.write('[main:err] ' + String(d)));

const win = await app.firstWindow();
await win.setViewportSize({ width: 1600, height: 960 }).catch(() => {});
win.on('console', (m) => { if (m.type() === 'error') errors.push('[renderer] ' + m.text().slice(0, 500)); });
win.on('pageerror', (e) => errors.push('[pageerror] ' + e.message));

async function repaint() {
  await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows()[0];
    if (w && !w.isDestroyed()) w.webContents.invalidate();
  }).catch(() => {});
}

async function shot(name) {
  await win.waitForTimeout(350);
  await repaint();
  await win.waitForTimeout(50);
  const file = path.join(SHOTS, `${name}.png`);
  let lastErr;
  for (let i = 0; i < 3; i++) {
    try {
      await win.screenshot({ path: file, timeout: 15000, animations: 'disabled' });
      log('截图', file);
      return file;
    } catch (e) {
      lastErr = e;
      await repaint();
      await win.waitForTimeout(300);
    }
  }
  // 兜底：主进程 capturePage
  try {
    const b64 = await app.evaluate(async ({ BrowserWindow }) => {
      const w = BrowserWindow.getAllWindows()[0];
      w.webContents.invalidate();
      const img = await w.webContents.capturePage();
      return img.toPNG().toString('base64');
    });
    fs.writeFileSync(file, Buffer.from(b64, 'base64'));
    warnings.push(`截图 ${name} 走了 capturePage 兜底（${lastErr && lastErr.message.split('\n')[0]}）`);
    log('截图(兜底)', file);
    return file;
  } catch (e) {
    errors.push(`[shot ${name}] ${lastErr && lastErr.message.split('\n')[0]}`);
    return null;
  }
}

async function firstVisible(locators, timeout = 6000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    for (const l of locators) {
      const loc = l.first();
      try { if (await loc.count() && await loc.isVisible()) return loc; } catch {}
    }
    await win.waitForTimeout(200);
  }
  return null;
}
const byText = (t, exact = true) => win.getByText(t, { exact });
const byRole = (role, name, exact = false) => win.getByRole(role, { name, exact });
const byLabel = (l) => win.locator(`[aria-label="${l}"]`);

async function clickAny(locators, timeout) {
  const loc = await firstVisible(locators, timeout);
  if (!loc) return false;
  await loc.click();
  return true;
}

/** 检查点：核心检查点（01–09）失败记入 errors 触发非零退出；soft: true 时仅记 warning */
async function check(name, fn, { soft = false } = {}) {
  const t0 = Date.now();
  try {
    const r = await fn();
    results.push({ name, ok: r !== false, ms: Date.now() - t0 });
    if (r === false) {
      const msg = `检查点未通过：${name}`;
      if (soft) warnings.push(msg); else errors.push(msg);
    }
  } catch (e) {
    const detail = e.message.split('\n')[0];
    results.push({ name, ok: false, ms: Date.now() - t0, error: detail });
    const msg = `检查点异常：${name}：${detail}`;
    if (soft) warnings.push(msg); else errors.push(msg);
  }
}

async function closeOverlays() {
  for (let i = 0; i < 2; i++) { await win.keyboard.press('Escape').catch(() => {}); await win.waitForTimeout(150); }
}

try {
  await win.waitForLoadState('domcontentloaded');
  await win.waitForTimeout(2500);
  await check('01 启动页', async () => !!(await shot('01-start')));

  await check('01b Agent 工作区默认值与手动切换', async () => {
    const folder = (value) => win.getByTitle(value, { exact: true });
    await folder(agentDataRoot).waitFor();
    await win.getByRole('button', { name: '使用已保存的工作区', exact: true }).click();
    await folder(dataRoot).waitFor();
    await app.evaluate(({ dialog }, file) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] });
    }, chosenWorkspace);
    await win.getByRole('button', { name: '选择工作区', exact: true }).click();
    await folder(chosenWorkspace).waitFor();
    return true;
  });

  await check('02 示例直接进入时间线', async () => {
    await win.locator('[data-sample="hero"]').click();
    await win.locator('[data-lane="video"] [data-clip-id]').first().waitFor();
    if (!fs.readdirSync(path.join(chosenWorkspace, 'projects')).length) throw new Error('项目未保存到选择的工作区');
    if (await win.locator('.mode-switch, .rf-ai-fab').count()) return false;
    return !!(await shot('02-edit'));
  });

  await check('02b CLI 修改字幕并自动同步到桌面', async () => {
    const live = win.getByRole('button', { name: 'Live Watch' });
    await live.waitFor();
    const title = await live.getAttribute('title');
    const watched = title?.split('\n').map((line) => line.match(/([A-Za-z]:[\\/].*\.(?:ffproj|json))\s*$/)?.[1]).find(Boolean)
      || title?.split('\n').map((line) => line.match(/(\/[^\s].*\.(?:ffproj|json))\s*$/)?.[1]).find(Boolean);
    if (!watched) throw new Error('无法读取 Live Watch 工程路径');
    const cli = path.join(ROOT, 'bin', 'frameflow.mjs');
    const run = (args, input) => JSON.parse(execFileSync(process.execPath, [cli, ...args, '--json'], { encoding: 'utf8', input }));
    const before = run(['inspect', watched]);
    const agentRangeBar = win.locator('.tl-agent-range-bar');
    await win.locator('[data-lane="video"] [data-clip-id]').first().click({ button: 'right' });
    await win.getByText('交给 Agent 修改', { exact: true }).click();
    await agentRangeBar.waitFor();
    const markedClip = run(['inspect', watched]).agentRange;
    if (!markedClip || markedClip.clipIds[0] !== before.clips[0].id || markedClip.start !== 0) throw new Error('Agent 无法定位右键标记的镜头');
    await agentRangeBar.getByRole('button', { name: '清除区间' }).click();
    await agentRangeBar.waitFor({ state: 'hidden' });
    if (run(['inspect', watched]).agentRange) throw new Error('清除后 Agent 仍读到旧区间');
    const ruler = win.locator('.tl-ruler');
    const box = await ruler.boundingBox();
    const rulerWidth = await ruler.locator('.tl-ruler-content').evaluate((el) => el.getBoundingClientRect().width);
    await win.keyboard.down('Shift');
    await win.mouse.move(box.x + 24, box.y + 10);
    await win.mouse.down();
    await win.mouse.move(box.x + 180, box.y + 10, { steps: 10 });
    await win.mouse.up();
    await win.keyboard.up('Shift');
    await win.getByRole('button', { name: '交给 Agent 修改', exact: true }).click();
    await agentRangeBar.waitFor();
    const markedSpan = run(['inspect', watched]).agentRange;
    if (!markedSpan || markedSpan.start <= 0 || markedSpan.end <= markedSpan.start || !markedSpan.clipIds.length) {
      throw new Error(`Agent 无法读取框选的时间区间：${JSON.stringify(markedSpan)}`);
    }
    if (rulerWidth !== await ruler.locator('.tl-ruler-content').evaluate((el) => el.getBoundingClientRect().width)) throw new Error('标记区间后不应改变时间线比例');
    if (step === 'full') await shot('02d-agent-range');
    await agentRangeBar.getByRole('button', { name: '清除区间' }).click();
    await agentRangeBar.waitFor({ state: 'hidden' });
    const activity = win.locator('.sb-agent');
    await activity.getByText('Agent 在等待指示', { exact: true }).waitFor();
    if (!run(['agent-status', watched, '--message', '正在修改开场字幕']).ok) throw new Error('Agent 状态写入失败');
    await activity.getByText('正在修改开场字幕', { exact: true }).waitFor();
    if (step === 'full') await shot('02c-agent-status');
    if (run(['inspect', watched]).texts[0]?.text !== before.texts[0]?.text) throw new Error('发布状态改动了工程');
    const caption = before.texts[0];
    if (!caption) throw new Error('示例工程缺少字幕');
    const label = 'Codex Live Watch 冒烟测试';
    const ops = JSON.stringify([{ type: 'updateText', textId: caption.id, text: { text: label } }]);
    const args = ['apply', watched, '--stdin', '--agent', 'Codex', '--label', label];
    if (!run([...args, '--dry-run'], ops).ok || !run(args, ops).ok) return false;
    const track = win.locator('[data-lane="text"]');
    await track.getByText(label, { exact: true }).waitFor({ timeout: 10000 });
    await win.keyboard.press('Control+z');
    await track.getByText(caption.text, { exact: true }).first().waitFor({ timeout: 10000 });
    if (!run(['agent-status', watched, '--clear']).ok) throw new Error('Agent 状态清除失败');
    await activity.getByText('Agent 在等待指示', { exact: true }).waitFor();
    return true;
  });

  if (step === 'full') {
    await check('03 精修四区', async () => {
      await win.waitForTimeout(1500);
      await shot('03-refine');
      const zones = await win.evaluate(() => {
        const q = (s) => !!document.querySelector(s);
        return {
          media: q('.rf-media, [data-zone="media"], .media-panel'),
          preview: q('.rf-preview, [data-zone="preview"], video, canvas'),
          inspector: q('.rf-inspector, [data-zone="inspector"], .inspector'),
          timeline: q('.rf-timeline, [data-zone="timeline"], .timeline, .tl, [data-lane="video"]'),
        };
      });
      log('精修四区', JSON.stringify(zones));
      return zones.preview && zones.timeline;
    });

    await check('04 选中片段属性', async () => {
      const block = await firstVisible([win.locator('[data-lane="video"] [data-clip-id]'), win.locator('[data-clip-id]'), win.locator('.tl-clip')], 6000);
      if (!block) throw new Error('时间线上没有片段');
      await block.click();
      await win.waitForTimeout(600);
      await clickAny([byText('检查器'), byText('属性')], 1500);
      await win.waitForTimeout(400);
      await shot('04-refine-inspector');
      // 关键帧菱形：点一下打帧 → 高亮（.on）且提示改为「删除」；再点一下删除
      const kf = await firstVisible([win.locator('.rf-insp .kf-toggle:not([disabled])')], 3000);
      if (!kf) throw new Error('属性面板没有关键帧按钮');
      const box = await kf.boundingBox();
      const tip0 = await kf.getAttribute('title');
      await kf.click();
      await win.waitForTimeout(500);
      const kf2 = win.locator('.rf-insp .kf-toggle').first();
      const on = await kf2.evaluate((b) => b.classList.contains('on'));
      const tip1 = await kf2.getAttribute('title');
      await kf2.hover().catch(() => {});
      await shot('04b-keyframe-on');
      log('关键帧按钮', JSON.stringify({ size: box && [Math.round(box.width), Math.round(box.height)], tip0, tip1, on }));
      await kf2.click();
      await win.waitForTimeout(300);
      return !!(on && box && box.width >= 24 && /删除/.test(tip1 || '') && /添加/.test(tip0 || ''));
    });

    await check('05 播放', async () => {
      await win.evaluate(() => document.activeElement && document.activeElement.blur && document.activeElement.blur());
      const readPlayhead = () => win.evaluate(() => {
        const timeEl = document.querySelector('.tl-head-time, .pv-time');
        const headEl = document.querySelector('.tl-playhead');
        return {
          text: timeEl ? (timeEl.textContent || '').trim() : '',
          x: headEl ? Math.round(headEl.getBoundingClientRect().x * 10) / 10 : null,
        };
      });
      const before = await readPlayhead();
      await win.keyboard.press('Space');
      await win.waitForTimeout(1500);
      await win.keyboard.press('Space');
      const after = await readPlayhead();
      await shot('05-refine-playing');
      log('播放头', JSON.stringify({ before, after }));
      const textMoved = !!(before.text && after.text && before.text !== after.text);
      const xMoved = before.x != null && after.x != null && after.x > before.x + 1;
      if (!textMoved && !xMoved) throw new Error(`按空格播放后播放头未移动（before=${JSON.stringify(before)}，after=${JSON.stringify(after)}）`);
      return true;
    });

    await check('05b 分割 / 定格 / 倒放', async () => {
      const block = await firstVisible([win.locator('[data-lane="video"] [data-clip-id]'), win.locator('[data-clip-id]')], 3000);
      // 把播放头放到第一个片段中间
      if (block) {
        const bb = await block.boundingBox();
        if (bb) {
          await block.click({ position: { x: Math.max(4, bb.width * 0.5), y: Math.max(4, bb.height * 0.5) } });
          const ruler = win.locator('.tl-ruler').first();
          const rb = (await ruler.count()) ? await ruler.boundingBox() : null;
          if (rb) await win.mouse.click(bb.x + bb.width * 0.5, rb.y + rb.height / 2);
          await win.waitForTimeout(300);
        }
      }
      const countClips = () => win.locator('[data-clip-id]').count();
      const before = await countClips();
      const did = [];
      if (await clickAny([byLabel('分割'), byRole('button', '分割')], 2000)) did.push('分割');
      else { await win.keyboard.press('Control+KeyB'); did.push('分割(快捷键)'); }
      await win.waitForTimeout(500);
      const afterSplit = await countClips();
      await shot('05b-split');
      // 播放头挪到第一个片段内部（分割后正好在切点上），再定格
      {
        const c0 = win.locator('[data-clip-id]').first();
        const cb = (await c0.count()) ? await c0.boundingBox() : null;
        const rb = await win.locator('.tl-ruler').first().boundingBox().catch(() => null);
        if (cb && rb) await win.mouse.click(cb.x + cb.width * 0.4, rb.y + rb.height / 2);
        await win.waitForTimeout(300);
      }
      if (await clickAny([win.locator('[aria-label^="定格"]:not([disabled])')], 2000)) did.push('定格');
      else { await win.locator('[data-clip-id]').first().click({ button: 'right' }).catch(() => {}); await win.waitForTimeout(300); if (await clickAny([win.locator('[role="menuitem"]').filter({ hasText: '定格' })], 1500)) did.push('定格(右键)'); else await closeOverlays(); }
      await win.waitForTimeout(400);
      await win.locator('[data-clip-id]').first().click().catch(() => {});
      await win.waitForTimeout(300);
      await win.waitForTimeout(500);
      if (await clickAny([win.locator('[aria-label^="倒放"]:not([disabled])')], 2000)) did.push('倒放');
      else { await win.locator('[data-clip-id]').first().click({ button: 'right' }).catch(() => {}); await win.waitForTimeout(300); if (await clickAny([win.locator('[role="menuitem"]').filter({ hasText: '倒放' })], 1500)) did.push('倒放(右键)'); else await closeOverlays(); }
      await win.waitForTimeout(500);
      await shot('05c-freeze-reverse');
      log('剪辑操作', did.join('、'), `片段数 ${before} → ${afterSplit} → ${await countClips()}`);
      return afterSplit > before && did.length >= 3;
    });

    /** 预览画布签名：能读像素就读像素，否则对画布截图 */
    await check('05e 点选文字轨文字并在属性面板编辑', async () => {
      await closeOverlays();
      const t = await firstVisible([win.locator('[data-lane="text"] .tl-text')], 4000);
      if (!t) throw new Error('文字轨上没有文字');
      await t.click();
      await win.waitForTimeout(600);
      const box = await firstVisible([win.locator('.rf-insp textarea.insp-text'), win.locator('textarea.insp-text')], 4000);
      if (!box) throw new Error('属性面板没有出现文字编辑框');
      const NEW = '烟测改字 OK';
      await box.click();
      await box.fill(NEW);
      await win.keyboard.press('Control+Enter');
      await win.waitForTimeout(700);
      const label = await win.locator('[data-lane="text"] .tl-text').filter({ hasText: NEW }).count();
      await shot('05e-text-edit');
      log('文字编辑', `时间线上显示新文字的片段数 ${label}`);
      return label > 0;
    });

    await check('08 设置', async () => {
      if (!(await clickAny([byLabel('设置'), byRole('button', '设置')], 3000))) return false;
      await win.waitForTimeout(1000);
      await shot('08-settings');
      await closeOverlays();
      return true;
    });

    await check('09 导出对话框', async () => {
      await win.waitForTimeout(800);
      if (!(await clickAny([win.locator('[data-tour="export"]'), byRole('button', '导出', true)], 4000))) throw new Error('找不到导出按钮');
      await win.waitForTimeout(900);
      await shot('09-export');
      await closeOverlays();
      return true;
    });

    await check('10 首页导入本地视频并替换时间线素材', async () => {
      await closeOverlays();
      await win.getByRole('button', { name: '返回首页' }).click();
      for (const label of ['新建项目', '导入项目文件']) {
        if (await win.getByRole('button', { name: label, exact: true }).count()) throw new Error(`首页仍有「${label}」按钮`);
      }
      const fixture = path.join(ROOT, 'e2e', 'render-harness', 'assets', 'clock.mp4');
      await app.evaluate(({ dialog }, file) => {
        dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] });
      }, fixture);
      const start = win.getByRole('button', { name: '导入素材开始剪辑' });
      await start.click();
      const setup = win.getByRole('dialog', { name: '新建项目' });
      await setup.getByRole('button', { name: '取消', exact: true }).click();
      await setup.waitFor({ state: 'hidden' });
      await start.waitFor();
      await start.click();
      await setup.getByRole('radio', { name: /经典 4:3/ }).click();
      const rates = setup.getByRole('radiogroup', { name: '帧率' });
      if (await rates.getByRole('radio').count() !== 5) throw new Error('帧率应有五档');
      await rates.getByRole('radio', { name: '50 fps', exact: true }).click();
      if (await rates.getByRole('radio', { name: '50 fps', checked: true }).count() !== 1) throw new Error('没有选中 50 fps');
      if (await setup.locator('.np-check').count() || await setup.getByText('画面从哪里来？', { exact: true }).count()) throw new Error('新建项目仍有旧版的勾或素材来源说明');
      await shot('10-new-project');
      await setup.getByRole('button', { name: '创建项目', exact: true }).click();
      await win.getByTitle('画幅 · 分辨率 · 帧率').filter({ hasText: /4:3.*50fps/ }).waitFor();
      const clip = win.locator('[data-lane="video"] [data-clip-id]').first();
      await clip.waitFor({ timeout: 15000 });
      await clip.click();
      const image = path.join(ROOT, 'e2e', 'render-harness', 'assets', 'test.png');
      await app.evaluate(({ dialog }, file) => {
        dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] });
      }, image);
      await win.getByRole('button', { name: '替换为本地素材' }).click();
      await win.getByRole('button', { name: /撤销：替换素材/ }).first().waitFor({ timeout: 15000 });
      return true;
    });


    await check('11 参考拆片、Agent 写入分镜、确认组装与撤销', async () => {
      const fixture = path.join(ROOT, 'e2e', 'render-harness', 'assets', 'clock.mp4');
      await app.evaluate(({ dialog }, file) => {
        dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] });
      }, fixture);
      const open = win.getByRole('button', { name: '脚本与分镜', exact: true });
      await open.click();
      const panel = win.getByRole('dialog', { name: '脚本与分镜' });
      await panel.getByRole('button', { name: '拆片参考视频（可选）', exact: true }).click();
      await panel.locator('.ep-reference-note').waitFor({ timeout: 20000 });
      await panel.getByRole('button', { name: '保存方案', exact: true }).click();
      await panel.waitFor({ state: 'hidden' });
      await win.getByRole('button', { name: '已保存', exact: true }).waitFor({ timeout: 10000 });
      const watch = await win.getByRole('button', { name: 'Live Watch' }).getAttribute('title');
      const watched = watch.split('\n')[1].replace(/^(监听路径：|Watching: )/, '');
      const cli = path.join(ROOT, 'bin', 'frameflow.mjs');
      const run = (args, input) => JSON.parse(execFileSync(process.execPath, [cli, ...args, '--json'], { encoding: 'utf8', input }));
      const current = run(['inspect', watched]);
      if (!current.brief.referenceSummary?.includes('镜')) throw new Error('Agent 无法读取已保存的参考拆片');
      const asset = current.assets.find(item => item.kind === 'video');
      const ops = JSON.stringify([{ type: 'setEditingPlan', script: '已经定稿的脚本',
        shots: [{ title: '选中的实拍片段', assetId: asset.id, sourceIn: 0.5, sourceOut: 2, caption: '定稿字幕' }] }]);
      const args = ['apply', watched, '--stdin', '--agent', 'Codex', '--label', '写入定稿分镜'];
      if (!run([...args, '--dry-run'], ops).ok || !run(args, ops).ok) return false;
      if (run(['inspect', watched]).clips[0].assetId !== current.clips[0].assetId) throw new Error('写入方案不应改动时间线');
      await open.click();
      await win.waitForFunction(() => document.querySelector('.editing-plan textarea')?.value === '已经定稿的脚本', null, { timeout: 10000 });
      await shot('11-editing-plan');
      await panel.getByRole('button', { name: '确认并组装初剪', exact: true }).click();
      await panel.getByRole('button', { name: '确认替换主视频轨', exact: true }).click();
      await panel.waitFor({ state: 'hidden' });
      const track = win.locator('[data-lane="text"]');
      await track.getByText('定稿字幕', { exact: true }).waitFor({ timeout: 10000 });
      await win.keyboard.press('Control+z');
      await track.getByText('定稿字幕', { exact: true }).waitFor({ state: 'hidden', timeout: 10000 });
      return true;
    });

    await check('12 已运行的 Cine 切回 Agent 工作区并保留原工程', async () => {
      await app.evaluate(({ app }, workspace) => app.emit('second-instance', {}, [], workspace, { workspace }), agentWorkspace);
      await win.getByTitle(agentDataRoot, { exact: true }).waitFor();
      if (await win.locator('.proj-card').count()) throw new Error('Agent 工作区不应看到其他工作区的工程');
      await win.getByRole('button', { name: '使用已保存的工作区', exact: true }).click();
      await win.getByTitle(chosenWorkspace, { exact: true }).waitFor();
      await win.getByRole('button', { name: /clock/ }).first().waitFor();
      return true;
    });

  }
} catch (e) {
  errors.push('[e2e] ' + e.message);
  await shot('99-failure').catch(() => {});
} finally {
  const state = await win.evaluate(() => {
    const el = document.querySelector('#root');
    return { text: el ? el.innerText.slice(0, 300) : '' };
  }).catch(() => ({}));
  log('页面文字片段：', JSON.stringify(state.text || ''));
  await app.close().catch(() => {});
  fs.writeFileSync(path.join(SHOTS, 'errors.json'), JSON.stringify({ errors, warnings, results }, null, 2));
  console.log('\n[e2e] 检查点：');
  for (const r of results) console.log(`  ${r.ok ? '✔' : '✘'} ${r.name} (${r.ms}ms)${r.error ? ' — ' + r.error : ''}`);
  if (warnings.length) { console.log('\n[e2e] 警告：'); for (const w of warnings) console.log('  - ' + w); }
  if (errors.length) { console.log('\n[e2e] 发现错误：'); for (const e of errors) console.log('  - ' + e); process.exitCode = 1; } else log('无错误');
  for (const dir of [userData, dataRoot, agentWorkspace, chosenWorkspace]) {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
  }
}
