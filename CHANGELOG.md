# Changelog

All notable changes to **Frameflow** are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## Cine 工作台改动清单 · 2026-12-01

以 Frameflow 2.1.0 为基线。Cine 是用户和外部 Agent 共用的本地剪辑工作台。用户在 Cine 导入、预览和精修，在自己的 Agent 对话里商量、确认并下达剪辑指令。Agent 通过 CLI 或 MCP 读取和修改同一个工程。

### 删除的入口

| 删除项 | 原因 |
| --- | --- |
| 桌面主界面的「创作／精修／拆片库」切换、对应快捷键、内置 AI 导演和 AI 精修入口 | 打开工程就进入剪辑工作台。讨论、模型和工具调用由用户的 Agent 管理。 |
| 首页并列的「新建项目」「导入项目文件」按钮和旧引导卡片 | 首页只保留一个新建动作「导入素材开始剪辑」。最近项目和系统打开工程文件的方式仍可用。 |
| 设置里的内置模型、生成服务、语音识别和素材服务配置入口，以及启动时的模型环境提示 | 素材与工程管理留在 Cine，外部 Agent 自己管理模型、凭据和联网行为。 |
| 新项目里的画幅选中勾、「画面从哪里来？」说明和 AI 配置提示 | 只保留创建工程时要作的决定。画幅卡片继续用高亮显示选中状态。 |
| 「聚焦此段」的自动放大、两侧压暗和段内循环行为 | 所选时间区间现在用于告诉 Agent 要改哪里。 |

### 修改的功能

| 修改项 | 做法和原因 |
| --- | --- |
| 品牌和工作站视觉 | 桌面窗口、顶栏、首页与图标采用 Cine 品牌。精简深色界面、控件、检查器、素材区、轨道和底栏，让素材、预览和时间线更容易辨认。 |
| 素材导入与新建 | 先选视频、图片或音频，再确认项目名、画幅和帧率。帧率用 `24 / 25 / 30 / 50 / 60 fps` 五档横条，创建后把素材加到时间线。 |
| 工程和工作区 | 首页展示工作区、目录选择和该目录的最近项目。从 Agent 启动时可用会话目录下的 `Cine` 子目录。切换工程前先保存已有编辑，工作区各自管理工程和缓存。 |
| 时间线与属性调节 | 精简轨道和片段视觉，改善滑块拖动手感、数值直输、双击复位和时间线缩放。多轨剪辑、调色、字幕、音频、撤销、版本历史和导出沿用现有剪辑引擎。 |
| 参考拆片 | 入口移至「脚本与分镜」。用户可指定本地参考视频，提取切镜和节奏信息，结果随方案保存，供 Agent 和用户共同查看。 |
| 咖啡店示例 | 探测实际可用的实拍资源，缺少资源时以预演占位。第 5 镜更换为同主题、可商用的来源，修正下载脚本写临时文件时的 MP4 格式参数。 |
| 导出面板 | 在编辑器启动时加载导出面板，修复连续操作后首开导出面板可能延迟出现的问题。 |

### 新增的功能

| 新增项 | 原因 |
| --- | --- |
| 「打开 Cine」的 Agent 启动方式 | 已配置技能的本机 Agent 可以从对话启动 Cine，传入会话工作区，并复用已打开的窗口。 |
| 「脚本与分镜」面板和 `setEditingPlan` | 把创作意图、分镜、素材入点和出点、字幕、旁白稿保存在工程中，便于 Agent 写入、用户核对。保存方案和应用到时间线是两个操作。 |
| 可编辑的初剪 | Cine 可按确定的分镜组装主视频轨和分镜字幕，结果可撤销。Agent 也可通过现有原子编辑操作组装时间线，让最终剪辑动作发生在用户自己的 Agent 会话内。 |
| 底栏 Agent 状态 | 默认显示「Agent 在等待指示」。CLI 的 `agent-status` 和 MCP 的 `frameflow_agent_status` 可发布当前动作，如「正在修改第二镜时长」。状态清除或超时后回到等待。 |
| 「交给 Agent 修改」 | 框选时间区间或右键标记片段后，CLI 和 MCP 的工程检查结果会带上 `agentRange`，含时间区间和片段 ID。用户回到对话就能说「改这段」。 |
| 发布前验证覆盖 | 增加方案校验与初剪撤销、滑块拖动、工作区切换、Agent 状态和区间标记的测试，验证从工程操作到桌面同步的路径。 |

### 当前范围

- 对话和剪辑指令由用户自己的 Agent 承担。Cine 使用 Live Watch 展示已提交的工程更改，通过状态条展示 Agent 主动报告的进度。
- 目前还没有独立的 Agent「按方案组装」命令。Agent 可以用现有的编辑操作完成同一任务。直接渲染成片仍通过桌面导出。
- Token Pay 属于后续接入工作。个人工程、素材、缓存和本机设置不随源码分发。

## [2.1.0] — 2026-11 — The Agent-Embeddable Desktop Video Workstation

### Added — Phase 1: Neutral AI Ecosystem, Bilingual UI & Automated Releases
- **Neutral Multi-API Presets (`electron/lib/aiPresets.cjs`):** First-class default presets for **OpenAI**, **DeepSeek**, **Anthropic Claude** (native `/v1/messages` API), **Google Gemini**, **OpenRouter**, **Volcengine Ark**, and keyless local **Ollama** / **LM Studio** (loopback-scoped via `isLocalKeylessUrl`), with clean protocol translation and automatic offline fallback.
- **Equal-Footing Opt-In Local Agent CLIs (`electron/lib/agentCli.cjs`):** Unified opt-in support for **Claude Code (`claude`)**, **Codex CLI (`codex`)**, and **Gemini CLI (`gemini`)** with UNC/realpath executable validation, anti-flag-injection model validation, safe Windows `.cmd` shim resolution, and process-tree abort cleanup — treated on equal footing and strictly opt-in so configured API presets are never silently hijacked.
- **Bilingual Desktop UI (`src/ui/i18n.js`):** Full live switching between **English (`en-US`)** and **Simplified Chinese (`zh-CN`)** from both the TopBar toggle and Settings dialog, persisted in `settings.json` with zero restart required.
- **Automated Windows Release Pipeline (`.github/workflows/windows-release.yml`):** Tag-triggered (`v*`) and `workflow_dispatch` GitHub Actions workflow on `windows-latest` (Node 24) building and auditing the Windows x64 **NSIS installer**, **Portable `.exe`**, and **`SHA256SUMS.txt`** checksum manifest (including LGPL v3 FFmpeg verification, 5 Electron Fuses, and ASAR hygiene checks).

### Added — Phase 2: Outside-In Coding-Agent Integration
- **Headless Agent CLI (`bin/frameflow.mjs`):** Zero-dependency Node.js ESM CLI (`frameflow` bin) operating directly on `src/engine/` and `src/ai/` with deterministic `--json` output, `lintOps` → `applyOps` → `diffProject` → `needsConfirm` safety gates, atomic `.bak.ffproj` backups, and `meta.lastAgentEdit` stamps across `init`, `inspect`, `ops-schema`, `storyboard`, `apply`, `breakdown`, `stock search`, `export-srt`, `export-plan`, and `doctor`.
- **Desktop Live Watch (`electron/lib/projectWatch.cjs`):** Pure Node.js watcher monitoring the active project's parent directory by exact filename (Windows atomic-rename compatible), suppressing self-write echoes via SHA-256 content digests, enforcing UNC/symlink rejection, hot-reloading the desktop timeline and preview in **`<100ms`**, and pushing a native undo snapshot so **`Ctrl+Z`** cleanly reverts any agent edit.
- **Cross-Host Agent Skill & Opt-In Thin MCP (`skills/frameflow/SKILL.md`, `bin/frameflow-mcp.mjs`, `docs/AGENT-INTEGRATION.md`):** Zero-hardcoded-path `SKILL.md` for Antigravity, Claude Code, Codex CLI, Gemini CLI, OpenCode, and PI, paired with an optional zero-dependency thin stdio MCP server (`frameflow-mcp` bin; 6 minimal typed tools, `Content-Length` + `ndjson` framing, `--readonly` mode) and end-to-end integration guide.

### Changed
- **Documentation & Vector Architecture Diagrams:** Refreshed `README.md`, `README.zh-CN.md`, `docs/ARCHITECTURE.md`, and light/dark `docs/images/architecture-{dark,light}.svg` diagrams to reflect v2.1.0 Agent CLI/MCP, Live Watch, neutral AI/CLI providers, bilingual UI, and automated Windows releases.

## [2.0.1] — 2026-11 — Stabilization & Open-Source Release Prep

### Added
- **Repository & Bilingual Documentation Presence:** Flagship English `README.md` and Simplified Chinese `README.zh-CN.md`, `docs/ARCHITECTURE.md`, `docs/PRIVACY.en.md`, standard MIT `LICENSE`, `CONTRIBUTING.md`, `SECURITY.md`, `CHANGELOG.md`, and theme-adaptive light/dark vector diagrams (`hero-{dark,light}.svg`, `workflow-{dark,light}.svg`, `architecture-{dark,light}.svg`).
- **Continuous Integration & Full E2E Coverage:** Automated CI checks alongside 56 Node unit/integration test suites (694 passing offline tests + 1 opt-in gated live network test), renderer builds, smoke E2E, and full import-to-FFprobe export verification.

### Changed & Stabilized
- **Export Pipeline Reliability:** Stabilized Web Worker JPEG frame encoding (`jpegEncoder.worker.js`), bounded 32-frame backpressure into FFmpeg `image2pipe`, explicit BT.601 full-range → BT.709 limited-range color tagging, hardware encoder trial probing (`h264_nvenc`, `h264_qsv`, `h264_amf`, `h264_mf`), and automatic mid-export CPU fallback.
- **Electron Security & Crash Hardening:** Enforced `contextIsolation` + `sandbox` + `app.enableSandbox()`, strict production CSP (`connect-src 'self' ffmedia:` with `https:` limited to `img-src`/`media-src` previews), `isTrustedSender` IPC validation, allowlisted `ffmedia://` streaming, 18-extension `ALLOWED_OPEN_EXT` allowlist with fail-closed `realpath`/UNC/trailing dot-or-space checks in `shell:openPath`, async DNS SSRF protection and trusted-host auth guards (`urlSafety.cjs`), `running.lock` heartbeat crash detection, graceful close-flush handling, and automated post-pack verification of all 5 Electron Fuses.
- **LGPL v3 FFmpeg Packaging:** Replaced static GPL binaries in packaged releases with SHA-256-verified BtbN `win64-lgpl-shared` FFmpeg builds (`resources/ffmpeg/`), guarded by `scripts/after-pack.cjs` and `scripts/check-artifacts.mjs`.

## [2.0.0] — 2026-11

### Added
- **Create Workspace (`创作`):** Conversational AI Director, Creative Brief editor, structured Shot Storyboard, animated Canvas2D Previz with camera/lighting HUD, AI image generation (Volcengine Ark Seedream / OpenAI-compatible), AI video generation across 8 cloud providers (`seedance`, `runway`, `luma`, `kling`, `minimax`, `veo`, `sora`, `fal`) plus local `mock` mode, and One-Click First Cut timeline assembly.
- **Refine Workspace (`精修`):** Multi-track NLE timeline (main video track, 4 PiP/overlay tracks, multi-row text & captions, multi-clip audio with waveforms & beat markers), unified Canvas2D compositor with 14 color looks, 10 camera motions, 16 transitions, 8 FX, masks, blend modes, keyframes, speed curves, range-focused AI natural-language editing, and offline Chinese NLP fallback.
- **Breakdown Library (`拆片库`):** Single-pass `worker_threads` video analyzer with adaptive cut/dissolve detection, MMCQ dominant color extraction, loudness/motion/beat curves, optional AI vision shot tagging, and 70 built-in offline Technique Cards.
- **Speech-to-Captions (ASR):** Local on-demand `whisper.cpp` (ggml models) and cloud OpenAI Whisper API transcription with sentence segmentation and SRT export.
- **Zero-Key Stock & Sample Library:** Built-in Wikimedia Commons, Openverse, Internet Archive, and NASA search (plus opt-in Pexels/Pixabay and consent-gated `yt-dlp`), bundled Mixkit "Morning Coffee" sample project, and 23 CC0 music/SFX tracks.
- **AIGC Compliance & Licensing:** Optional GB 45438-2025 visible AI corner badge, implicit `AIGC` metadata tagging for MP4/MOV/MP3, and automatic media license attribution export.
