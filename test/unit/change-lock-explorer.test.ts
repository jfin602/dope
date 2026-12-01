import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import { explorerLockAction, explorerLockLabel } from '../../packages/theia-extension/src/explorer-lock-state.ts';

const source = (path: string) => readFileSync(resolve(import.meta.dirname, '../..', path), 'utf8');

test('Explorer lock actions keep inherited protection and permit removing an explicit child lock', () => {
    const clear = { revision: 3, explicit: false };
    const inherited = { revision: 3, explicit: false, inheritedFrom: 'docs' };
    const explicitChild = { revision: 3, explicit: true, inheritedFrom: 'docs' };
    assert.equal(explorerLockAction(clear, true), 'lock');
    assert.equal(explorerLockAction(clear, false), 'none');
    assert.equal(explorerLockAction(inherited, true), 'none');
    assert.equal(explorerLockAction(inherited, false), 'explain-inheritance');
    assert.equal(explorerLockAction(explicitChild, false), 'unlock');
    assert.equal(explorerLockAction(undefined, true), 'none');
    assert.match(explorerLockLabel(inherited, false), /Inherited change lock from docs/);
    assert.match(explorerLockLabel(explicitChild, false), /also inherited from docs/);
    assert.match(explorerLockLabel(undefined, false, 'offline'), /unavailable: offline/);
});

test('P5 wires native menu and backend authority while keeping activation off for P6', () => {
    const backend = source('packages/theia-extension/src/node/change-lock-explorer-backend.ts');
    const frontend = source('packages/theia-extension/src/browser/frontend-module.ts');
    const commands = source('packages/theia-extension/src/browser/explorer-change-lock.ts');
    const widget = source('packages/theia-extension/src/browser/explorer-search-widget.ts');
    const css = source('packages/theia-extension/src/browser/dope.css');
    assert.match(backend, /CHANGE_LOCK_EXPLORER_ACTIVE = false/);
    assert.match(backend, /if \(!CHANGE_LOCK_EXPLORER_ACTIVE\) throw/);
    assert.match(backend, /authority\.setExplicit\(/);
    assert.match(frontend, /bind\(MenuContribution\)\.toService\(ExplorerChangeLocks\)/);
    assert.match(commands, /registerMenuAction\(NavigatorContextMenu\.MODIFICATION/);
    assert.match(commands, /this\.service\.set\(target\.projectUri, target\.relativePath, locked, state\.revision\)/);
    assert.match(commands, /this\.generation\+\+;/);
    assert.match(commands, /this\.states\.clear\(\); this\.errors\.clear\(\); this\.pending\.clear\(\); this\.states\.set\(key, next\)/);
    assert.match(widget, /renderTailDecorations\(node: TreeNode, props: NodeProps\)/);
    assert.match(css, /\.dope-explorer-lock-indicator[^\n]*margin-left: auto/);
});

test('backend denies mutation while P6 activation is pending', async () => {
    const require = createRequire(import.meta.url);
    const { ChangeLockExplorerBackend } = require('../../packages/theia-extension/lib/node/change-lock-explorer-backend.js');
    let writes = 0;
    let readInput: unknown;
    const backend = new ChangeLockExplorerBackend({
        read: async (root: string, path: string) => { readInput = { root, path }; return { revision: 0, explicit: false }; },
        setExplicit: async () => { writes++; return { revision: 1, explicit: true }; }
    });
    assert.equal(await backend.available(), false);
    assert.deepEqual(await backend.read('file:///tmp', 'test.txt'), { revision: 0, explicit: false });
    assert.deepEqual(readInput, { root: '/tmp', path: 'test.txt' });
    assert.throws(() => backend.read('https://example.com/project', 'test.txt'), /Invalid change-lock project/);
    assert.throws(() => backend.set('file:///tmp', 'test.txt', true, 0), /await native editor protection/);
    assert.equal(writes, 0);
});
