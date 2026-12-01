import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { FileUri } from '@theia/core/lib/common/file-uri.js';
import { ChangeLockAuthority } from '../../packages/agent-core/lib/node/change-lock-authority.js';
import { ChangeLockFileSystemProvider } from '../../packages/theia-extension/lib/node/change-lock-filesystem-provider.js';
import { editorLockMessage, guardedEditorSave } from '../../packages/theia-extension/src/change-lock-editor-policy.ts';

test('dirty editor keeps edits while manual and autosave are denied, then unlock permits save', async () => {
    const base = await mkdtemp(join(tmpdir(), 'dope-editor-lock-'));
    const root = join(base, 'project');
    const previous = process.env.XDG_CONFIG_HOME;
    process.env.XDG_CONFIG_HOME = join(base, 'config');
    try {
        await mkdir(join(root, 'src'), { recursive: true });
        await writeFile(join(root, 'src', 'file.ts'), 'disk');
        const locks = new ChangeLockAuthority();
        const provider = new ChangeLockFileSystemProvider();
        const uri = FileUri.create(join(root, 'src', 'file.ts'));
        let buffer = 'dirty', dirty = true;
        const read = () => locks.read(root, 'src/file.ts');
        const save = async () => {
            await provider.writeFile(uri, Buffer.from(buffer), { create: true, overwrite: true });
            dirty = false;
        };
        await locks.setExplicit(root, 'src', true, 0);
        assert.match(editorLockMessage('src/file.ts', await read())!.value, /Unlock that folder in Explorer/);
        for (const reason of ['manual', 'autosave']) {
            await assert.rejects(guardedEditorSave(read, 'src/file.ts', save), /CHANGE_LOCKED/,
                `${reason} must not mark the buffer saved`);
            assert.equal(dirty, true);
            assert.equal(buffer, 'dirty');
            assert.equal(await readFile(join(root, 'src', 'file.ts'), 'utf8'), 'disk');
        }
        await assert.rejects(provider.writeFile(uri, Buffer.from('forged client save'),
            { create: true, overwrite: true }), /CHANGE_LOCKED/);
        await assert.rejects(provider.updateFile(uri, [{ text: 'formatted' }],
            { readEncoding: 'utf8', writeEncoding: 'utf8', overwriteEncoding: false }), /CHANGE_LOCKED/);
        await writeFile(join(root, 'replacement.ts'), 'replacement');
        await assert.rejects(provider.rename(FileUri.create(join(root, 'replacement.ts')), uri,
            { overwrite: true }), /CHANGE_LOCKED/);
        await assert.rejects(provider.rename(FileUri.create(join(root, 'src', 'file.ts')),
            FileUri.create(join(root, 'moved.ts')), { overwrite: true }), /CHANGE_LOCKED/);
        await locks.setExplicit(root, 'src', false, 1);
        assert.equal(editorLockMessage('src/file.ts', await read()), undefined);
        await guardedEditorSave(read, 'src/file.ts', save);
        assert.equal(dirty, false);
        assert.equal(await readFile(join(root, 'src', 'file.ts'), 'utf8'), 'dirty');
    } finally {
        if (previous === undefined) delete process.env.XDG_CONFIG_HOME;
        else process.env.XDG_CONFIG_HOME = previous;
        await rm(base, { recursive: true, force: true });
    }
});

test('save checks current state and fails closed on status error, preserving other readonly rules', async () => {
    let state = { revision: 0, explicit: false, inheritedFrom: undefined as string | undefined };
    let saves = 0;
    const read = async () => state;
    const save = async () => { saves++; };
    state = { revision: 1, explicit: true, inheritedFrom: undefined };
    await assert.rejects(guardedEditorSave(read, 'file.ts', save), /CHANGE_LOCKED/);
    state = { revision: 2, explicit: false, inheritedFrom: undefined };
    await guardedEditorSave(read, 'file.ts', save);
    assert.equal(saves, 1);
    await assert.rejects(guardedEditorSave(async () => { throw new Error('registry unavailable'); }, 'file.ts', save),
        /registry unavailable/);
    assert.equal(saves, 1);
    assert.match(editorLockMessage('file.ts')!.value, /status unavailable/);
    const source = readFileSync('packages/theia-extension/src/browser/change-lock-editor-resource.ts', 'utf8');
    assert.match(source, /protection \|\| resource\.readOnly/);
    assert.match(source, /key === 'autosaveable'/);
    assert.match(source, /key === 'saveContents' \|\| key === 'saveStream' \|\| key === 'saveContentChanges'/);
    assert.match(source, /onDidInvalidate\(\(\) => this\.refreshAll\(\)\)/);
    assert.match(readFileSync('packages/theia-extension/src/browser/frontend-module.ts', 'utf8'),
        /rebind\(FileResourceResolver\)\.to\(ChangeLockEditorResourceResolver\)/);
});
