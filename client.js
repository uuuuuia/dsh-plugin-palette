/**
 * @local/palette - browser half.
 *
 * Registers one frame-wide surface into the Web GUI:
 *
 *   shell.overlay     a colour palette chip that stays on screen through every panel and
 *                     session switch; expanding it opens an Aseprite-style picker with an
 *                     SV square, a hue strip, RGB / HSV / HSL modes, a HEX field, screen
 *                     picking and multi-page colour sets.
 *
 * Loaded by the DSH web module host (window.__ModuleLoader__); React comes from the shell.
 */

window.__ModuleLoader__.load({
  id: 'dsh-plugin-palette',
  factory: (require) => {
    var module = { exports: {} }
    var exports = module.exports
    Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' })

    const React = require('react')
    const h = React.createElement
    const { useEffect, useRef, useState, useSyncExternalStore } = React

    /** Locale namespace and slot key shared by both halves. */
    const NS = 'palette'

    /** Host route family. */
    const API = '/api/dsh-palette'

    /** Where the palette is remembered between page loads. */
    const PALETTE_KEY = 'dsh.palette.v1'

    /** One-time read of the key the palette used before it became its own bundle. */
    const LEGACY_PALETTE_KEY = 'ether-workbench.palette.v1'

    /** Nearest-neighbour zoom applied to one magnifier frame, in CSS pixels per screen pixel. */
    const LENS_ZOOM = 10

    /** One colour set keeps at most this many swatches. */
    const LIBRARY_MAX = 24

    /* ---------------------------------------------------------------- text */

    const zh = {
      paletteTitle: '色板',
      paletteOpen: '打开色板',
      paletteCollapse: '收起色板',
      paletteCopy: '复制颜色',
      paletteSwapSkin: '把当前颜色换成色板背景（再点换回）',
      paletteAdd: '加入常用色',
      libraryTitle: '色板库',
      libraryExpand: '展开色板库',
      libraryCollapse: '收起色板库',
      libraryNewPage: '新建一页',
      libraryPagesSuffix: '页',
      librarySort: '按渐变整理本页（锁定项不动）',
      librarySortShort: '整理',
      libraryPageShort: '页',
      libraryAdd: '把当前颜色加入本页',
      libraryMovePage: '长按拖动调整页的顺序',
      libraryDeletePage: '删除这一页',
      libraryDeleteAsk: '删除整页？',
      libraryDeleteYes: '删除',
      libraryDeleteNo: '取消',
      swatchHint: '右键锁定/解锁；长按可拖动（可跨页），拖出卡片删除',
      paletteDrag: '拖动标题栏移动色板，双击复位',
      pickScreen: '屏幕取色',
      pickScreenHint: '左键：实时取色 · 右键：冻结画面取色',
      pickColorFailed: '取色失败',
      overlayOpening: '正在打开冻结取色器…',
      lensWaiting: '正在读取屏幕…',
      lensHint: '把鼠标移到目标位置停住，让中心方框对准颜色，按 Enter 取色，Esc 取消',
      lensHintClick: '左键直接取色（这次点击不会传给下层窗口）；右键或 Esc 取消',
      lensHintFrozen: '冻结画面：移动鼠标对准中心方框，按 Enter 取色，Esc 取消',
      lensHintFrozenClick: '冻结画面：左键取色（这次点击不会传给下层窗口）；右键或 Esc 取消',
      lensEnterHint: '按 Enter 也可以取色',
      lensCancel: '取消',
      svLabel: '饱和度与明度',
      hexLabel: 'HEX',
      invalidHex: '需要 3 位或 6 位十六进制',
      channelsR: 'R',
      channelsG: 'G',
      channelsB: 'B',
      channelsH: 'H',
      channelsS: 'S',
      channelsV: 'V',
      channelsL: 'L',
      modeRgb: 'RGB',
      modeHsv: 'HSV',
      modeHsl: 'HSL',
    }

    const en = {
      paletteTitle: 'Palette',
      paletteOpen: 'Open palette',
      paletteCollapse: 'Collapse palette',
      paletteCopy: 'Copy colour',
      paletteSwapSkin: 'Use the current colour as the palette background (click again to swap back)',
      paletteAdd: 'Add to swatches',
      libraryTitle: 'Colour sets',
      libraryExpand: 'Expand colour sets',
      libraryCollapse: 'Collapse colour sets',
      libraryNewPage: 'New page',
      libraryPagesSuffix: 'pages',
      librarySort: 'Sort this page for a smooth gradient (locked stay put)',
      librarySortShort: 'Sort',
      libraryPageShort: 'page',
      libraryAdd: 'Add the current colour to this page',
      libraryMovePage: 'Hold and drag to reorder pages',
      libraryDeletePage: 'Delete this page',
      libraryDeleteAsk: 'Delete this page?',
      libraryDeleteYes: 'Delete',
      libraryDeleteNo: 'Cancel',
      swatchHint: 'Right-click to lock; hold to drag (across pages); drop outside the card to remove',
      paletteDrag: 'Drag the title bar to move the palette; double-click to reset',
      pickScreen: 'Pick from screen',
      pickScreenHint: 'Left-click: live picker · right-click: frozen frame',
      pickColorFailed: 'Could not pick a colour',
      overlayOpening: 'Opening the frozen picker…',
      lensWaiting: 'Reading the screen…',
      lensHint: 'Point at the colour and line it up with the centre square; press Enter to take it, Esc cancels',
      lensHintClick: 'Left-click takes the colour and swallows that click; right-click or Esc cancels',
      lensHintFrozen: 'Frozen frame: point at the colour, press Enter to take it, Esc cancels',
      lensHintFrozenClick: 'Frozen frame: left-click takes the colour and swallows that click; right-click or Esc cancels',
      lensEnterHint: 'Enter also takes the colour',
      lensCancel: 'Cancel',
      svLabel: 'Saturation and value',
      hexLabel: 'HEX',
      invalidHex: 'Use 3 or 6 hex digits',
      channelsR: 'R',
      channelsG: 'G',
      channelsB: 'B',
      channelsH: 'H',
      channelsS: 'S',
      channelsV: 'V',
      channelsL: 'L',
      modeRgb: 'RGB',
      modeHsv: 'HSV',
      modeHsl: 'HSL',
    }

    /** The active dictionary function; `apply` replaces it with the locale binding. */
    let translate = (key) => (zh[key] === undefined ? key : zh[key])

    /** The Client plugin context, captured by `apply` for the folder picker. */
    let pluginContext = null

    /**
     * Translate one key with `{name}` interpolation.
     * @param key - dictionary key.
     * @param vars - interpolation values.
     */
    function t(key, vars) {
      let text
      try {
        text = translate(key)
      } catch {
        text = zh[key]
      }
      if (typeof text !== 'string') text = key
      if (vars === undefined) return text
      return text.replace(/\{(\w+)\}/g, (match, name) => (vars[name] === undefined ? match : String(vars[name])))
    }

    /** Re-render trigger for locale changes. */
    const localeVersion = createStore(0)

    /** Subscribe the calling component to locale revisions. */
    function useLocaleTick() {
      return useStore(localeVersion)
    }

    /* --------------------------------------------------------------- theme */

    const C = {
      base: 'var(--dsw-alias-bg-base, #ffffff)',
      layer1: 'var(--dsw-alias-bg-layer-1, #ffffff)',
      layer2: 'var(--dsw-alias-bg-layer-2, #f4f5f7)',
      overlay: 'var(--dsw-alias-bg-overlay, #ffffff)',
      border1: 'var(--dsw-alias-border-l1, #eceef1)',
      border2: 'var(--dsw-alias-border-l2, #dfe3e8)',
      primary: 'var(--dsw-alias-label-primary, #1f2329)',
      secondary: 'var(--dsw-alias-label-secondary, #5f6673)',
      tertiary: 'var(--dsw-alias-label-tertiary, #8a919c)',
      brand: 'var(--dsw-alias-brand-primary, #2f6feb)',
      error: 'var(--dsw-alias-state-error-primary, #b42318)',
      mono: 'var(--dsw-font-mono, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace)',
    }

    const CSS = `
.ew-root * { box-sizing: border-box; }
.ew-root { font-family: inherit; }
.ew-panel { position: relative; display: flex; flex-direction: column; height: 100%; min-height: 0; background: ${C.base}; color: ${C.primary}; font-size: 13px; }
.ew-head { flex: 0 0 auto; display: flex; align-items: center; flex-wrap: wrap; gap: 8px 10px; padding: calc(var(--dsh-frame-top-clearance, 0px) + 12px) 16px 12px; border-bottom: 1px solid ${C.border1}; }
.ew-brand { display: flex; align-items: baseline; gap: 8px; min-width: 0; }
.ew-brand-name { font-size: 13.5px; font-weight: 600; white-space: nowrap; }
.ew-brand-sub { font-size: 11px; color: ${C.secondary}; white-space: nowrap; }
.ew-crumbs { display: flex; align-items: center; gap: 1px; flex: 1 1 220px; min-width: 0; overflow: hidden; }
.ew-crumb { border: 0; background: transparent; color: ${C.secondary}; font: inherit; font-size: 12px; line-height: 18px; padding: 3px 5px; border-radius: 5px; cursor: pointer; white-space: nowrap; max-width: 190px; overflow: hidden; text-overflow: ellipsis; }
.ew-crumb:hover { background: ${C.layer2}; color: ${C.primary}; }
.ew-crumb[data-current='true'] { color: ${C.primary}; }
.ew-crumb-sep { color: ${C.tertiary}; font-size: 11px; padding: 0 1px; }
.ew-actions { display: flex; align-items: center; gap: 6px; margin-left: auto; }
.ew-btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 28px; padding: 0 10px; border: 1px solid ${C.border2}; border-radius: 7px; background: ${C.layer1}; color: ${C.primary}; font: inherit; font-size: 12.5px; line-height: 1; cursor: pointer; white-space: nowrap; }
.ew-btn:hover { background: ${C.layer2}; }
.ew-btn:focus-visible { outline: 2px solid ${C.brand}; outline-offset: 1px; }
.ew-btn[data-primary='true'] { background: ${C.brand}; border-color: transparent; color: #ffffff; }
.ew-btn[data-primary='true']:hover { filter: brightness(1.06); }
.ew-btn[data-icon='true'] { padding: 0 8px; }
.ew-btn[aria-pressed='true'] { background: ${C.layer2}; }
.ew-btn:disabled { opacity: .55; cursor: default; }
.ew-body { flex: 1 1 auto; display: flex; min-height: 0; }
.ew-views { flex: 1 1 auto; display: flex; min-height: 0; }
.ew-view { flex: 1 1 0; min-width: 0; min-height: 0; display: flex; flex-direction: column; }
.ew-view[data-active='false'] { display: none; }
.ew-viewswitch { display: flex; gap: 2px; padding: 2px; border-radius: 7px; background: ${C.layer2}; }
.ew-viewswitch button { height: 24px; padding: 0 10px; border: 0; border-radius: 5px; background: transparent; color: ${C.secondary}; font: inherit; font-size: 12px; cursor: default; }
.ew-viewswitch button[data-active='true'] { background: ${C.layer1}; color: ${C.primary}; box-shadow: 0 1px 2px rgba(0, 0, 0, .1); }
.ew-head-path { flex: 1 1 220px; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; color: ${C.secondary}; }
.ew-recipe-frame { flex: 1 1 auto; width: 100%; height: 100%; min-height: 0; border: 0; display: block; background: #0f0c1a; }
.ew-tree-pane { flex: 0 0 304px; min-width: 200px; max-width: 46%; display: flex; flex-direction: column; min-height: 0; border-right: 1px solid ${C.border1}; }
.ew-tree-tools { flex: 0 0 auto; display: flex; align-items: center; gap: 6px; padding: 6px 8px; border-bottom: 1px solid ${C.border1}; }
.ew-tree-tools-label { font-size: 11px; color: ${C.secondary}; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1 1 auto; }
.ew-tree-scroll { flex: 1 1 auto; overflow: auto; padding: 4px 6px 14px; scrollbar-width: thin; }
.ew-row { display: flex; align-items: center; gap: 6px; width: 100%; height: 26px; padding: 0 8px 0 6px; border: 0; border-radius: 6px; background: transparent; color: ${C.primary}; font: inherit; font-size: 12.5px; text-align: left; cursor: default; }
.ew-row:hover { background: ${C.layer2}; }
.ew-row:focus-visible { outline: 2px solid ${C.brand}; outline-offset: -2px; }
.ew-row[data-active='true'] { background: ${C.layer2}; background: color-mix(in srgb, ${C.brand} 15%, transparent); }
.ew-row-caret { flex: 0 0 12px; display: inline-flex; align-items: center; justify-content: center; color: ${C.tertiary}; }
.ew-row-caret svg { transition: transform .12s ease; }
.ew-row-caret[data-open='true'] svg { transform: rotate(90deg); }
.ew-row-glyph { flex: 0 0 auto; display: inline-flex; color: ${C.secondary}; opacity: .9; }
.ew-row-glyph[data-dir='true'] { color: ${C.brand}; opacity: 1; }
.ew-row-name { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ew-tree-note { padding: 4px 8px; font-size: 11.5px; line-height: 16px; color: ${C.tertiary}; }
.ew-tree-note[data-error='true'] { color: ${C.error}; }
.ew-preview { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; min-height: 0; }
.ew-pv-head { flex: 0 0 auto; display: flex; align-items: center; gap: 8px; min-height: 40px; padding: 6px 12px 6px 14px; border-bottom: 1px solid ${C.border1}; }
.ew-pv-title { flex: 1 1 auto; min-width: 0; display: flex; align-items: baseline; gap: 8px; }
.ew-pv-name { font-size: 12.5px; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ew-pv-meta { font-size: 11.5px; color: ${C.secondary}; white-space: nowrap; }
.ew-pv-actions { display: flex; align-items: center; gap: 6px; flex: 0 0 auto; }
.ew-banner { flex: 0 0 auto; padding: 6px 14px; font-size: 11.5px; color: ${C.secondary}; background: ${C.layer2}; border-bottom: 1px solid ${C.border1}; }
.ew-code-scroll { flex: 1 1 auto; min-height: 0; overflow: auto; display: flex; align-items: stretch; scrollbar-width: thin; }
.ew-gutter { position: sticky; left: 0; z-index: 1; flex: 0 0 auto; margin: 0; padding: 12px 10px 24px 14px; text-align: right; white-space: pre; font-family: ${C.mono}; font-size: 12px; line-height: 19px; color: ${C.tertiary}; background: ${C.base}; border-right: 1px solid ${C.border1}; user-select: none; }
.ew-code { margin: 0; padding: 12px 18px 24px 14px; white-space: pre; tab-size: 4; font-family: ${C.mono}; font-size: 12px; line-height: 19px; color: ${C.primary}; }
.ew-code[data-wrap='true'] { white-space: pre-wrap; overflow-wrap: anywhere; }
.ew-pv-body { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; }
.ew-image-scroll { position: relative; flex: 1 1 auto; min-height: 0; overflow: auto; display: flex; align-items: center; justify-content: center; padding: 18px; background-image: repeating-conic-gradient(rgba(128, 128, 128, .11) 0% 25%, transparent 0% 50%); background-size: 16px 16px; }
.ew-image-scroll[data-actual='true'] { align-items: flex-start; justify-content: flex-start; }
.ew-image-frame { flex: 0 0 auto; display: flex; align-items: center; justify-content: center; }
.ew-image { display: block; max-width: 100%; max-height: 100%; object-fit: contain; border-radius: 4px; box-shadow: 0 1px 6px rgba(0, 0, 0, .16); }
.ew-image-scroll[data-actual='true'] .ew-image { max-width: none; max-height: none; }
.ew-placeholder { flex: 1 1 auto; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; padding: 32px; text-align: center; color: ${C.secondary}; font-size: 12.5px; }
.ew-placeholder-icon { color: ${C.tertiary}; opacity: .7; }
.ew-empty { flex: 1 1 auto; display: flex; align-items: flex-start; justify-content: center; overflow: auto; padding: 28px 20px 40px; }
.ew-empty-card { width: min(520px, 100%); display: flex; flex-direction: column; gap: 14px; padding: 22px; border: 1px solid ${C.border1}; border-radius: 14px; background: ${C.layer1}; }
.ew-empty-title { font-size: 14px; font-weight: 600; }
.ew-empty-hint { font-size: 12.5px; line-height: 19px; color: ${C.secondary}; }
.ew-empty-row { display: flex; gap: 8px; }
.ew-input { flex: 1 1 auto; min-width: 0; height: 32px; padding: 0 10px; border: 1px solid ${C.border2}; border-radius: 8px; background: ${C.base}; color: ${C.primary}; font: inherit; font-size: 12.5px; }
.ew-input:focus-visible { outline: 2px solid ${C.brand}; outline-offset: -1px; }
.ew-recent-list { display: flex; flex-direction: column; gap: 2px; }
.ew-recent-row { display: flex; align-items: center; gap: 8px; height: 30px; padding: 0 8px; border: 0; border-radius: 7px; background: transparent; color: ${C.secondary}; font: inherit; font-size: 12px; text-align: left; cursor: pointer; }
.ew-recent-row:hover { background: ${C.layer2}; color: ${C.primary}; }
.ew-recent-path { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; direction: rtl; text-align: left; }
.ew-section-label { font-size: 11px; letter-spacing: .04em; text-transform: uppercase; color: ${C.tertiary}; }
.ew-notice { font-size: 12px; color: ${C.error}; }
.ew-notice-bar { flex: 0 0 auto; display: flex; align-items: center; gap: 8px; padding: 7px 14px; border-bottom: 1px solid ${C.border1}; background: ${C.layer2}; }
.ew-notice-text { flex: 0 1 auto; max-width: 46%; font-size: 12px; color: ${C.error}; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ew-notice-input { flex: 1 1 220px; height: 28px; font-size: 12px; }
.ew-palette { position: fixed; top: calc(var(--dsh-frame-top-clearance, 0px) + 54px); right: 16px; z-index: 30; display: flex; flex-direction: column; align-items: flex-end; gap: 8px; pointer-events: none; }
.ew-palette, .ew-palette * { -webkit-app-region: no-drag; app-region: no-drag; }
.ew-palette > * { pointer-events: auto; }
.ew-chip { display: flex; align-items: center; gap: 8px; height: 34px; padding: 0 12px 0 8px; border: 1px solid ${C.border2}; border-radius: 10px; background: ${C.overlay}; color: ${C.primary}; font: inherit; font-size: 11.5px; cursor: grab; user-select: none; touch-action: none; box-shadow: 0 4px 14px rgba(0, 0, 0, .15); }
.ew-chip:active { cursor: grabbing; }
.ew-chip:hover { border-color: ${C.tertiary}; }
.ew-chip:focus-visible { outline: 2px solid ${C.brand}; outline-offset: 2px; }
.ew-chip[data-skinned='true'] { border-color: transparent; box-shadow: none; }
.ew-chip[data-skinned='true'] .ew-chip-glyph { color: inherit; opacity: .8; }
.ew-chip-glyph { display: inline-flex; color: ${C.secondary}; }
.ew-chip-dot { width: 20px; height: 20px; border-radius: 6px; box-shadow: inset 0 0 0 1px rgba(0, 0, 0, .16); }
.ew-chip-hex { font-family: ${C.mono}; letter-spacing: .02em; }
.ew-card { width: 258px; padding: 0 10px 10px; border: 1px solid ${C.border2}; border-radius: 12px; background: ${C.overlay}; box-shadow: 0 14px 34px rgba(0, 0, 0, .2); color: ${C.primary}; }
.ew-card[data-skinned='true'] { border-color: transparent; box-shadow: none; }
.ew-card-head { display: flex; align-items: center; gap: 8px; padding: 11px 1px 8px; cursor: grab; touch-action: none; user-select: none; }
.ew-card-head:active { cursor: grabbing; }
.ew-card-title { font-size: 12px; font-weight: 600; letter-spacing: .01em; }
.ew-card-skin { position: relative; display: flex; align-items: center; align-self: stretch; flex: 1 1 auto; min-width: 18px; margin: 0 5px -8px; padding: 0 0 8px; border: 0; background: transparent; cursor: pointer; }
.ew-card-skin::before { content: ''; position: absolute; left: 0; right: 0; top: -11px; height: 11px; }
.ew-card-skin-bar { display: block; width: 100%; height: 16px; border-radius: 999px; box-shadow: inset 0 0 0 1px rgba(0, 0, 0, .18); }
.ew-card-skin:hover .ew-card-skin-bar { box-shadow: inset 0 0 0 1px rgba(0, 0, 0, .32); }
.ew-card-skin:focus-visible { outline: 2px solid ${C.brand}; outline-offset: 1px; }
.ew-card-hex { margin-left: 0; padding: 2px 0; color: ${C.secondary}; font-family: ${C.mono}; font-size: 11.5px; }
.ew-icon-btn { display: inline-flex; align-items: center; justify-content: center; width: 22px; height: 22px; padding: 0; border: 0; border-radius: 5px; background: transparent; color: ${C.secondary}; cursor: pointer; }
.ew-icon-btn:hover { background: ${C.layer2}; color: ${C.primary}; }
.ew-icon-btn:disabled { opacity: .45; cursor: default; }
.ew-icon-btn:focus-visible { outline: 2px solid ${C.brand}; outline-offset: 1px; }
.ew-sv-wrap { display: flex; gap: 8px; }
.ew-sv { position: relative; flex: 1 1 auto; aspect-ratio: 1 / 1; border-radius: 8px; cursor: crosshair; touch-action: none; overflow: hidden; }
.ew-sv:focus-visible { outline: 2px solid ${C.brand}; outline-offset: 2px; }
.ew-sv-overlay { position: absolute; inset: 0; background: linear-gradient(to top, #000, rgba(0, 0, 0, 0)), linear-gradient(to right, #fff, rgba(255, 255, 255, 0)); }
.ew-sv-thumb { position: absolute; width: 12px; height: 12px; margin: -6px 0 0 -6px; border-radius: 50%; border: 2px solid #fff; background: var(--ew-current, transparent); box-shadow: 0 0 0 1px rgba(0, 0, 0, .45); pointer-events: none; }
.ew-hue { position: relative; flex: 0 0 16px; align-self: stretch; border-radius: 8px; cursor: ns-resize; touch-action: none; background: linear-gradient(to bottom, #ff0000 0%, #ffff00 17%, #00ff00 33%, #00ffff 50%, #0000ff 67%, #ff00ff 83%, #ff0000 100%); }
.ew-hue:focus-visible { outline: 2px solid ${C.brand}; outline-offset: 2px; }
.ew-hue-thumb { position: absolute; left: -2px; right: -2px; height: 6px; margin-top: -3px; border-radius: 3px; background: #fff; box-shadow: 0 0 0 1px rgba(0, 0, 0, .4); pointer-events: none; }
.ew-tabs { display: flex; gap: 2px; padding: 2px; margin: 9px 0 6px; border-radius: 7px; background: ${C.layer2}; }
.ew-tab { flex: 1 1 0; height: 22px; border: 0; border-radius: 5px; background: transparent; color: ${C.secondary}; font: inherit; font-size: 10.5px; letter-spacing: .06em; cursor: pointer; }
.ew-tab[data-active='true'] { background: ${C.layer1}; color: ${C.primary}; box-shadow: 0 1px 2px rgba(0, 0, 0, .1); }
.ew-tab:focus-visible { outline: 2px solid ${C.brand}; outline-offset: 1px; }
.ew-field { display: flex; align-items: center; gap: 8px; height: 24px; }
.ew-field-label { flex: 0 0 12px; font-size: 10.5px; color: ${C.secondary}; font-family: ${C.mono}; }
.ew-track { position: relative; flex: 1 1 auto; height: 14px; border-radius: 7px; box-shadow: inset 0 0 0 1px rgba(0, 0, 0, .12); cursor: pointer; touch-action: none; }
.ew-track:focus-visible { outline: 2px solid ${C.brand}; outline-offset: 1px; }
.ew-track-thumb { position: absolute; top: 50%; width: 12px; height: 12px; margin: -6px 0 0 -6px; border-radius: 50%; border: 2px solid #fff; background: var(--ew-current, transparent); box-shadow: 0 0 0 1px rgba(0, 0, 0, .45); pointer-events: none; }
.ew-num { flex: 0 0 42px; height: 20px; padding: 0 3px; border: 1px solid ${C.border2}; border-radius: 5px; background: ${C.base}; color: ${C.primary}; font-family: ${C.mono}; font-size: 11px; text-align: center; }
.ew-num:focus-visible { outline: 2px solid ${C.brand}; outline-offset: -1px; }
.ew-hex-row { display: flex; align-items: center; gap: 6px; margin-top: 8px; padding-top: 8px; border-top: 1px solid ${C.border1}; }
.ew-hex-label { font-size: 10.5px; letter-spacing: .04em; color: ${C.secondary}; }
.ew-hex-input { flex: 1 1 auto; min-width: 0; height: 24px; padding: 0 7px; border: 1px solid ${C.border2}; border-radius: 6px; background: ${C.base}; color: ${C.primary}; font-family: ${C.mono}; font-size: 11.5px; letter-spacing: .03em; text-transform: uppercase; }
.ew-hex-input:focus-visible { outline: 2px solid ${C.brand}; outline-offset: -1px; }
.ew-recents { display: flex; align-items: center; flex-wrap: wrap; gap: 5px; margin-top: 8px; }
.ew-swatch { width: 18px; height: 18px; padding: 0; border: 0; border-radius: 5px; box-shadow: inset 0 0 0 1px rgba(0, 0, 0, .14); cursor: pointer; }
.ew-swatch:focus-visible { outline: 2px solid ${C.brand}; outline-offset: 1px; }
.ew-swatch-add { display: inline-flex; align-items: center; justify-content: center; background: ${C.layer2}; color: ${C.secondary}; font-size: 13px; line-height: 1; }
.ew-lib { display: flex; flex-direction: column; gap: 8px; margin-top: 10px; padding-top: 8px; border-top: 1px solid ${C.border1}; }
.ew-lib-head { display: flex; align-items: center; gap: 4px; }
.ew-lib-title { display: inline-flex; align-items: center; gap: 4px; margin-right: 2px; padding: 2px 4px 2px 2px; border: 0; border-radius: 6px; background: transparent; color: ${C.primary}; font: inherit; font-size: 12.5px; font-weight: 500; cursor: pointer; }
.ew-lib-title:hover { background: ${C.layer2}; }
.ew-lib-title:focus-visible { outline: 2px solid ${C.brand}; outline-offset: 1px; }
.ew-lib-caret { display: inline-flex; color: ${C.secondary}; transition: transform .14s ease; }
.ew-lib-caret[data-open='true'] { transform: rotate(90deg); }
.ew-lib-page { margin-right: auto; font-family: ${C.mono}; font-size: 10.5px; color: ${C.tertiary}; }
.ew-lib-btn { height: 24px; min-width: 24px; padding: 0 4px; border: 0; border-radius: 6px; background: transparent; color: ${C.secondary}; font: inherit; font-size: 11.5px; line-height: 1; cursor: pointer; }
.ew-lib-btn:hover { background: ${C.layer2}; color: ${C.primary}; }
.ew-lib-btn:disabled { opacity: .45; cursor: default; }
.ew-lib-btn:focus-visible { outline: 2px solid ${C.brand}; outline-offset: 1px; }
.ew-lib-row { display: flex; flex-wrap: wrap; gap: 5px; }
.ew-lib-row .ew-swatch { position: relative; width: 18px; height: 18px; touch-action: none; }
.ew-lib-pages { display: flex; flex-direction: column; gap: 8px; max-height: 260px; overflow-y: auto; padding-right: 2px; }
.ew-lib-page-block { display: flex; flex-direction: column; gap: 6px; padding: 6px; border: 1px solid transparent; border-radius: 8px; background: ${C.layer2}; }
.ew-lib-page-block[data-dragging='true'] { opacity: .55; }
.ew-lib-page-block[data-over='true'] { border-color: ${C.brand}; }
.ew-lib-page-head { display: flex; align-items: center; gap: 4px; }
.ew-lib-grip { display: inline-flex; align-items: center; justify-content: center; width: 18px; height: 20px; padding: 0; border: 0; border-radius: 4px; background: transparent; color: ${C.tertiary}; font: inherit; font-size: 13px; line-height: 1; cursor: grab; touch-action: none; }
.ew-lib-grip:hover { background: ${C.base}; color: ${C.secondary}; }
.ew-lib-page-label { font-family: ${C.mono}; font-size: 11px; color: ${C.secondary}; }
.ew-lib-page-count { font-family: ${C.mono}; font-size: 10px; color: ${C.tertiary}; }
.ew-lib-spacer { flex: 1 1 auto; }
.ew-lib-confirm { display: flex; align-items: center; gap: 6px; font-size: 11px; color: ${C.secondary}; }
.ew-lib-confirm-btn { height: 22px; padding: 0 8px; border: 1px solid ${C.border2}; border-radius: 5px; background: ${C.base}; color: ${C.primary}; font: inherit; font-size: 11px; cursor: pointer; }
.ew-lib-confirm-btn:hover { background: ${C.layer1}; }
.ew-lib-row .ew-swatch[data-locked='true'] { box-shadow: inset 0 0 0 1px rgba(255, 255, 255, .8), 0 0 0 1px rgba(0, 0, 0, .5); }
.ew-lib-row .ew-swatch[data-dragging='true'] { opacity: .45; transform: scale(.88); }
.ew-lib-row .ew-swatch[data-over='true'] { outline: 2px solid ${C.brand}; outline-offset: 1px; }
.ew-swatch-lock { position: absolute; right: 1px; top: 1px; width: 6px; height: 6px; border-radius: 50%; background: rgba(0, 0, 0, .7); box-shadow: 0 0 0 1px rgba(255, 255, 255, .9); }
.ew-lib-note { font-size: 11px; line-height: 15px; color: ${C.tertiary}; }
.ew-pick-note { margin-top: 8px; font-size: 11px; line-height: 15px; color: ${C.secondary}; }
.ew-pick-note[data-error='true'] { color: ${C.error}; }
.ew-lens { display: flex; flex-direction: column; gap: 8px; }
.ew-lens-view { position: relative; align-self: center; display: flex; align-items: center; justify-content: center; width: 170px; height: 170px; border-radius: 8px; overflow: hidden; background: ${C.layer2}; box-shadow: inset 0 0 0 1px ${C.border2}; }
.ew-lens-img { display: block; image-rendering: pixelated; }
.ew-lens-wait { font-size: 11.5px; color: ${C.secondary}; }
.ew-lens-dot { position: absolute; left: 50%; top: 50%; width: 10px; height: 10px; margin: -5px 0 0 -5px; border: 1px solid #ffffff; box-shadow: 0 0 0 1px rgba(0, 0, 0, .75); pointer-events: none; }
.ew-lens-meta { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
.ew-lens-hex { font-family: ${C.mono}; font-size: 12px; color: ${C.primary}; }
.ew-lens-hint { min-height: 42px; overflow: hidden; font-size: 10.5px; line-height: 14px; color: ${C.secondary}; }
.ew-lens-actions { display: flex; align-items: center; gap: 6px; min-height: 28px; }
.ew-lens-key { flex: 1 1 auto; text-align: center; font-size: 10.5px; line-height: 14px; color: ${C.secondary}; }
.ew-lens-actions > * { flex: 1 1 0; justify-content: center; }
`

    /* ------------------------------------------------------------- plumbing */

    /**
     * A tiny external store: the panel unmounts on every panel switch, the state must not.
     * @param initial - initial value.
     */
    function createStore(initial) {
      let state = initial
      const listeners = new Set()
      return {
        get() {
          return state
        },
        set(patch) {
          const next = typeof patch === 'function' ? patch(state) : { ...state, ...patch }
          if (next === state) return
          state = next
          for (const listener of listeners) listener()
        },
        subscribe(listener) {
          listeners.add(listener)
          return () => {
            listeners.delete(listener)
          }
        },
      }
    }

    /** Read one store in a component. */
    function useStore(store) {
      return useSyncExternalStore(store.subscribe, store.get, store.get)
    }

    /** Clamp to 0..1. */
    function clamp01(value) {
      return value < 0 ? 0 : value > 1 ? 1 : value
    }

    /** Join one listing entry onto an absolute directory path. */
    function joinPath(base, name) {
      const separator = base.includes('\\') ? '\\' : '/'
      return base.replace(/[\\/]+$/, '') + separator + name
    }

    /** The lexically enclosing directory, or null at a filesystem root. */
    function parentOf(target) {
      const text = String(target)
      const separator = text.includes('\\') ? '\\' : '/'
      const trimmed = text.replace(/[\\/]+$/, '')
      const index = Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\'))
      if (index < 0) return null
      if (/^[a-zA-Z]:$/.test(trimmed)) return trimmed + separator
      if (index === 0) return separator
      if (index === 2 && /^[a-zA-Z]:/.test(trimmed)) return trimmed.slice(0, 3)
      return trimmed.slice(0, index)
    }

    /** Split an absolute path into clickable breadcrumb segments. */
    function crumbsFor(root) {
      if (typeof root !== 'string' || root === '') return []
      const separator = root.includes('\\') ? '\\' : '/'
      const absolute = root.startsWith('/') || /^[a-zA-Z]:/.test(root)
      const parts = root.split(/[\\/]+/).filter(Boolean)
      const items = []
      let accumulated = ''
      for (const part of parts) {
        if (/^[a-zA-Z]:$/.test(part)) {
          accumulated = part + separator
        } else if (accumulated === '') {
          accumulated = absolute ? separator + part : part
        } else {
          accumulated = accumulated.replace(/[\\/]+$/, '') + separator + part
        }
        items.push({ label: part, path: accumulated })
      }
      return items
    }

    /** Human byte size. */
    function formatBytes(value) {
      const bytes = Number(value) || 0
      if (bytes < 1024) return bytes + ' B'
      if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(bytes < 10240 ? 1 : 0) + ' KB'
      return (bytes / (1024 * 1024)).toFixed(1) + ' MB'
    }

    /** Classify one file name for its glyph and preview kind. */
    function fileKind(name) {
      const trimmed = String(name).toLowerCase()
      const dot = trimmed.lastIndexOf('.')
      const extension = dot < 0 ? '' : trimmed.slice(dot + 1)
      if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'ico', 'svg', 'avif'].includes(extension)) return 'image'
      if (['java', 'kt', 'kts', 'gradle', 'groovy', 'js', 'mjs', 'cjs', 'jsx', 'ts', 'tsx', 'json', 'json5', 'toml', 'yml', 'yaml', 'xml', 'properties', 'cfg', 'ini', 'glsl', 'vsh', 'fsh', 'frag', 'vert', 'comp', 'shader', 'py', 'sh', 'bash', 'bat', 'cmd', 'ps1', 'fingerprint'].includes(extension)) return 'code'
      if (['md', 'markdown', 'txt', 'text', 'log', 'csv', 'tsv', 'gitignore', 'editorconfig', 'html', 'css', 'scss'].includes(extension)) return 'text'
      if (['gradlew', 'gradlew.bat', 'license', 'licence', 'changelog', 'readme'].includes(trimmed)) return 'text'
      return 'file'
    }

    /** Fetch JSON and surface the Host's error code and message. */
    async function fetchJson(url) {
      const response = await fetch(url, {
        credentials: 'same-origin',
        headers: { accept: 'application/json' },
      })
      const text = await response.text()
      let body = null
      try {
        body = text === '' ? null : JSON.parse(text)
      } catch {
        body = null
      }
      if (!response.ok) {
        const error = new Error((body && body.error && body.error.message) || 'HTTP ' + response.status)
        error.code = body && body.error ? body.error.code : undefined
        error.size = body && body.error ? body.error.size : undefined
        throw error
      }
      return body
    }

    /* --------------------------------------------------------------- icons */

    /**
     * One stroked glyph at the requested size.
     * @param name - glyph name.
     * @param size - pixel size.
     */
    function glyph(name, size) {
      const paths = {
        folder: [h('path', { key: 'p', d: 'M3 7.2c0-.9.7-1.6 1.6-1.6h4.1l1.9 2h7.8c.9 0 1.6.7 1.6 1.6v8.6c0 .9-.7 1.6-1.6 1.6H4.6c-.9 0-1.6-.7-1.6-1.6z' })],
        file: [
          h('path', { key: 'p', d: 'M6.5 3.5h7l4.5 4.5v12.5h-11.5z' }),
          h('path', { key: 'q', d: 'M13.5 3.5V8h4.5' }),
        ],
        image: [
          h('rect', { key: 'r', x: '3', y: '4.5', width: '18', height: '15', rx: '2.2' }),
          h('circle', { key: 'c', cx: '8.6', cy: '9.6', r: '1.5' }),
          h('path', { key: 'p', d: 'M4.2 16.6l4.6-4.3 3.6 3.3 2.9-2.4 4.5 4' }),
        ],
        code: [
          h('path', { key: 'a', d: 'M9 7.5L4.5 12 9 16.5' }),
          h('path', { key: 'b', d: 'M15 7.5L19.5 12 15 16.5' }),
        ],
        text: [
          h('path', { key: 'a', d: 'M6 5.5h12' }),
          h('path', { key: 'b', d: 'M6 10h12' }),
          h('path', { key: 'c', d: 'M6 14.5h8' }),
          h('path', { key: 'd', d: 'M6 19h5' }),
        ],
        caret: [h('path', { key: 'p', d: 'M9.5 6.5l5.5 5.5-5.5 5.5' })],
        refresh: [
          h('path', { key: 'a', d: 'M20 12a8 8 0 1 1-2.6-5.9' }),
          h('path', { key: 'b', d: 'M20 4.5V10h-5.4' }),
        ],
        up: [
          h('path', { key: 'a', d: 'M12 19.5V5' }),
          h('path', { key: 'b', d: 'M5.8 11.2L12 5l6.2 6.2' }),
        ],
        copy: [
          h('rect', { key: 'r', x: '9', y: '9', width: '11', height: '11', rx: '2' }),
          h('path', { key: 'p', d: 'M15 9V6.5A2.5 2.5 0 0 0 12.5 4h-6A2.5 2.5 0 0 0 4 6.5v6A2.5 2.5 0 0 0 6.5 15H9' }),
        ],
        dropper: [
          h('path', { key: 'a', d: 'M14.8 4.2l5 5' }),
          h('path', { key: 'b', d: 'M12.6 6.4l5 5-8.2 8.2-4.6 1 1-4.6z' }),
        ],
        wrap: [
          h('path', { key: 'a', d: 'M4 6.5h16' }),
          h('path', { key: 'b', d: 'M4 12h11.5a3.5 3.5 0 0 1 0 7H12' }),
          h('path', { key: 'c', d: 'M14.5 16.5L12 19l2.5 2.5' }),
          h('path', { key: 'd', d: 'M4 17.5h4' }),
        ],
        minimize: [h('path', { key: 'p', d: 'M6 12h12' })],
        search: [
          h('circle', { key: 'c', cx: '11', cy: '11', r: '6.5' }),
          h('path', { key: 'p', d: 'M16 16l4.5 4.5' }),
        ],
        clock: [
          h('circle', { key: 'c', cx: '12', cy: '12', r: '8' }),
          h('path', { key: 'p', d: 'M12 7.5V12l3 2' }),
        ],
        palette: [
          h('path', { key: 'p', d: 'M12 3.5a8.5 8.5 0 0 0 0 17c1.3 0 2.1-.9 2.1-2 0-.6-.2-1.1-.6-1.5-.4-.4-.6-.8-.6-1.4 0-1.1.9-2 2-2h1.2a4.4 4.4 0 0 0 4.4-4.4c0-3.2-3.4-5.7-8.5-5.7z' }),
          h('circle', { key: 'a', cx: '7.6', cy: '11.2', r: '1.1', fill: 'currentColor', stroke: 'none' }),
          h('circle', { key: 'b', cx: '10.4', cy: '7.4', r: '1.1', fill: 'currentColor', stroke: 'none' }),
          h('circle', { key: 'c', cx: '14.6', cy: '7.4', r: '1.1', fill: 'currentColor', stroke: 'none' }),
        ],
      }
      return h('svg', {
        width: size,
        height: size,
        viewBox: '0 0 24 24',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.6,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': 'true',
        focusable: 'false',
      }, paths[name] || paths.file)
    }

    /* ---------------------------------------------------------- file store */

    function useCopied() {
      const [copied, setCopied] = useState(false)
      const timer = useRef(0)
      useEffect(() => () => {
        if (timer.current) clearTimeout(timer.current)
      }, [])
      const flag = () => {
        setCopied(true)
        if (timer.current) clearTimeout(timer.current)
        timer.current = setTimeout(() => setCopied(false), 1400)
      }
      return [copied, flag]
    }

    /** Copy text, falling back to a temporary textarea outside the secure clipboard API. */
    function copyText(text) {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        return navigator.clipboard.writeText(text).then(() => true).catch(() => legacyCopy(text))
      }
      return Promise.resolve(legacyCopy(text))
    }

    /** Pre-clipboard-API copy through a throwaway textarea. */
    function legacyCopy(text) {
      try {
        const area = document.createElement('textarea')
        area.value = text
        area.setAttribute('readonly', 'readonly')
        area.style.position = 'fixed'
        area.style.opacity = '0'
        document.body.appendChild(area)
        area.select()
        const ok = document.execCommand('copy')
        area.remove()
        return ok
      } catch {
        return false
      }
    }

    /** Text preview: line gutter plus the file body in one scroll container. */
    function Styles() {
      return h('style', { 'data-palette': 'true' }, CSS)
    }

    /* ------------------------------------------------------------ colours */

    /** Convert HSV (0..360, 0..1, 0..1) to 0..255 RGB. */
    function hsvToRgb(hue, saturation, value) {
      const normalized = ((hue % 360) + 360) % 360 / 60
      const chroma = value * saturation
      const second = chroma * (1 - Math.abs((normalized % 2) - 1))
      const offset = value - chroma
      let red = 0
      let green = 0
      let blue = 0
      if (normalized < 1) {
        red = chroma
        green = second
      } else if (normalized < 2) {
        red = second
        green = chroma
      } else if (normalized < 3) {
        green = chroma
        blue = second
      } else if (normalized < 4) {
        green = second
        blue = chroma
      } else if (normalized < 5) {
        red = second
        blue = chroma
      } else {
        red = chroma
        blue = second
      }
      return {
        r: Math.round((red + offset) * 255),
        g: Math.round((green + offset) * 255),
        b: Math.round((blue + offset) * 255),
      }
    }

    /** Convert 0..255 RGB to HSV. */
    function rgbToHsv(red, green, blue) {
      const r = red / 255
      const g = green / 255
      const b = blue / 255
      const max = Math.max(r, g, b)
      const min = Math.min(r, g, b)
      const delta = max - min
      let hue = 0
      if (delta !== 0) {
        if (max === r) hue = ((g - b) / delta) % 6
        else if (max === g) hue = (b - r) / delta + 2
        else hue = (r - g) / delta + 4
        hue *= 60
        if (hue < 0) hue += 360
      }
      return { h: hue, s: max === 0 ? 0 : delta / max, v: max }
    }

    /** Convert HSL (hue degrees, saturation and lightness percentages) to 0..255 RGB. */
    function hslToRgb(hue, saturation, lightness) {
      const s = clamp01(saturation / 100)
      const l = clamp01(lightness / 100)
      const chroma = (1 - Math.abs(2 * l - 1)) * s
      const normalized = ((hue % 360) + 360) % 360 / 60
      const second = chroma * (1 - Math.abs((normalized % 2) - 1))
      const offset = l - chroma / 2
      let red = 0
      let green = 0
      let blue = 0
      if (normalized < 1) {
        red = chroma
        green = second
      } else if (normalized < 2) {
        red = second
        green = chroma
      } else if (normalized < 3) {
        green = chroma
        blue = second
      } else if (normalized < 4) {
        green = second
        blue = chroma
      } else if (normalized < 5) {
        red = second
        blue = chroma
      } else {
        red = chroma
        blue = second
      }
      return {
        r: Math.round((red + offset) * 255),
        g: Math.round((green + offset) * 255),
        b: Math.round((blue + offset) * 255),
      }
    }

    /** Convert 0..255 RGB to HSL in percentage units. */
    function rgbToHsl(red, green, blue) {
      const r = red / 255
      const g = green / 255
      const b = blue / 255
      const max = Math.max(r, g, b)
      const min = Math.min(r, g, b)
      const lightness = (max + min) / 2
      const delta = max - min
      let hue = 0
      let saturation = 0
      if (delta !== 0) {
        saturation = delta / (1 - Math.abs(2 * lightness - 1))
        if (max === r) hue = ((g - b) / delta) % 6
        else if (max === g) hue = (b - r) / delta + 2
        else hue = (r - g) / delta + 4
        hue *= 60
        if (hue < 0) hue += 360
      }
      return { h: hue, s: saturation * 100, l: lightness * 100 }
    }

    /** Format 0..255 RGB as an uppercase six-digit hex code. */
    function toHex(rgb) {
      const part = (value) => {
        const clamped = Math.max(0, Math.min(255, Math.round(value)))
        return clamped.toString(16).padStart(2, '0')
      }
      return ('#' + part(rgb.r) + part(rgb.g) + part(rgb.b)).toUpperCase()
    }

    /** Parse `#rgb` or `#rrggbb` into 0..255 RGB, or null. */
    function parseHex(text) {
      const match = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(text || '').trim())
      if (match === null) return null
      let digits = match[1]
      if (digits.length === 3) {
        digits = digits.split('').map((digit) => digit + digit).join('')
      }
      return {
        r: parseInt(digits.slice(0, 2), 16),
        g: parseInt(digits.slice(2, 4), 16),
        b: parseInt(digits.slice(4, 6), 16),
      }
    }

    /** Black or white, whichever reads better on a hex background. */
    function contrastText(hex) {
      const parsed = parseHex(hex)
      if (parsed === null) return '#111111'
      const linear = (value) => {
        const channel = value / 255
        return channel <= 0.04045 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4)
      }
      const luminance = 0.2126 * linear(parsed.r) + 0.7152 * linear(parsed.g) + 0.0722 * linear(parsed.b)
      return luminance > 0.45 ? '#111111' : '#ffffff'
    }

    /** A numeric field that only commits complete, in-range values while typing. */
    function NumberField(props) {
      const [draft, setDraft] = useState(String(Math.round(props.value)))
      const [focused, setFocused] = useState(false)
      const display = focused ? draft : String(Math.round(props.value))
      return h('input', {
        className: 'ew-num',
        inputMode: 'numeric',
        value: display,
        'aria-label': props.label,
        onChange: (event) => {
          const text = event.target.value.replace(/[^\d.-]/g, '')
          setDraft(text)
          if (text.trim() === '') return
          const value = Number(text)
          if (Number.isFinite(value) && value >= props.min && value <= props.max) props.onCommit(value)
        },
        onFocus: () => {
          setFocused(true)
          setDraft(String(Math.round(props.value)))
        },
        onBlur: () => {
          setFocused(false)
        },
        onKeyDown: (event) => {
          if (event.key === 'Enter') event.currentTarget.blur()
        },
      })
    }

    /** One gradient track with a draggable thumb. */
    function Track(props) {
      const trackRef = useRef(null)
      const span = props.max - props.min

      const valueAt = (event) => {
        const node = trackRef.current
        if (node === null) return props.value
        const rect = node.getBoundingClientRect()
        if (rect.width === 0) return props.value
        return props.min + clamp01((event.clientX - rect.left) / rect.width) * span
      }

      const move = (event) => {
        if (!event.currentTarget.hasPointerCapture(event.pointerId)) return
        props.onChange(valueAt(event))
      }

      return h(
        'div',
        { className: 'ew-field' },
        h('span', { className: 'ew-field-label' }, props.label),
        h(
          'div',
          {
            ref: trackRef,
            className: 'ew-track',
            style: { background: props.gradient },
            tabIndex: 0,
            role: 'slider',
            'aria-label': props.ariaLabel || props.label,
            'aria-valuemin': props.min,
            'aria-valuemax': props.max,
            'aria-valuenow': Math.round(props.value),
            onPointerDown: (event) => {
              event.preventDefault()
              event.currentTarget.setPointerCapture(event.pointerId)
              props.onChange(valueAt(event))
            },
            onPointerMove: move,
            onKeyDown: (event) => {
              const step = event.shiftKey ? span / 20 : span / 100
              if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') {
                event.preventDefault()
                props.onChange(Math.max(props.min, props.value - step))
              } else if (event.key === 'ArrowRight' || event.key === 'ArrowUp') {
                event.preventDefault()
                props.onChange(Math.min(props.max, props.value + step))
              } else if (event.key === 'Home') {
                event.preventDefault()
                props.onChange(props.min)
              } else if (event.key === 'End') {
                event.preventDefault()
                props.onChange(props.max)
              }
            },
          },
          h('span', {
            className: 'ew-track-thumb',
            style: { left: clamp01((props.value - props.min) / span) * 100 + '%' },
          }),
        ),
        h(NumberField, {
          value: props.value,
          min: props.min,
          max: props.max,
          label: props.ariaLabel || props.label,
          onCommit: props.onChange,
        }),
      )
    }

    /** Convert one hex colour to CIELAB (D65) so distances feel perceptual. */
    function hexToLab(hex) {
      const parsed = parseHex(hex)
      if (parsed === null) return { L: 0, a: 0, b: 0 }
      const linear = (value) => {
        const channel = value / 255
        return channel <= 0.04045 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4)
      }
      const r = linear(parsed.r)
      const g = linear(parsed.g)
      const b = linear(parsed.b)
      const x = (r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047
      const y = r * 0.2126 + g * 0.7152 + b * 0.0722
      const z = (r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883
      const pivot = (value) => (value > 0.008856 ? Math.cbrt(value) : 7.787 * value + 16 / 116)
      const fx = pivot(x)
      const fy = pivot(y)
      const fz = pivot(z)
      return { L: 116 * fy - 16, a: 500 * (fx - fy), b: 200 * (fy - fz) }
    }

    /** Squared distance between two Lab points. */
    function labDistance(first, second) {
      const dL = first.L - second.L
      const da = first.a - second.a
      const db = first.b - second.b
      return dL * dL + da * da + db * db
    }

    /**
     * Order colours so that neighbours are as close as possible: a greedy
     * nearest-neighbour walk in Lab, starting from the darkest colour. Good enough for a
     * palette strip and O(n^2) on at most LIBRARY_MAX entries.
     * @param colors - hex strings.
     * @returns indices into `colors`, in the smoothed order.
     */
    function gradientOrder(colors) {
      const points = colors.map(hexToLab)
      if (points.length < 3) return colors.map((unused, index) => index)
      const used = points.map(() => false)
      let current = 0
      for (let index = 1; index < points.length; index += 1) {
        if (points[index].L < points[current].L) current = index
      }
      const order = [current]
      used[current] = true
      for (let step = 1; step < points.length; step += 1) {
        let best = -1
        let bestDistance = Infinity
        for (let index = 0; index < points.length; index += 1) {
          if (used[index]) continue
          const distance = labDistance(points[current], points[index])
          if (distance < bestDistance) {
            bestDistance = distance
            best = index
          }
        }
        used[best] = true
        order.push(best)
        current = best
      }
      return order
    }

    /** Validate one persisted colour-set page, dropping anything malformed. */
    function readLibraryPage(value) {
      if (value === null || typeof value !== 'object' || !Array.isArray(value.slots)) return { slots: [] }
      const slots = []
      for (const entry of value.slots.slice(0, LIBRARY_MAX)) {
        if (entry === null || typeof entry !== 'object' || typeof entry.c !== 'string') continue
        if (!/^#[0-9a-f]{6}$/i.test(entry.c)) continue
        slots.push({ c: entry.c.toUpperCase(), l: entry.l === true })
      }
      return { slots }
    }

    /** Validate the persisted colour sets, always returning at least one page. */
    function readLibrary(value) {
      if (value === null || typeof value !== 'object' || !Array.isArray(value.pages) || value.pages.length === 0) {
        return { page: 0, pages: [{ slots: [] }] }
      }
      const pages = value.pages.slice(0, 12).map(readLibraryPage)
      const requested = typeof value.page === 'number' ? Math.floor(value.page) : 0
      return { page: Math.max(0, Math.min(pages.length - 1, requested)), pages }
    }

    /** Load the persisted palette value. */
    function readPalette() {
      try {
        let raw = localStorage.getItem(PALETTE_KEY)
        if (raw === null) {
          raw = localStorage.getItem(LEGACY_PALETTE_KEY)
          if (raw !== null) {
            try {
              localStorage.setItem(PALETTE_KEY, raw)
              localStorage.removeItem(LEGACY_PALETTE_KEY)
            } catch {
              // Storage may be read-only; the value still loads for this page.
            }
          }
        }
        if (raw === null) return null
        const value = JSON.parse(raw)
        if (value === null || typeof value !== 'object') return null
        if (typeof value.h !== 'number' || typeof value.s !== 'number' || typeof value.v !== 'number') return null
        return {
          h: Math.max(0, Math.min(360, value.h)),
          s: clamp01(value.s),
          v: clamp01(value.v),
          mode: ['rgb', 'hsv', 'hsl'].includes(value.mode) ? value.mode : 'rgb',
          open: value.open === true,
          recents: Array.isArray(value.recents) ? value.recents.filter((entry) => typeof entry === 'string').slice(0, 9) : [],
          place: value.place && typeof value.place.right === 'number' && typeof value.place.top === 'number'
            ? { right: value.place.right, top: value.place.top }
            : null,
          library: readLibrary(value.library),
          libraryOpen: value.libraryOpen === true,
          cardSkin: typeof value.cardSkin === 'string' && /^#[0-9a-f]{6}$/i.test(value.cardSkin)
            ? value.cardSkin.toUpperCase()
            : null,
        }
      } catch {
        return null
      }
    }

    /** The frame-wide palette: a chip when closed, an Aseprite-style picker when open. */
    function PaletteOverlay() {
      useLocaleTick()
      const [state, setState] = useState(() => readPalette() || {
        h: 186,
        s: 0.72,
        v: 0.86,
        mode: 'rgb',
        open: false,
        recents: [],
        place: null,
        library: { page: 0, pages: [{ slots: [] }] },
        libraryOpen: false,
        cardSkin: null,
      })
      const svRef = useRef(null)
      const hueRef = useRef(null)
      const chipRef = useRef(null)
      const rootRef = useRef(null)
      const wasOpen = useRef(false)
      const [lensOn, setLensOn] = useState(false)
      const [lensFrame, setLensFrame] = useState(null)
      const [overlayBusy, setOverlayBusy] = useState(false)
      const [pickError, setPickError] = useState(null)
      const lensActive = useRef(false)
      const lensTimer = useRef(0)
      const lensFrameRef = useRef(null)
      const lensModeRef = useRef('live')
      const overlayOpen = useRef(false)
      const pendingFrozen = useRef(false)
      const dragRef = useRef(null)
      const chipClickBlock = useRef(false)

      useEffect(() => {
        try {
          localStorage.setItem(PALETTE_KEY, JSON.stringify(state))
        } catch {
          // Storage may be unavailable; the palette still works for this page.
        }
      }, [state])

      // Opening moves focus into the picker; collapsing returns it to the chip. The
      // first run never focuses, so a restored open palette does not steal page focus.
      const mounted = useRef(false)
      useEffect(() => {
        if (!mounted.current) {
          mounted.current = true
          wasOpen.current = state.open
          return
        }
        if (state.open) {
          wasOpen.current = true
          const node = svRef.current
          if (node !== null) node.focus()
        } else if (wasOpen.current) {
          wasOpen.current = false
          const node = chipRef.current
          if (node !== null) node.focus()
        }
      }, [state.open])

      const rgb = hsvToRgb(state.h, state.s, state.v)
      const hex = toHex(rgb)
      const hsl = rgbToHsl(rgb.r, rgb.g, rgb.b)

      const setHsv = (patch) => setState((previous) => ({ ...previous, ...patch }))

      const applyRgb = (next) => {
        const hsv = rgbToHsv(next.r, next.g, next.b)
        setState((previous) => ({
          ...previous,
          h: hsv.s > 0.0001 ? hsv.h : previous.h,
          s: hsv.s,
          v: hsv.v,
        }))
      }

      const applyHex = (next) => {
        const parsed = parseHex(next)
        if (parsed !== null) applyRgb(parsed)
      }

      const remember = (value) => setState((previous) => {
        const next = [value].concat(previous.recents.filter((entry) => entry.toUpperCase() !== value.toUpperCase())).slice(0, 9)
        return { ...previous, recents: next }
      })

      const copyHex = () => copyText(hex)

      /** The colour-set library and its mutator. */
      const library = state.library

      /** Replace the library, always keeping at least one page. */
      const setLibrary = (updater) => setState((previous) => {
        const next = updater(previous.library)
        const pages = next.pages.length === 0 ? [{ slots: [] }] : next.pages
        const pageIndex = Math.max(0, Math.min(pages.length - 1, next.page))
        return { ...previous, library: { page: pageIndex, pages } }
      })

      const addPage = () => setLibrary((current) => ({
        ...current,
        page: current.pages.length,
        pages: current.pages.concat({ slots: [] }),
      }))

      const removePage = (target) => {
        setConfirmDelete(null)
        setLibrary((current) => {
          if (current.pages.length <= 1) return { page: 0, pages: [{ slots: [] }] }
          return {
            page: Math.max(0, Math.min(current.pages.length - 2, current.page)),
            pages: current.pages.filter((unused, index) => index !== target),
          }
        })
      }

      const swapPages = (from, to) => setLibrary((current) => {
        if (from === to) return current
        const first = current.pages[from]
        const second = current.pages[to]
        if (first === undefined || second === undefined) return current
        const pages = current.pages.slice()
        pages[from] = second
        pages[to] = first
        return { ...current, pages }
      })

      const addToPage = (pageIndex) => setLibrary((current) => ({
        ...current,
        pages: current.pages.map((entry, index) => {
          if (index !== pageIndex || entry.slots.length >= LIBRARY_MAX) return entry
          return { slots: entry.slots.concat({ c: hex, l: false }) }
        }),
      }))

      const removeFromPage = (pageIndex, target) => setLibrary((current) => ({
        ...current,
        pages: current.pages.map((entry, index) => (
          index !== pageIndex ? entry : { slots: entry.slots.filter((unused, slotIndex) => slotIndex !== target) }
        )),
      }))

      /** Swap two swatches, possibly across pages; locked swatches never move. */
      const swapSlots = (fromPage, fromIndex, toPage, toIndex) => setLibrary((current) => {
        if (fromPage === toPage && fromIndex === toIndex) return current
        const source = current.pages[fromPage]
        const target = current.pages[toPage]
        if (source === undefined || target === undefined) return current
        const first = source.slots[fromIndex]
        const second = target.slots[toIndex]
        if (first === undefined || second === undefined || first.l || second.l) return current
        return {
          ...current,
          pages: current.pages.map((entry, pageIndex) => {
            const touchesSource = pageIndex === fromPage
            const touchesTarget = pageIndex === toPage
            if (!touchesSource && !touchesTarget) return entry
            const slots = entry.slots.slice()
            if (touchesSource) slots[fromIndex] = { c: second.c, l: first.l }
            if (touchesTarget) slots[toIndex] = { c: first.c, l: second.l }
            return { slots }
          }),
        }
      })

      const toggleLock = (pageIndex, target) => setLibrary((current) => ({
        ...current,
        pages: current.pages.map((entry, index) => {
          if (index !== pageIndex) return entry
          return { slots: entry.slots.map((slot, slotIndex) => (slotIndex === target ? { c: slot.c, l: !slot.l } : slot)) }
        }),
      }))

      /** Reorder one page's unlocked swatches so neighbours form the smoothest gradient. */
      const sortPage = (pageIndex) => setLibrary((current) => {
        const entry = current.pages[pageIndex]
        if (entry === undefined) return current
        const free = entry.slots.map((slot, index) => ({ slot, index })).filter((item) => !item.slot.l)
        if (free.length < 3) return current
        const order = gradientOrder(free.map((item) => item.slot.c))
        const slots = entry.slots.slice()
        free.forEach((item, position) => {
          slots[item.index] = { c: free[order[position]].slot.c, l: false }
        })
        return {
          ...current,
          pages: current.pages.map((pageEntry, index) => (index === pageIndex ? { slots } : pageEntry)),
        }
      })

      /** Long-press drag state for the colour-set swatches. */
      const [swatchDrag, setSwatchDrag] = useState(null)
      const swatchDragRef = useRef(null)
      const swatchRefs = useRef({})
      const suppressSwatchClick = useRef(false)
      const [pageDrag, setPageDrag] = useState(null)
      const pageDragRef = useRef(null)
      const pageRefs = useRef([])
      const [confirmDelete, setConfirmDelete] = useState(null)

      const beginSwatchDrag = (event, pageIndex, index) => {
        if (event.button !== 0) return
        const entry = library.pages[pageIndex]
        const slot = entry === undefined ? undefined : entry.slots[index]
        if (slot === undefined || slot.l) return
        suppressSwatchClick.current = false
        try {
          event.currentTarget.setPointerCapture(event.pointerId)
        } catch {
          // Capture is a nicety; the drag still works without it.
        }
        const drag = {
          page: pageIndex,
          index,
          pointerId: event.pointerId,
          x: event.clientX,
          y: event.clientY,
          overPage: pageIndex,
          overIndex: index,
          active: false,
          timer: 0,
        }
        drag.timer = setTimeout(() => {
          if (swatchDragRef.current !== drag) return
          drag.active = true
          setSwatchDrag({ page: pageIndex, index, overPage: pageIndex, overIndex: index })
        }, 180)
        swatchDragRef.current = drag
      }

      /** Hit-test every swatch of every page, so a drag can cross pages. */
      const findSwatchAt = (x, y) => {
        for (let pageIndex = 0; pageIndex < library.pages.length; pageIndex += 1) {
          const slots = library.pages[pageIndex].slots
          for (let index = 0; index < slots.length; index += 1) {
            const node = swatchRefs.current[pageIndex + ':' + index]
            if (node === undefined || node === null) continue
            const rect = node.getBoundingClientRect()
            if (x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom) {
              return { page: pageIndex, index }
            }
          }
        }
        return null
      }

      const moveSwatchDrag = (event) => {
        const drag = swatchDragRef.current
        if (drag === null || drag.pointerId !== event.pointerId) return
        if (!drag.active) {
          if (Math.abs(event.clientX - drag.x) + Math.abs(event.clientY - drag.y) > 8) {
            clearTimeout(drag.timer)
            swatchDragRef.current = null
          }
          return
        }
        const over = findSwatchAt(event.clientX, event.clientY)
        const overPage = over === null ? -1 : over.page
        const overIndex = over === null ? -1 : over.index
        if (overPage !== drag.overPage || overIndex !== drag.overIndex) {
          drag.overPage = overPage
          drag.overIndex = overIndex
          setSwatchDrag({ page: drag.page, index: drag.index, overPage, overIndex })
        }
      }

      const endSwatchDrag = (event) => {
        const drag = swatchDragRef.current
        if (drag === null) return
        clearTimeout(drag.timer)
        swatchDragRef.current = null
        setSwatchDrag(null)
        if (!drag.active) return
        suppressSwatchClick.current = true
        const node = rootRef.current
        let insideCard = true
        if (node !== null) {
          const rect = node.getBoundingClientRect()
          insideCard = event.clientX >= rect.left && event.clientX <= rect.right
            && event.clientY >= rect.top && event.clientY <= rect.bottom
        }
        if (!insideCard) {
          removeFromPage(drag.page, drag.index)
          return
        }
        if (drag.overPage >= 0 && drag.overIndex >= 0) {
          swapSlots(drag.page, drag.index, drag.overPage, drag.overIndex)
        }
      }

      const cancelSwatchDrag = () => {
        const drag = swatchDragRef.current
        if (drag !== null) clearTimeout(drag.timer)
        swatchDragRef.current = null
        setSwatchDrag(null)
      }

      const onSwatchClick = (slot) => {
        if (suppressSwatchClick.current) {
          suppressSwatchClick.current = false
          return
        }
        applyHex(slot.c)
      }

      /** Long-press drag on a page header, to reorder whole pages. */
      const beginPageDrag = (event, pageIndex) => {
        if (event.button !== 0) return
        try {
          event.currentTarget.setPointerCapture(event.pointerId)
        } catch {
          // Capture is a nicety.
        }
        const drag = { page: pageIndex, pointerId: event.pointerId, x: event.clientX, y: event.clientY, over: pageIndex, active: false, timer: 0 }
        drag.timer = setTimeout(() => {
          if (pageDragRef.current !== drag) return
          drag.active = true
          setPageDrag({ page: pageIndex, over: pageIndex })
        }, 180)
        pageDragRef.current = drag
      }

      const movePageDrag = (event) => {
        const drag = pageDragRef.current
        if (drag === null || drag.pointerId !== event.pointerId) return
        if (!drag.active) {
          if (Math.abs(event.clientX - drag.x) + Math.abs(event.clientY - drag.y) > 8) {
            clearTimeout(drag.timer)
            pageDragRef.current = null
          }
          return
        }
        let over = drag.page
        for (let index = 0; index < library.pages.length; index += 1) {
          const node = pageRefs.current[index]
          if (node === undefined || node === null) continue
          const rect = node.getBoundingClientRect()
          if (event.clientX >= rect.left && event.clientX <= rect.right && event.clientY >= rect.top && event.clientY <= rect.bottom) {
            over = index
            break
          }
        }
        if (over !== drag.over) {
          drag.over = over
          setPageDrag({ page: drag.page, over })
        }
      }

      const endPageDrag = () => {
        const drag = pageDragRef.current
        if (drag === null) return
        clearTimeout(drag.timer)
        pageDragRef.current = null
        setPageDrag(null)
        if (!drag.active) return
        if (drag.over !== drag.page) swapPages(drag.page, drag.over)
      }

      const cancelPageDrag = () => {
        const drag = pageDragRef.current
        if (drag !== null) clearTimeout(drag.timer)
        pageDragRef.current = null
        setPageDrag(null)
      }

      /** The stored top-right anchor, or the stylesheet default. */
      const rootStyle = state.place === null || state.place === undefined
        ? undefined
        : { right: state.place.right + 'px', top: state.place.top + 'px' }

      /** Minimum top inset: stay clear of the window's caption drag strip. */
      const minTop = () => {
        try {
          const raw = getComputedStyle(document.documentElement).getPropertyValue('--dsh-frame-top-clearance')
          const value = Number.parseFloat(raw)
          if (Number.isFinite(value) && value > 0) return value + 4
        } catch {
          // Fall through to the plain inset.
        }
        return 8
      }

      /** Pull a stored anchor back inside the viewport after a resize. */
      const clampPlacement = () => {
        const node = rootRef.current
        if (node === null) return
        setState((previous) => {
          if (previous.place === null || previous.place === undefined) return previous
          const rect = node.getBoundingClientRect()
          const maxRight = Math.max(8, window.innerWidth - rect.width - 8)
          // Only guarantee that the header stays reachable: the card is allowed to run
          // below the viewport, so expanding never yanks it upwards.
          const maxTop = Math.max(minTop(), window.innerHeight - 72)
          const right = Math.min(Math.max(8, previous.place.right), maxRight)
          const top = Math.min(Math.max(minTop(), previous.place.top), maxTop)
          if (right === previous.place.right && top === previous.place.top) return previous
          return { ...previous, place: { right, top } }
        })
      }

      useEffect(() => {
        clampPlacement()
        const onResize = () => clampPlacement()
        window.addEventListener('resize', onResize)
        return () => window.removeEventListener('resize', onResize)
      }, [])

      // Expanding the card must not push its lower half below the viewport.
      useEffect(() => {
        if (state.open) clampPlacement()
      }, [state.open])

      /** Start a drag; the card header and the collapsed chip share one implementation. */
      const beginDrag = (event, fromChip) => {
        if (event.button !== 0) return
        if (fromChip !== true) {
          const target = event.target
          if (target && typeof target.closest === 'function' && target.closest('button, input') !== null) return
        }
        const node = rootRef.current
        if (node === null) return
        const rect = node.getBoundingClientRect()
        event.currentTarget.setPointerCapture(event.pointerId)
        chipClickBlock.current = false
        dragRef.current = {
          pointerId: event.pointerId,
          x: event.clientX,
          y: event.clientY,
          right: window.innerWidth - rect.right,
          top: rect.top,
          width: rect.width,
          height: rect.height,
          moved: 0,
          fromChip: fromChip === true,
        }
        if (fromChip !== true) event.preventDefault()
      }

      const moveDrag = (event) => {
        const drag = dragRef.current
        if (drag === null || drag.pointerId !== event.pointerId) return
        if (!event.currentTarget.hasPointerCapture(event.pointerId)) return
        const dx = event.clientX - drag.x
        const dy = event.clientY - drag.y
        drag.moved = Math.max(drag.moved, Math.abs(dx) + Math.abs(dy))
        const maxRight = Math.max(8, window.innerWidth - drag.width - 8)
        const maxTop = Math.max(minTop(), window.innerHeight - drag.height - 8)
        const right = Math.min(Math.max(8, drag.right - dx), maxRight)
        const top = Math.min(Math.max(minTop(), drag.top + dy), maxTop)
        setState((previous) => ({ ...previous, place: { right, top } }))
      }

      const endDrag = () => {
        const drag = dragRef.current
        dragRef.current = null
        if (drag !== null && drag.fromChip && drag.moved > 4) chipClickBlock.current = true
      }

      /** Close the frozen backdrop when this palette opened one. */
      const closeOverlay = () => {
        if (!overlayOpen.current) return
        overlayOpen.current = false
        fetch(API + '/pick/overlay/off', { credentials: 'same-origin', headers: { accept: 'application/json' } }).catch(() => {})
      }

      /** The palette rectangle in physical screen pixels, used as the backdrop's hole. */
      const paletteScreenRect = () => {
        const node = rootRef.current
        if (node === null) return null
        const rect = node.getBoundingClientRect()
        const ratio = window.devicePixelRatio || 1
        // A hairline of slack only; the hole must not exceed the palette or live pixels leak.
        const pad = 2
        const width = Math.round(rect.width * ratio) + pad * 2
        const height = Math.round(rect.height * ratio) + pad * 2
        if (width <= 0 || height <= 0) return null
        return {
          x: Math.round((window.screenX + rect.left) * ratio) - pad,
          y: Math.round((window.screenY + rect.top) * ratio) - pad,
          width,
          height,
          radius: Math.round(12 * ratio),
        }
      }

      /** Stop the magnifier, drop the click hook, and forget its frames. */
      const stopLens = (message) => {
        const wasActive = lensActive.current
        lensActive.current = false
        if (lensTimer.current !== 0) {
          clearTimeout(lensTimer.current)
          lensTimer.current = 0
        }
        setLensOn(false)
        setLensFrame(null)
        lensFrameRef.current = null
        if (wasActive) {
          fetch(API + '/lens/off', { credentials: 'same-origin', headers: { accept: 'application/json' } }).catch(() => {})
        }
        closeOverlay()
        if (message !== undefined) setPickError(message)
      }

      /** Read one magnifier frame, then schedule the next one. */
      const pollLens = async () => {
        if (!lensActive.current) return
        try {
          const frozen = lensModeRef.current === 'frozen' ? '1' : '0'
          const response = await fetch(API + '/lens?click=1&freeze=' + frozen, {
            credentials: 'same-origin',
            headers: { accept: 'application/json' },
          })
          const body = await response.json().catch(() => null)
          if (!lensActive.current) return
          if (!response.ok) {
            throw new Error((body && body.error && body.error.message) || 'HTTP ' + response.status)
          }
          if (body !== null && typeof body.hex === 'string' && typeof body.png === 'string') {
            lensFrameRef.current = {
              hex: body.hex,
              png: body.png,
              armed: body.armed === true,
              frozen: body.frozen === true,
            }
            setLensFrame(lensFrameRef.current)
            if (body.cancelled === true) {
              stopLens()
              return
            }
            if (body.clicked === true) {
              applyHex(body.hex)
              stopLens()
              return
            }
          }
        } catch (error) {
          stopLens(t('pickColorFailed') + ': ' + (error && error.message ? error.message : String(error)))
          return
        }
        lensTimer.current = setTimeout(pollLens, 30)
      }

      /**
       * Pick a colour from anywhere on screen.
       *
       * A real Chromium page (Chrome, Edge) has the native EyeDropper and its magnifier,
       * which is live-only; the frozen frame is always served by the Host. Electron has
       * no picker service (electron/electron#44916), so the Host streams either the live
       * screen or one frozen capture around the pointer, and the palette draws the
       * magnifier itself.
       */
      const pickScreen = async (requestedMode) => {
        if (lensOn) return
        const mode = requestedMode === 'frozen' ? 'frozen' : 'live'
        lensModeRef.current = mode
        setPickError(null)
        if (mode === 'live') {
          const inElectron = typeof navigator !== 'undefined' && /Electron/i.test(navigator.userAgent)
          const EyeDropper = typeof window === 'undefined' || inElectron ? undefined : window.EyeDropper
          if (typeof EyeDropper === 'function') {
            try {
              const result = await new EyeDropper().open()
              if (result && typeof result.sRGBHex === 'string' && result.sRGBHex !== '') {
                applyHex(result.sRGBHex)
                return
              }
            } catch (error) {
              if (error && error.name === 'AbortError') return
            }
          }
        }
        lensActive.current = true
        setLensOn(true)
        setLensFrame(null)
        pollLens()
      }

      /** Take the colour under the crosshair and close the magnifier. */
      const confirmLens = () => {
        const frame = lensFrameRef.current
        if (frame === null) return
        applyHex(frame.hex)
        stopLens()
      }

      /** Resolve once the first frame arrived, the lens stopped, or the timeout elapsed. */
      const waitForLensFrame = (timeoutMs) => new Promise((resolve) => {
        const started = Date.now()
        const tick = () => {
          if (!lensActive.current || lensFrameRef.current !== null || Date.now() - started >= timeoutMs) {
            resolve()
            return
          }
          setTimeout(tick, 40)
        }
        tick()
      })

      /**
       * Frozen mode: a still copy of the screen with a rectangular hole where the palette
       * is, plus the palette's own frozen magnifier and click hook. The backdrop only
       * supplies the picture; if it cannot be shown (for example a DPI mismatch moves the
       * hole), the palette preview keeps working on its own.
       */
      const openBackdrop = async () => {
        setOverlayBusy(true)
        setPickError(null)
        // Wait for the first frame so the palette has its final lens layout: measuring an
        // intermediate layout is what made the hole larger than the settled palette.
        await waitForLensFrame(1500)
        if (!lensActive.current) {
          setOverlayBusy(false)
          return
        }
        const hole = paletteScreenRect()
        overlayOpen.current = true
        let keepLens = false
        try {
          const query = hole === null ? '' : '?hole=' + [hole.x, hole.y, hole.width, hole.height, hole.radius].join(',')
          const response = await fetch(API + '/pick/overlay' + query, {
            credentials: 'same-origin',
            headers: { accept: 'application/json' },
          })
          const body = await response.json().catch(() => null)
          if (!response.ok) {
            const message = (body && body.error && body.error.message) || 'HTTP ' + response.status
            keepLens = message.indexOf('hole-missed') !== -1
            setPickError(t('pickColorFailed') + ': ' + message)
          }
        } catch (error) {
          keepLens = true
          setPickError(t('pickColorFailed') + ': ' + (error && error.message ? error.message : String(error)))
        } finally {
          overlayOpen.current = false
          setOverlayBusy(false)
          // The backdrop vanished (picked, cancelled, timed out): drop the magnifier too.
          if (!keepLens && lensActive.current) stopLens()
        }
      }

      /** Right-click entry: start the frozen lens; the backdrop follows once it settles. */
      const startFrozen = async () => {
        if (lensOn || overlayBusy) return
        pendingFrozen.current = true
        try {
          await pickScreen('frozen')
        } catch (error) {
          pendingFrozen.current = false
          setOverlayBusy(false)
          setPickError(t('pickColorFailed') + ': ' + (error && error.message ? error.message : String(error)))
        }
      }

      // The backdrop opens from an effect so it measures the committed lens layout.
      useEffect(() => {
        if (!lensOn || !pendingFrozen.current) return
        pendingFrozen.current = false
        void openBackdrop()
      }, [lensOn])

      // While the magnifier runs, the pointer is over another pixel or another window,
      // so the keys are captured at the document level instead of the palette.
      useEffect(() => {
        if (!lensOn) return undefined
        const onKey = (event) => {
          if (event.key === 'Escape') {
            event.preventDefault()
            event.stopPropagation()
            stopLens()
            return
          }
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault()
            event.stopPropagation()
            confirmLens()
          }
        }
        document.addEventListener('keydown', onKey, true)
        return () => document.removeEventListener('keydown', onKey, true)
      }, [lensOn])

      // Start the Host's lens process when the card opens, so the first frame is quick.
      useEffect(() => {
        if (!state.open) return
        fetch(API + '/lens/warm', { credentials: 'same-origin', headers: { accept: 'application/json' } }).catch(() => {})
      }, [state.open])

      useEffect(() => () => {
        lensActive.current = false
        if (lensTimer.current !== 0) clearTimeout(lensTimer.current)
      }, [])

      /** One hint line that matches the frame source and the click hook state. */
      const lensHintText = () => {
        const frozen = lensFrame !== null ? lensFrame.frozen : lensModeRef.current === 'frozen'
        if (lensFrame !== null && lensFrame.armed) {
          return frozen ? t('lensHintFrozenClick') : t('lensHintClick')
        }
        return frozen ? t('lensHintFrozen') : t('lensHint')
      }

      if (!state.open) {
        return h(
          'div',
          { ref: rootRef, className: 'ew-root ew-palette', style: rootStyle },
          h(Styles),
          h(
            'button',
            {
              ref: chipRef,
              type: 'button',
              className: 'ew-chip',
              title: t('paletteOpen'),
              'aria-label': t('paletteOpen'),
              'data-skinned': state.cardSkin === null ? 'false' : 'true',
              style: state.cardSkin === null ? undefined : { background: state.cardSkin, color: contrastText(state.cardSkin) },
              onPointerDown: (event) => beginDrag(event, true),
              onPointerMove: moveDrag,
              onPointerUp: endDrag,
              onPointerCancel: endDrag,
              onClick: () => {
                if (chipClickBlock.current) {
                  chipClickBlock.current = false
                  return
                }
                setPickError(null)
                setState((previous) => ({ ...previous, open: true }))
              },
            },
            h('span', { className: 'ew-chip-glyph' }, glyph('palette', 14)),
            h('span', { className: 'ew-chip-dot', style: { background: hex } }),
            h('span', { className: 'ew-chip-hex' }, hex),
          ),
        )
      }

      const applySv = (event, node) => {
        const rect = node.getBoundingClientRect()
        if (rect.width === 0 || rect.height === 0) return
        const saturation = clamp01((event.clientX - rect.left) / rect.width)
        const value = 1 - clamp01((event.clientY - rect.top) / rect.height)
        setHsv({ s: saturation, v: value })
      }

      const applyHue = (event, node) => {
        const rect = node.getBoundingClientRect()
        if (rect.height === 0) return
        setHsv({ h: clamp01((event.clientY - rect.top) / rect.height) * 360 })
      }

      const modes = [
        { id: 'rgb', label: t('modeRgb') },
        { id: 'hsv', label: t('modeHsv') },
        { id: 'hsl', label: t('modeHsl') },
      ]

      const hueGradient = 'linear-gradient(to right, #ff0000 0%, #ffff00 17%, #00ff00 33%, #00ffff 50%, #0000ff 67%, #ff00ff 83%, #ff0000 100%)'
      const fields = []
      if (state.mode === 'rgb') {
        fields.push(h(Track, {
          key: 'r',
          label: t('channelsR'),
          ariaLabel: 'R',
          value: rgb.r,
          min: 0,
          max: 255,
          gradient: 'linear-gradient(to right, rgb(0,' + rgb.g + ',' + rgb.b + '), rgb(255,' + rgb.g + ',' + rgb.b + '))',
          onChange: (value) => applyRgb({ r: value, g: rgb.g, b: rgb.b }),
        }))
        fields.push(h(Track, {
          key: 'g',
          label: t('channelsG'),
          ariaLabel: 'G',
          value: rgb.g,
          min: 0,
          max: 255,
          gradient: 'linear-gradient(to right, rgb(' + rgb.r + ',0,' + rgb.b + '), rgb(' + rgb.r + ',255,' + rgb.b + '))',
          onChange: (value) => applyRgb({ r: rgb.r, g: value, b: rgb.b }),
        }))
        fields.push(h(Track, {
          key: 'b',
          label: t('channelsB'),
          ariaLabel: 'B',
          value: rgb.b,
          min: 0,
          max: 255,
          gradient: 'linear-gradient(to right, rgb(' + rgb.r + ',' + rgb.g + ',0), rgb(' + rgb.r + ',' + rgb.g + ',255))',
          onChange: (value) => applyRgb({ r: rgb.r, g: rgb.g, b: value }),
        }))
      } else if (state.mode === 'hsv') {
        fields.push(h(Track, {
          key: 'h',
          label: t('channelsH'),
          ariaLabel: 'H',
          value: state.h,
          min: 0,
          max: 360,
          gradient: hueGradient,
          onChange: (value) => setHsv({ h: value }),
        }))
        fields.push(h(Track, {
          key: 's',
          label: t('channelsS'),
          ariaLabel: 'S',
          value: state.s * 100,
          min: 0,
          max: 100,
          gradient: 'linear-gradient(to right, hsl(' + state.h + ' 0% ' + Math.round(state.v * 100) + '%), hsl(' + state.h + ' 100% ' + Math.round(state.v * 50) + '%))',
          onChange: (value) => setHsv({ s: value / 100 }),
        }))
        fields.push(h(Track, {
          key: 'v',
          label: t('channelsV'),
          ariaLabel: 'V',
          value: state.v * 100,
          min: 0,
          max: 100,
          gradient: 'linear-gradient(to right, #000000, ' + toHex(hsvToRgb(state.h, state.s, 1)) + ')',
          onChange: (value) => setHsv({ v: value / 100 }),
        }))
      } else {
        // HSL edits keep the canonical hue, so a grey or black colour can still be
        // re-hued before its saturation is raised.
        fields.push(h(Track, {
          key: 'h',
          label: t('channelsH'),
          ariaLabel: 'H',
          value: state.h,
          min: 0,
          max: 360,
          gradient: hueGradient,
          onChange: (value) => setHsv({ h: value }),
        }))
        fields.push(h(Track, {
          key: 's',
          label: t('channelsS'),
          ariaLabel: 'S',
          value: hsl.s,
          min: 0,
          max: 100,
          gradient: 'linear-gradient(to right, hsl(' + Math.round(state.h) + ' 0% ' + Math.round(hsl.l) + '%), hsl(' + Math.round(state.h) + ' 100% ' + Math.round(hsl.l) + '%))',
          onChange: (value) => applyRgb(hslToRgb(state.h, value, hsl.l)),
        }))
        fields.push(h(Track, {
          key: 'l',
          label: t('channelsL'),
          ariaLabel: 'L',
          value: hsl.l,
          min: 0,
          max: 100,
          gradient: 'linear-gradient(to right, #000000, hsl(' + Math.round(state.h) + ' ' + Math.round(hsl.s) + '% 50%), #ffffff)',
          onChange: (value) => applyRgb(hslToRgb(state.h, hsl.s, value)),
        }))
      }

      return h(
        'div',
        {
          ref: rootRef,
          className: 'ew-root ew-palette',
          style: { ...(rootStyle || {}), '--ew-current': hex },
          onKeyDown: (event) => {
            if (event.key !== 'Escape' || lensOn) return
            event.stopPropagation()
            setState((previous) => ({ ...previous, open: false }))
          },
        },
        h(Styles),
        h(
          'div',
          {
            className: 'ew-card',
            role: 'group',
            'aria-label': t('paletteTitle'),
            'data-skinned': state.cardSkin === null ? 'false' : 'true',
            style: state.cardSkin === null ? undefined : { background: state.cardSkin },
          },
          h(
            'div',
            {
              className: 'ew-card-head',
              title: t('paletteDrag'),
              onPointerDown: (event) => beginDrag(event, false),
              onPointerMove: moveDrag,
              onPointerUp: endDrag,
              onPointerCancel: endDrag,
              onDoubleClick: () => setState((previous) => ({ ...previous, place: null })),
            },
            h('span', { className: 'ew-card-title' }, t('paletteTitle')),
            h('button', {
              type: 'button',
              className: 'ew-card-skin',
              title: t('paletteSwapSkin'),
              'aria-label': t('paletteSwapSkin'),
              onClick: () => setState((previous) => ({ ...previous, cardSkin: previous.cardSkin === null ? hex : null })),
              onDoubleClick: (event) => event.stopPropagation(),
            }, h('span', {
              className: 'ew-card-skin-bar',
              style: { background: state.cardSkin === null ? hex : C.overlay },
            })),
            h('span', { className: 'ew-card-hex' }, lensOn && lensFrame !== null ? lensFrame.hex : hex),
            h(
              'button',
              {
                type: 'button',
                className: 'ew-icon-btn',
                title: t('paletteCollapse'),
                'aria-label': t('paletteCollapse'),
                onClick: () => {
                  stopLens()
                  setState((previous) => ({ ...previous, open: false }))
                },
              },
              glyph('minimize', 14),
            ),
          ),
          lensOn
            ? h(
              'div',
              { className: 'ew-lens' },
              h(
                'div',
                { className: 'ew-lens-view' },
                lensFrame === null
                  ? h('span', { className: 'ew-lens-wait' }, t('lensWaiting'))
                  : h('img', {
                    className: 'ew-lens-img',
                    src: 'data:image/png;base64,' + lensFrame.png,
                    alt: '',
                    draggable: 'false',
                    style: { width: 17 * LENS_ZOOM + 'px', height: 17 * LENS_ZOOM + 'px' },
                  }),
                h('span', { className: 'ew-lens-dot', 'aria-hidden': 'true' }),
              ),
              h(
                'div',
                { className: 'ew-lens-meta' },
                h('span', { className: 'ew-lens-hex' }, lensFrame === null ? '—' : lensFrame.hex),
              ),
              h('div', { className: 'ew-lens-hint' }, lensHintText()),
              h(
                'div',
                { className: 'ew-lens-actions' },
                lensFrame !== null && lensFrame.armed
                  ? h('span', { className: 'ew-lens-key' }, t('lensEnterHint'))
                  : h('button', {
                    type: 'button',
                    className: 'ew-btn',
                    onClick: () => stopLens(),
                  }, t('lensCancel')),
              ),
            )
            : null,
          lensOn ? null : h(
            'div',
            { className: 'ew-sv-wrap' },
            h(
              'div',
              {
                ref: svRef,
                className: 'ew-sv',
                style: { background: 'hsl(' + state.h + ' 100% 50%)' },
                tabIndex: 0,
                role: 'slider',
                'aria-label': t('svLabel'),
                'aria-valuetext': 'S ' + Math.round(state.s * 100) + '%, V ' + Math.round(state.v * 100) + '%',
                onPointerDown: (event) => {
                  event.preventDefault()
                  event.currentTarget.setPointerCapture(event.pointerId)
                  applySv(event, event.currentTarget)
                },
                onPointerMove: (event) => {
                  if (!event.currentTarget.hasPointerCapture(event.pointerId)) return
                  applySv(event, event.currentTarget)
                },
                onKeyDown: (event) => {
                  const step = event.shiftKey ? 0.05 : 0.01
                  if (event.key === 'ArrowLeft') setHsv({ s: Math.max(0, state.s - step) })
                  else if (event.key === 'ArrowRight') setHsv({ s: Math.min(1, state.s + step) })
                  else if (event.key === 'ArrowUp') setHsv({ v: Math.min(1, state.v + step) })
                  else if (event.key === 'ArrowDown') setHsv({ v: Math.max(0, state.v - step) })
                  else return
                  event.preventDefault()
                },
              },
              h('span', { className: 'ew-sv-overlay' }),
              h('span', {
                className: 'ew-sv-thumb',
                style: { left: state.s * 100 + '%', top: (1 - state.v) * 100 + '%' },
              }),
            ),
            h(
              'div',
              {
                ref: hueRef,
                className: 'ew-hue',
                tabIndex: 0,
                role: 'slider',
                'aria-label': t('channelsH'),
                'aria-valuemin': 0,
                'aria-valuemax': 360,
                'aria-valuenow': Math.round(state.h),
                onPointerDown: (event) => {
                  event.preventDefault()
                  event.currentTarget.setPointerCapture(event.pointerId)
                  applyHue(event, event.currentTarget)
                },
                onPointerMove: (event) => {
                  if (!event.currentTarget.hasPointerCapture(event.pointerId)) return
                  applyHue(event, event.currentTarget)
                },
                onKeyDown: (event) => {
                  const step = event.shiftKey ? 10 : 1
                  if (event.key === 'ArrowDown' || event.key === 'ArrowRight') setHsv({ h: Math.min(360, state.h + step) })
                  else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') setHsv({ h: Math.max(0, state.h - step) })
                  else return
                  event.preventDefault()
                },
              },
              h('span', { className: 'ew-hue-thumb', style: { top: state.h / 360 * 100 + '%' } }),
            ),
          ),
          lensOn ? null : h(
            'div',
            { className: 'ew-tabs', role: 'tablist' },
            modes.map((mode) => h(
              'button',
              {
                key: mode.id,
                type: 'button',
                role: 'tab',
                className: 'ew-tab',
                'data-active': state.mode === mode.id ? 'true' : 'false',
                'aria-selected': state.mode === mode.id ? 'true' : 'false',
                onClick: () => setState((previous) => ({ ...previous, mode: mode.id })),
              },
              mode.label,
            )),
          ),
          lensOn ? [] : fields,
          lensOn ? null : h(
            'div',
            { className: 'ew-hex-row' },
            h('span', { className: 'ew-hex-label' }, 'HEX'),
            h(HexField, { hex, onCommit: applyRgb }),
            h(
              'button',
              {
                type: 'button',
                className: 'ew-icon-btn',
                title: t('paletteCopy'),
                'aria-label': t('paletteCopy'),
                onClick: copyHex,
              },
              glyph('copy', 13),
            ),
            h(
              'button',
              {
                type: 'button',
                className: 'ew-icon-btn',
                title: t('pickScreenHint'),
                'aria-label': t('pickScreen'),
                disabled: overlayBusy,
                onClick: () => pickScreen('live'),
                onContextMenu: (event) => {
                  event.preventDefault()
                  startFrozen()
                },
              },
              glyph('dropper', 14),
            ),
          ),
          lensOn ? null : h(
            'div',
            { className: 'ew-recents' },
            h(
              'button',
              {
                key: 'add',
                type: 'button',
                className: 'ew-swatch ew-swatch-add',
                title: t('paletteAdd'),
                'aria-label': t('paletteAdd'),
                onClick: () => remember(hex),
              },
              '+',
            ),
            state.recents.map((entry) => h('button', {
              key: entry,
              type: 'button',
              className: 'ew-swatch',
              style: { background: entry },
              title: entry,
              'aria-label': entry,
              onClick: () => applyHex(entry),
            })),
          ),
          lensOn ? null : h(
            'div',
            { className: 'ew-lib' },
            h(
              'div',
              { className: 'ew-lib-head' },
              h(
                'button',
                {
                  type: 'button',
                  className: 'ew-lib-title',
                  title: state.libraryOpen ? t('libraryCollapse') : t('libraryExpand'),
                  'aria-expanded': state.libraryOpen ? 'true' : 'false',
                  onClick: () => setState((previous) => ({ ...previous, libraryOpen: !previous.libraryOpen })),
                },
                h('span', { className: 'ew-lib-caret', 'data-open': state.libraryOpen ? 'true' : 'false' }, glyph('caret', 12)),
                h('span', null, t('libraryTitle')),
              ),
              h('span', { className: 'ew-lib-page' }, library.pages.length + ' ' + t('libraryPagesSuffix')),
              h('button', {
                type: 'button',
                className: 'ew-lib-btn',
                title: t('libraryNewPage'),
                'aria-label': t('libraryNewPage'),
                onClick: addPage,
              }, '＋' + t('libraryPageShort')),
            ),
            state.libraryOpen ? h(
              'div',
              { className: 'ew-lib-pages' },
              library.pages.map((entry, pageIndex) => h(
                'div',
                {
                  key: pageIndex,
                  ref: (node) => {
                    pageRefs.current[pageIndex] = node
                  },
                  className: 'ew-lib-page-block',
                  'data-dragging': pageDrag !== null && pageDrag.page === pageIndex ? 'true' : 'false',
                  'data-over': pageDrag !== null && pageDrag.over === pageIndex && pageDrag.page !== pageIndex ? 'true' : 'false',
                },
                h(
                  'div',
                  { className: 'ew-lib-page-head' },
                  h('button', {
                    type: 'button',
                    className: 'ew-lib-grip',
                    title: t('libraryMovePage'),
                    'aria-label': t('libraryMovePage'),
                    onPointerDown: (event) => beginPageDrag(event, pageIndex),
                    onPointerMove: movePageDrag,
                    onPointerUp: endPageDrag,
                    onPointerCancel: cancelPageDrag,
                  }, '≡'),
                  h('span', { className: 'ew-lib-page-label' }, String(pageIndex + 1)),
                  h('span', { className: 'ew-lib-page-count' }, String(entry.slots.length)),
                  h('span', { className: 'ew-lib-spacer' }),
                  h('button', {
                    type: 'button',
                    className: 'ew-lib-btn',
                    title: t('librarySort'),
                    'aria-label': t('librarySort'),
                    disabled: entry.slots.filter((slot) => !slot.l).length < 3,
                    onClick: () => sortPage(pageIndex),
                  }, t('librarySortShort')),
                  h('button', {
                    type: 'button',
                    className: 'ew-lib-btn',
                    title: t('libraryDeletePage'),
                    'aria-label': t('libraryDeletePage'),
                    onClick: () => setConfirmDelete(confirmDelete === pageIndex ? null : pageIndex),
                  }, '×'),
                ),
                confirmDelete === pageIndex
                  ? h(
                    'div',
                    { className: 'ew-lib-confirm' },
                    h('span', null, t('libraryDeleteAsk')),
                    h('button', {
                      type: 'button',
                      className: 'ew-lib-confirm-btn',
                      onClick: () => removePage(pageIndex),
                    }, t('libraryDeleteYes')),
                    h('button', {
                      type: 'button',
                      className: 'ew-lib-confirm-btn',
                      onClick: () => setConfirmDelete(null),
                    }, t('libraryDeleteNo')),
                  )
                  : h(
                    'div',
                    { className: 'ew-lib-row' },
                    entry.slots.map((slot, index) => h(
                      'button',
                      {
                        key: index,
                        ref: (node) => {
                          swatchRefs.current[pageIndex + ':' + index] = node
                        },
                        type: 'button',
                        className: 'ew-swatch',
                        'data-locked': slot.l ? 'true' : 'false',
                        'data-dragging': swatchDrag !== null && swatchDrag.page === pageIndex && swatchDrag.index === index ? 'true' : 'false',
                        'data-over': swatchDrag !== null && swatchDrag.overPage === pageIndex && swatchDrag.overIndex === index
                          && !(swatchDrag.page === pageIndex && swatchDrag.index === index) ? 'true' : 'false',
                        style: { background: slot.c },
                        title: slot.c + ' · ' + t('swatchHint'),
                        'aria-label': slot.c,
                        onClick: () => onSwatchClick(slot),
                        onContextMenu: (event) => {
                          event.preventDefault()
                          toggleLock(pageIndex, index)
                        },
                        onPointerDown: (event) => beginSwatchDrag(event, pageIndex, index),
                        onPointerMove: moveSwatchDrag,
                        onPointerUp: endSwatchDrag,
                        onPointerCancel: cancelSwatchDrag,
                      },
                      slot.l ? h('span', { className: 'ew-swatch-lock', 'aria-hidden': 'true' }) : null,
                    )),
                    h('button', {
                      type: 'button',
                      className: 'ew-swatch ew-swatch-add',
                      title: t('libraryAdd'),
                      'aria-label': t('libraryAdd'),
                      onClick: () => addToPage(pageIndex),
                    }, '+'),
                  ),
              )),
            ) : null,
          ),
          lensOn
            ? null
            : (overlayBusy || pickError !== null
              ? h(
                'div',
                { className: 'ew-pick-note', 'data-error': pickError !== null ? 'true' : 'false' },
                pickError !== null ? pickError : t('overlayOpening'),
              )
              : null),
        ),
      )
    }

    /** The hex field: commits only complete 3- or 6-digit values. */
    function HexField(props) {
      const [draft, setDraft] = useState(props.hex)
      const [focused, setFocused] = useState(false)
      const [invalid, setInvalid] = useState(false)
      useEffect(() => {
        if (!focused) {
          setDraft(props.hex)
          setInvalid(false)
        }
      }, [props.hex, focused])

      const commit = (text) => {
        const parsed = parseHex(text)
        if (parsed === null) {
          setInvalid(true)
          return false
        }
        setInvalid(false)
        props.onCommit(parsed)
        return true
      }

      return h('input', {
        className: 'ew-hex-input',
        value: focused ? draft : props.hex,
        spellCheck: 'false',
        maxLength: 7,
        'aria-label': t('hexLabel'),
        style: invalid ? { borderColor: C.error } : undefined,
        title: invalid ? t('invalidHex') : undefined,
        onFocus: () => {
          setFocused(true)
          setDraft(props.hex)
          setInvalid(false)
        },
        onBlur: () => {
          commit(draft)
          setFocused(false)
        },
        onChange: (event) => {
          const text = event.target.value
          setDraft(text)
          if (/^#?[0-9a-f]{3}$/i.test(text.trim()) || /^#?[0-9a-f]{6}$/i.test(text.trim())) commit(text)
          else if (text.trim().length >= 6) setInvalid(true)
          else setInvalid(false)
        },
        onKeyDown: (event) => {
          if (event.key === 'Enter') {
            commit(draft)
            event.currentTarget.blur()
          }
        },
      })
    }

    /* --------------------------------------------------------------- apply */

    /** Read one injected Client service without assuming property access is unrestricted. */
    function serviceOf(ctx, name) {
      try {
        if (typeof ctx.get === 'function') {
          const value = ctx.get(name)
          if (value !== undefined) return value
        }
      } catch {
        // Fall through to property access.
      }
      try {
        return ctx[name]
      } catch {
        return undefined
      }
    }

    /** Apply the two Client surfaces and the dictionary. */
    function apply(ctx) {
      pluginContext = ctx

      // Dictionaries and locale binding; a shell without the service keeps the zh copy.
      const locale = serviceOf(ctx, 'locale')
      if (locale !== undefined && locale !== null) {
        try {
          ctx.effect(() => locale.register(NS, { zh, en }), 'palette: dictionaries')
        } catch (error) {
          console.warn('[palette] locale registration failed', error)
        }
        try {
          const bind = () => {
            translate = locale.bind(NS)
            localeVersion.set((value) => value + 1)
          }
          bind()
          ctx.effect(() => locale.subscribe(bind), 'palette: locale binding')
        } catch (error) {
          console.warn('[palette] locale binding failed', error)
        }
      }

      const slots = serviceOf(ctx, 'slots')
      if (slots === undefined || slots === null) {
        console.warn('[palette] the slots service is unavailable; no surface registered')
        return
      }

      try {
        slots.inject('shell.overlay', () => slots.register({
          name: 'shell.overlay',
          id: NS,
          order: 40,
        }, PaletteOverlay))
      } catch (error) {
        console.warn('[palette] palette registration failed', error)
      }
    }

    exports.isPlugin = true
    exports.inject = ['slots', 'locale']
    exports.apply = apply
    return module.exports
  },
})

