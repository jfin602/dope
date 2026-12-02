import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { FileUri } from '@theia/core/lib/common/file-uri.js';
import { DiskFileSystemProvider } from '@theia/filesystem/lib/node/disk-file-system-provider.js';
import { NodeFileUploadService } from '@theia/filesystem/lib/node/upload/node-file-upload-service.js';
import { ChangeLockAuthority } from '../../packages/agent-core/lib/node/change-lock-authority.js';

test('locked file rejects an agent effect while native save and upload remain usable', async () => {
    const base = await mkdtemp(join(tmpdir(), 'dope-native-agent-lock-'));
    const root = join(base, 'project'), file = join(root, 'locked.txt');
    try {
        await mkdir(root);
        await writeFile(file, 'original');
        const locks = new ChangeLockAuthority(join(base, 'locks'));
        await locks.setExplicit(root, 'locked.txt', true, 0);
        await assert.rejects(locks.withMutation(root, ['locked.txt'], () => writeFile(file, 'agent')),
            /CHANGE_LOCKED/);
        assert.equal(await readFile(file, 'utf8'), 'original');

        const provider = new DiskFileSystemProvider();
        const uri = FileUri.create(file);
        await provider.writeFile(uri, Buffer.from('developer save'), { create: true, overwrite: true });
        assert.equal(await readFile(file, 'utf8'), 'developer save');
        await provider.writeFile(uri, Buffer.from('developer second save'), { create: true, overwrite: true });
        assert.equal(await readFile(file, 'utf8'), 'developer second save');

        const upload = new NodeFileUploadService();
        const staging = join(base, 'upload');
        await writeFile(staging, 'developer upload');
        let status = 0;
        await upload.handleFileUpload({ body: { uri: uri.toString() }, file: { path: staging } } as never,
            { status: (code: number) => { status = code; return { send: () => {} }; },
                sendStatus: (code: number) => { status = code; } } as never);
        assert.equal(status, 200);
        assert.equal(await readFile(file, 'utf8'), 'developer upload');
        assert.equal((await locks.read(root, 'locked.txt')).explicit, true);
    } finally {
        await rm(base, { recursive: true, force: true });
    }
});

test('native bindings and editor resource remain Theia-owned', () => {
    const backend = readFileSync('packages/theia-extension/src/node/backend-module.ts', 'utf8');
    const frontend = readFileSync('packages/theia-extension/src/browser/frontend-module.ts', 'utf8');
    const indicator = readFileSync('packages/theia-extension/src/browser/change-lock-tab-decorator.ts', 'utf8');
    assert.doesNotMatch(backend, /rebind\((DiskFileSystemProvider|NodeFileUploadService)\)/);
    assert.doesNotMatch(frontend, /rebind\(FileResourceResolver\)/);
    assert.match(frontend, /bind\(TabBarDecorator\)\.toService\(AgentChangeLockTabDecorator\)/);
    assert.doesNotMatch(indicator, /readOnly|autosaveable|saveContents|saveStream|saveContentChanges/);
    assert.match(indicator, /explorer\.onDidInvalidate\(\(\) => this\.refresh\(\)\)/);
    assert.match(indicator, /this\.workspace\.onWorkspaceChanged\(\(\) => this\.refresh\(\)\)/);
    assert.match(indicator, /this\.states\.clear\(\)/);
    assert.match(indicator, /state\.inheritedFrom/);
});
