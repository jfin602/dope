import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { FileUri } from '@theia/core/lib/common/file-uri.js';
import { ChangeLockAuthority } from '../../packages/agent-core/lib/node/change-lock-authority.js';
import { ChangeLockFileSystemProvider } from '../../packages/theia-extension/lib/node/change-lock-filesystem-provider.js';

test('native provider guards write, create, delete and both move endpoints', async () => {
    const base = await mkdtemp(join(tmpdir(), 'dope-native-lock-'));
    const root = join(base, 'project');
    const previousConfig = process.env.XDG_CONFIG_HOME;
    process.env.XDG_CONFIG_HOME = join(base, 'config');
    try {
        await mkdir(root);
        await writeFile(join(root, 'protected.txt'), 'original');
        const provider = new ChangeLockFileSystemProvider();
        const locks = new ChangeLockAuthority();
        const uri = (path: string) => FileUri.create(join(root, path));
        await locks.setExplicit(root, 'protected.txt', true, 0);
        await assert.rejects(provider.writeFile(uri('protected.txt'), Buffer.from('bad'),
            { create: true, overwrite: true }), /CHANGE_LOCKED/);
        await assert.rejects(provider.delete(uri('protected.txt'), { recursive: false, useTrash: false }), /CHANGE_LOCKED/);
        await provider.writeFile(uri('free.txt'), Buffer.from('free'), { create: true, overwrite: true });
        await assert.rejects(provider.rename(uri('free.txt'), uri('protected.txt'), { overwrite: true }), /CHANGE_LOCKED/);
        await assert.rejects(provider.rename(uri('protected.txt'), uri('moved.txt'), { overwrite: true }), /CHANGE_LOCKED/);
        assert.equal(await readFile(join(root, 'protected.txt'), 'utf8'), 'original');
        assert.equal(await readFile(join(root, 'free.txt'), 'utf8'), 'free');
        await locks.setExplicit(root, 'protected.txt', false, 1);
        await provider.writeFile(uri('protected.txt'), Buffer.from('allowed'), { create: true, overwrite: true });
        assert.equal(await readFile(join(root, 'protected.txt'), 'utf8'), 'allowed');
        const fd = await provider.open(uri('free.txt'), { create: true });
        let lockPublished = false;
        const lock = locks.setExplicit(root, 'free.txt', true, 2).then(() => { lockPublished = true; });
        await new Promise(resolve => setTimeout(resolve, 30));
        assert.equal(lockPublished, false);
        await provider.write(fd, 0, Buffer.from('held'), 0, 4);
        await provider.close(fd);
        await lock;
        assert.equal(await readFile(join(root, 'free.txt'), 'utf8'), 'held');
        await assert.rejects(provider.open(uri('free.txt'), { create: true }), /CHANGE_LOCKED/);
        assert.equal(await readFile(join(root, 'free.txt'), 'utf8'), 'held');
    } finally {
        if (previousConfig === undefined) delete process.env.XDG_CONFIG_HOME;
        else process.env.XDG_CONFIG_HOME = previousConfig;
        await rm(base, { recursive: true, force: true });
    }
});
