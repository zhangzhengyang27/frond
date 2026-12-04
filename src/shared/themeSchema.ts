/**
 * Frond · 主题 Schema（#12，对标 Vicinae extra/themes/*.toml 的 core/accent/语义子表）
 *
 * 设计目标：把「一套主题 = 少量 core 值 + 语义子表」的结构落到类型层，
 * 让未来的用户主题文件（TOML/JSON 安装）只需提供这份数据即可派生全套令牌。
 *
 * 当前状态（Phase 1）：本文件是 tokens.css 语义层的**结构化提取**（值 1:1 对应，
 * 修改 tokens.css 时必须同步本文件——由 themeSchema.test 不变量测试守护）。
 * 运行时视觉仍由 tokens.css 承载（静态 CSS 无 FOUC），本文件不注入任何样式。
 *
 * 分层（与 Vicinae 主题文件同构）：
 * - core：bg / fg / accent 三元组——主题的「身份」，其余由此派生
 * - semantic 子表：surface（表面分层）/ border（hairline）/ text（文本层级）/
 *   glass（毛玻璃材质）
 * - 模块命名空间（pomo-* / shot-* / launcher-*）不在本 schema——它们是模块
 *   私有令牌，其中 launcher 的强调色是独立拍板（v6 Raycast Atelier，交互蓝），
 *   不随 core.accent 派生
 */

/** 主题身份三元组（对标 Vicinae [colors.core]） */
export interface ThemeCore {
  /** 应用画布底色 */
  bg: string
  /** 主文本色 */
  fg: string
  /** 品牌强调色（Brand Default；launcher 胶囊另有独立拍板的强调色） */
  accent: string
}

/** 语义子表：表面分层（亮度差建立层级） */
export interface ThemeSurfaceTable {
  'surface-0': string
  'surface-1': string
  'surface-2': string
  'surface-3': string
  'surface-hover': string
  'surface-active': string
  'surface-inverse': string
}

/** 语义子表：hairline 描边 */
export interface ThemeBorderTable {
  'border-subtle': string
  'border-default': string
  'border-strong': string
}

/** 语义子表：文本层级（对齐 Apple 官网灰阶） */
export interface ThemeTextTable {
  'text-primary': string
  'text-secondary': string
  'text-tertiary': string
  'text-muted': string
  'text-inverse': string
  /** AA 达标的品牌文本色（白底/深底各一档） */
  'text-brand': string
  'text-danger': string
  'text-success': string
}

/** 语义子表：毛玻璃材质（macOS vibrancy 观感） */
export interface ThemeGlassTable {
  'glass-bg': string
  'glass-bg-strong': string
  'glass-border': string
  'glass-highlight': string
}

export interface ThemeDefinition {
  id: string
  name: string
  appearance: 'light' | 'dark'
  core: ThemeCore
  surface: ThemeSurfaceTable
  border: ThemeBorderTable
  text: ThemeTextTable
  glass: ThemeGlassTable
}

/** 浅色主题（值 1:1 提取自 tokens.css v6 · DESIGN.md 派生 light） */
export const FROND_LIGHT_THEME: ThemeDefinition = {
  id: 'frond-light',
  name: 'Frond Light（DESIGN.md 派生）',
  appearance: 'light',
  core: { bg: '#fff7f7', fg: '#1d1515', accent: '#d30000' },
  surface: {
    'surface-0': '#fff7f7',
    'surface-1': '#f5eded',
    'surface-2': '#ede6e6',
    'surface-3': '#fff7f7',
    'surface-hover': 'rgba(29, 21, 21, 0.05)',
    'surface-active': 'rgba(29, 21, 21, 0.09)',
    'surface-inverse': '#1d1515'
  },
  border: {
    'border-subtle': 'rgba(29, 21, 21, 0.08)',
    'border-default': 'rgba(29, 21, 21, 0.14)',
    'border-strong': 'rgba(29, 21, 21, 0.24)'
  },
  text: {
    'text-primary': '#1d1515',
    'text-secondary': '#4f4444',
    'text-tertiary': '#716a6a',
    'text-muted': '#8c8181',
    'text-inverse': '#fff7f7',
    'text-brand': '#d30000',
    'text-danger': '#b00000',
    'text-success': '#006b4f'
  },
  glass: {
    'glass-bg': 'rgba(255, 247, 247, 0.72)',
    'glass-bg-strong': 'rgba(255, 247, 247, 0.9)',
    'glass-border': 'rgba(29, 21, 21, 0.12)',
    'glass-highlight': 'rgba(255, 255, 255, 0.8)'
  }
}

/** 深色主题（值 1:1 提取自 tokens.css v6 · Raycast Atelier） */
export const FROND_DARK_THEME: ThemeDefinition = {
  id: 'frond-dark',
  name: 'Frond Dark（Raycast Atelier）',
  appearance: 'dark',
  core: { bg: '#07080a', fg: '#f9f9f9', accent: '#55b3ff' },
  surface: {
    'surface-0': '#07080a',
    'surface-1': '#101111',
    'surface-2': '#1b1c1e',
    'surface-3': '#242528',
    'surface-hover': 'rgba(255, 255, 255, 0.06)',
    'surface-active': 'rgba(255, 255, 255, 0.1)',
    'surface-inverse': '#f9f9f9'
  },
  border: {
    'border-subtle': 'rgba(255, 255, 255, 0.06)',
    'border-default': 'rgba(255, 255, 255, 0.1)',
    'border-strong': 'rgba(255, 255, 255, 0.16)'
  },
  text: {
    'text-primary': '#f9f9f9',
    'text-secondary': '#cecece',
    'text-tertiary': '#9c9c9d',
    'text-muted': '#8a8b8e',
    'text-inverse': '#18191a',
    'text-brand': '#8dccff',
    'text-danger': '#ff8b8b',
    'text-success': '#5fc992'
  },
  glass: {
    'glass-bg': 'rgba(16, 17, 17, 0.74)',
    'glass-bg-strong': 'rgba(24, 25, 27, 0.9)',
    'glass-border': 'rgba(255, 255, 255, 0.08)',
    'glass-highlight': 'rgba(255, 255, 255, 0.09)'
  }
}

/** 内置主题（用户主题文件落地后由此扩展） */
export const BUILTIN_THEMES: readonly ThemeDefinition[] = [FROND_LIGHT_THEME, FROND_DARK_THEME]
