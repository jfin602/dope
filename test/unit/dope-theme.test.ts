import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { dopeDarkTheme } from '../../packages/theia-extension/src/browser/dope-theme.ts';

const root = new URL('../../', import.meta.url).pathname;
const css = readFileSync(join(root, 'packages/theia-extension/src/browser/dope.css'), 'utf8');
const moduleSource = readFileSync(join(root, 'packages/theia-extension/src/browser/frontend-module.ts'), 'utf8');

function luminance(hex: string): number {
  const channels = hex.slice(1).match(/../g)!.map(value => parseInt(value, 16) / 255);
  const [red, green, blue] = channels.map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function contrast(first: string, second: string): number {
  const values = [luminance(first), luminance(second)].sort((a, b) => b - a);
  return (values[0] + 0.05) / (values[1] + 0.05);
}

function mix(first: string, second: string, weight: number): string {
  const firstChannels = first.slice(1).match(/../g)!.map(value => parseInt(value, 16));
  const secondChannels = second.slice(1).match(/../g)!.map(value => parseInt(value, 16));
  return `#${firstChannels.map((value, index) => Math.round(value * weight + secondChannels[index] * (1 - weight)).toString(16).padStart(2, '0')).join('')}`;
}

test('Dope Dark registers through the normal frontend contribution with the dark editor base', () => {
  assert.equal(dopeDarkTheme.id, 'dope-dark');
  assert.equal(dopeDarkTheme.label, 'Dope Dark');
  assert.equal(dopeDarkTheme.type, 'dark');
  assert.equal(dopeDarkTheme.editorTheme, 'dark-theia');
  assert.match(moduleSource, /get\(ThemeService\)\.register\(dopeDarkTheme\)/);
  assert.match(moduleSource, /import '\.\/dope\.css'/);
});

test('custom side panels use the Explorer background without recoloring center or bottom widgets', () => {
  assert.match(css, /\.theia-side-panel :is\(\.dope-mind-view, \.dope-smap-view, \.dope-chat-panel\) \{ background: var\(--theia-sideBar-background\); \}/);
  for (const selector of ['dope-mind-view', 'dope-smap-view', 'dope-chat-panel']) {
    assert.match(css, new RegExp(`\\.${selector} \\{[^}]*background: var\\(--theia-editor-background\\);`));
  }
  assert.doesNotMatch(css, /\.dope-chat-panel \{[^}]*background: var\(--theia-sideBar-background\)/);
});

test('activation scope is removed on theme change', () => {
  const classes = new Set<string>();
  const previousDocument = globalThis.document;
  Object.assign(globalThis, { document: { body: { classList: {
    add: (value: string) => classes.add(value),
    remove: (value: string) => classes.delete(value),
  } } } });
  try {
    dopeDarkTheme.activate?.();
    assert.deepEqual([...classes], ['dope-dark']);
    dopeDarkTheme.deactivate?.();
    assert.equal(classes.size, 0);
  } finally {
    Object.assign(globalThis, { document: previousDocument });
  }
});

test('jfin.dev faces are bundled for Dope Dark chrome without changing editor font tokens', () => {
  const fontDir = join(root, 'packages/theia-extension/src/browser/fonts');
  for (const name of [
    'ibm-plex-sans-latin-wght-normal.woff2',
    'ibm-plex-mono-latin-500-normal.woff2',
    'ibm-plex-mono-latin-600-normal.woff2',
    'ibm-plex-mono-latin-700-normal.woff2',
  ]) {
    assert.ok(readFileSync(join(fontDir, name)).length > 10000, name);
    assert.match(css, new RegExp(`fonts/${name.replaceAll('.', '\\.')}`));
  }
  for (const family of ['sans', 'mono']) {
    assert.match(readFileSync(join(fontDir, `ibm-plex-${family}-license.txt`), 'utf8'), /SIL Open Font License, Version 1\.1/);
  }
  assert.match(css, /--dope-ui-font-family: "IBM Plex Sans", ui-sans-serif, system-ui, sans-serif;/);
  assert.match(css, /--dope-ui-heading-font-family: "IBM Plex Mono", ui-monospace, monospace;/);
  assert.match(css, /body\.dope-dark :is\([\s\S]*?\.lm-MenuBar,[\s\S]*?\.lm-Menu,[\s\S]*?\.dope-chat-panel button[\s\S]*?\) \{\s*font-family: var\(--dope-ui-font-family\);/);
  assert.match(css, /body\.dope-dark #theia-statusBar \.element,[\s\S]*?body\.dope-dark #quick-input-container input \{\s*font-family: var\(--dope-ui-font-family\);/);
  assert.match(css, /\.theia-TreeNodeSegment\[id\]/, 'tree captions receive the interface face');
  assert.doesNotMatch(css, /\s\.theia-TreeNodeSegment,/, 'icon containers retain the codicon face');
  const chromeRule = css.slice(css.indexOf('/* Workbench chrome only'), css.indexOf('body.dope-dark #theia-statusBar'));
  assert.doesNotMatch(chromeRule, /#[\w-]+/, 'ID specificity would override the later heading face');
  assert.ok(css.indexOf('--dope-ui-heading-font-family);') > css.indexOf('body.dope-dark #theia-statusBar'));
  assert.doesNotMatch(css, /--theia-(?:ui|code|monospace)-font-family:\s*"IBM Plex/);
  assert.doesNotMatch(css, /body\.dope-dark\s*\{[^}]*(?:^|\n)\s*font-family:/m);
  assert.doesNotMatch(css, /body\.dope-dark :is\([^)]*(?:\.monaco-editor|\.xterm|\.dope-chat-message-content|\.dope-native-document-formatted)/);
});

test('restrained-orange palette is centralized and widget rules consume semantic tokens', () => {
  const themeStart = css.indexOf('.dope-dark {');
  assert.ok(themeStart > 0);
  const widgetCss = css.slice(0, themeStart);
  const themeCss = css.slice(themeStart).split('\n}')[0];
  for (const [name, color] of Object.entries({
    background: '#1F1F1F', primary: '#FF7A1A', highlight: '#FFB15C', deep: '#C75100',
    'control-background': '#303030', 'control-border': '#484848', 'on-pressed': '#FFFFFF',
  })) {
    assert.match(themeCss, new RegExp(`--dope-${name}: ${color};`, 'i'));
    assert.equal(css.match(new RegExp(color, 'gi'))?.length, 1, color);
  }
  assert.doesNotMatch(css, /#(?:336699|4FA3A5|34787A|78BFC0)\b/i);
  assert.doesNotMatch(widgetCss, /#[0-9a-f]{6}\b/i);
  assert.doesNotMatch(widgetCss, /--theia-[\w-]+:\s*var\(--dope-/);
  assert.match(themeCss, /--dope-on-primary: var\(--dope-background\);/);
  assert.match(themeCss, /--dope-text-accent: color-mix\(in srgb, var\(--dope-primary\) 70%, white\);/);
  assert.match(themeCss, /--dope-focus: color-mix\(in srgb, var\(--dope-control-border\) 55%, white\);/);
  assert.match(themeCss, /--dope-selected-background: color-mix\(in srgb, var\(--dope-primary\) 15%, var\(--dope-control-background\)\);/);
  assert.match(themeCss, /--dope-action-background: var\(--dope-primary\);/);
  assert.match(themeCss, /--dope-action-hover: var\(--dope-highlight\);/);
  assert.match(themeCss, /--dope-action-pressed: var\(--dope-deep\);/);
  assert.match(themeCss, /--dope-ready: var\(--theia-testing-iconPassed, var\(--theia-foreground\)\);/);
  for (const token of ['editor-background', 'focusBorder', 'button-background', 'button-hoverBackground',
    'textLink-foreground', 'activityBar-activeBorder', 'tab-activeBorder', 'list-activeSelectionBackground',
    'editor-selectionBackground', 'badge-background', 'progressBar-background']) {
    assert.match(themeCss, new RegExp(`--theia-${token}:`));
  }
  for (const token of ['pickerGroup-foreground',
    'notificationLink-foreground', 'list-highlightForeground', 'list-focusHighlightForeground',
    'editorSuggestWidget-highlightForeground', 'editorSuggestWidget-focusHighlightForeground',
    'editorHoverWidget-highlightForeground', 'editorLink-activeForeground', 'selection-background']) {
    assert.match(themeCss, new RegExp(`--theia-${token}: var\\(--dope-(?:text-accent|selected-background)\\);`));
  }
  for (const token of ['focusBorder', 'list-focusOutline', 'inputOption-activeBorder', 'radio-activeBorder']) {
    assert.match(themeCss, new RegExp(`--theia-${token}: var\\(--dope-focus\\);`));
  }
  for (const token of ['menu-selectionBackground', 'quickInputList-focusBackground',
    'editorActionList-focusBackground', 'editorSuggestWidget-selectedBackground']) {
    assert.match(themeCss, new RegExp(`--theia-${token}: var\\(--dope-selected-background\\);`));
  }
  assert.match(themeCss, /--theia-button-background: var\(--dope-control-background\);/);
  assert.match(themeCss, /--theia-button-hoverBackground: var\(--dope-control-hover\);/);
  assert.match(themeCss, /--theia-button-secondaryBackground: var\(--dope-control-background\);/);
  assert.match(themeCss, /--theia-button-secondaryHoverBackground: var\(--dope-control-hover\);/);
  assert.match(themeCss, /--theia-input-border: var\(--dope-control-border\);/);
  assert.match(themeCss, /--theia-widget-border: var\(--dope-control-border\);/);
  assert.match(themeCss, /--theia-editor-selectionBackground: color-mix\(in srgb, var\(--dope-primary\) 22%, transparent\);/);
  assert.match(themeCss, /--theia-list-activeSelectionForeground: var\(--theia-foreground\);/);
  assert.match(themeCss, /--theia-activityBarBadge-background: var\(--dope-control-border\);/);
  assert.match(themeCss, /--theia-badge-background: var\(--dope-control-border\);/);
  assert.match(themeCss, /--theia-progressBar-background: var\(--dope-focus\);/);
  assert.match(themeCss, /--theia-activityBar-foreground: var\(--theia-foreground\);/);
  assert.match(css, /button\.dope-action-primary/);
  assert.match(css, /\.dope-dark :is\(\.dope-ai-center, \.dope-smap-view\) button\.dope-action-primary \{\s*color: var\(--dope-on-primary, var\(--theia-button-foreground\)\);/);
  assert.match(css, /\.dope-dark :is\(\.dope-ai-center, \.dope-smap-view\) button\.dope-action-primary:hover:not\(:disabled\) \{\s*background: var\(--dope-action-hover, var\(--theia-button-hoverBackground\)\);/);
  assert.match(css, /\.dope-dark :is\(\.dope-ai-center, \.dope-smap-view\) button\.dope-action-primary:active:not\(:disabled\) \{\s*color: var\(--dope-on-pressed\);\s*background: var\(--dope-action-pressed\);/);
  assert.match(css, /\.dope-dark \.dope-smap-view button\.dope-action-outline \{\s*color: var\(--dope-text-accent, var\(--theia-button-foreground\)\);/);
  assert.match(css, /\.dope-ai-center button\.dope-ai-connection\[aria-current="true"\] \{[^}]*border-left-color: var\(--theia-focusBorder\); font-weight: 600;/);
  for (const app of ['browser', 'electron']) {
    const manifest = JSON.parse(readFileSync(join(root, `apps/${app}/package.json`), 'utf8'));
    assert.equal(manifest.theia.frontend.config.defaultTheme, 'dope-dark');
    assert.equal(manifest.theia.frontend.config.preferences['workbench.colorTheme'], undefined);
  }
});

test('primary, hover, pressed, link, and keyboard focus colors meet their contrast roles', () => {
  const background = '#1F1F1F';
  const primary = '#FF7A1A';
  const highlight = '#FFB15C';
  const deep = '#C75100';
  assert.ok(contrast(background, primary) >= 4.5, 'dark text on primary action');
  assert.ok(contrast(background, highlight) >= 4.5, 'dark text on hover action');
  assert.ok(contrast('#FFFFFF', deep) >= 4.5, 'light text on deep pressed action');
  assert.ok(contrast(mix(primary, '#FFFFFF', 0.7), background) >= 4.5, 'accent link text');
  assert.ok(contrast(mix('#484848', '#FFFFFF', 0.55), '#3C3C3C') >= 3, 'focus indicator on a dark input');
});

test('Work uses paired Light (Theia) action colors and local readable surfaces', () => {
  const theiaColors = readFileSync(join(root, 'node_modules/@theia/core/src/browser/common-frontend-contribution.ts'), 'utf8');
  assert.match(theiaColors, /id: 'button\.foreground',\s*defaults: Color\.white/);
  assert.match(theiaColors, /id: 'button\.background',[\s\S]*?light: '#007ACC'/);
  assert.match(theiaColors, /id: 'button\.hoverBackground',[\s\S]*?light: Color\.darken\('button\.background', 0\.2\)/);
  assert.ok(contrast('#FFFFFF', '#007ACC') >= 4.5, 'Light (Theia) primary action default');
  assert.ok(contrast('#FFFFFF', mix('#007ACC', '#000000', 0.8)) >= 4.5, 'Light (Theia) hover action');
  assert.ok(contrast(mix('#333333', '#FFFFFF', 0.55), '#FFFFFF') >= 3, 'light surface border');
  assert.ok(contrast(mix('#333333', '#FFFFFF', 0.65), '#FFFFFF') >= 3, 'light surface focus');

  const scope = css.slice(css.indexOf('/* Work uses matched Theia surface/text pairs'));
  assert.match(scope, /\.dope-chat-content-work \{[^}]*--dope-work-text: var\(--theia-editor-foreground/);
  assert.match(scope, /--dope-work-primary: var\(--theia-button-background\);\s*--dope-work-primary-text: var\(--theia-button-foreground\);/);
  assert.match(scope, /\.dope-dark \.dope-chat-content-work \{[^}]*--dope-work-primary: var\(--dope-action-background\);[^}]*--dope-work-primary-text: var\(--dope-on-primary\);/);
  for (const selector of ['dope-work-next', 'dope-work-progress', 'dope-work-command', 'dope-work-diagnostics', 'dope-work-row-meta', 'dope-work-transcript-status']) {
    assert.match(scope, new RegExp(`\\.${selector}\\b`), selector);
  }
  assert.match(scope, /button\.dope-work-primary \{\s*color: var\(--dope-work-primary-text\);\s*background: var\(--dope-work-primary\);/);
  assert.match(scope, /\.dope-chat-panel \.dope-work-scroll button\.dope-work-primary \{ color: var\(--dope-work-primary-text\); \}/);
  assert.match(scope, /\.dope-work-scroll \.dope-work-next \{[^}]*border-left: 3px solid var\(--dope-work-border\);[^}]*color: var\(--dope-work-text\);/);
  assert.match(scope, /\.dope-work-scroll \.dope-work-start \{[^}]*border: 1px solid var\(--dope-work-border\);[^}]*color: var\(--dope-work-text\);/);
  assert.match(scope, /button:disabled,[\s\S]*?opacity: 1;[^}]*border: 1px dashed var\(--dope-work-border\);/);
  assert.match(scope, /:focus-visible \{\s*outline: 2px solid var\(--dope-work-focus\);/);
  assert.match(scope, /\.dope-chat-content-work button \{ max-width: 100%; white-space: normal; overflow-wrap: anywhere; \}/);
  assert.doesNotMatch(scope, /(?:^|\n)(?!\s*\/)[^\n{]*:root[^\n{]*\{/);
});

test('Dope Dark status bar uses a dark base, one continuous Git accent, and semantic diagnostics', () => {
  for (const token of ['statusBar-background', 'statusBar-noFolderBackground']) {
    assert.match(css, new RegExp(`--theia-${token}: var\\(--dope-background\\);`));
  }
  for (const token of ['statusBar-foreground', 'statusBar-noFolderForeground']) {
    assert.match(css, new RegExp(`--theia-${token}: var\\(--theia-foreground\\);`));
  }
  assert.doesNotMatch(css, /--theia-statusBar-(?:foreground|noFolderForeground): var\(--dope-primary\)/);
  for (const id of ['0', '1']) {
    assert.match(css, new RegExp(`\\.dope-dark #theia-statusBar \\.area \\[id="status-bar-scm\\.status\\.${id}"\\]`));
  }
  assert.match(css, /background: var\(--dope-primary\);\s*color: var\(--dope-on-primary\);\s*box-shadow: calc\(-1 \* var\(--theia-ui-padding\)\) 0 0 var\(--dope-primary\);/);
  for (const [severity, token] of Object.entries({
    error: 'editorError-foreground', warning: 'editorWarning-foreground',
    info: 'editorInfo-foreground', hint: 'successBackground',
  })) {
    assert.match(css, new RegExp(`\\.dope-dark #status-bar-problem-marker-status \\.codicon-${severity} \\+ span \\{\\s*color: var\\(--theia-${token}\\);`));
  }
});
