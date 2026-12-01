import assert from 'node:assert/strict';
import { link, mkdir, mkdtemp, readFile, readdir, rename, rm, symlink, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { ChangeLockAuthority } from '../../packages/agent-core/lib/node/change-lock-authority.js';

async function fixture(run: (root: string, other: string, authority: ChangeLockAuthority, config: string) => Promise<void>) {
    const base = await mkdtemp(join(tmpdir(), 'dope-change-lock-'));
    const root = join(base, 'project'), other = join(base, 'other'), config = join(base, 'config');
    await Promise.all([mkdir(root), mkdir(other)]);
    try { await run(root, other, new ChangeLockAuthority(config), config); }
    finally { await rm(base, { recursive: true, force: true }); }
}

test('project identity, independent registries, restart persistence, and aliases', async () => fixture(async (root, other, locks, config) => {
    await mkdir(join(root, 'src'));
    await writeFile(join(root, 'src', 'a.ts'), 'original');
    assert.deepEqual(await locks.read(root, 'src/a.ts'), { revision: 0, explicit: false, inheritedFrom: undefined });
    assert.equal((await locks.setExplicit(root, 'src/a.ts', true, 0)).revision, 1);
    assert.equal((await new ChangeLockAuthority(config).read(root, 'src/a.ts')).explicit, true);
    assert.equal((await locks.read(other, 'a.ts')).explicit, false);
    await assert.rejects(locks.read(`${root}/../project`, 'src/a.ts'), /Unsafe/);
    await assert.rejects(locks.read(root, '../other/a.ts'), /Unsafe/);
    await assert.rejects(locks.read(root, 'src//a.ts'), /Unsafe/);
    await assert.rejects(locks.read(root, '/src/a.ts'), /Unsafe/);
    await symlink(join(root, 'src'), join(root, 'alias'));
    await assert.rejects(locks.read(root, 'alias/a.ts'), /Unsafe/);
    await assert.rejects(locks.read(root, 'src/../src/a.ts'), /Unsafe/);
    await assert.rejects(locks.read(root, 'src/missing/a.ts/../b.ts'), /Unsafe/);
    await assert.rejects(new ChangeLockAuthority(join(root, '.dope')).read(root, 'src/a.ts'), /overlaps/);
    await assert.rejects(locks.read(root, 'src/a.ts').then(() => locks.setExplicit(root, 'src/a.ts', false, 0)), /Stale/);
    assert.equal(await readFile(join(root, 'src', 'a.ts'), 'utf8'), 'original');
}));

test('recursive matching, explicit child survival, creation, source/destination and hard links', async () => fixture(async (root, _other, locks) => {
    await mkdir(join(root, 'locked'));
    await mkdir(join(root, 'sibling'));
    await writeFile(join(root, 'locked', 'child'), 'original');
    await link(join(root, 'locked', 'child'), join(root, 'sibling', 'alias'));
    let revision = (await locks.setExplicit(root, 'locked', true, 0)).revision;
    assert.deepEqual(await locks.read(root, 'locked/child'), { revision, explicit: false, inheritedFrom: 'locked' });
    assert.equal((await locks.read(root, 'sibling/free')).inheritedFrom, undefined);
    await assert.rejects(locks.withMutation(root, ['locked/new'], async () => writeFile(join(root, 'locked', 'new'), 'bad')), /CHANGE_LOCKED/);
    await assert.rejects(locks.withMutation(root, ['locked'], async () => rm(join(root, 'locked'), { recursive: true })), /CHANGE_LOCKED/);
    await assert.rejects(locks.withMutation(root, ['sibling/alias'], async () => writeFile(join(root, 'sibling', 'alias'), 'bad')), /CHANGE_LOCKED/);
    await assert.rejects(locks.withMutation(root, ['sibling/free', 'locked/child'], async () => {}), /CHANGE_LOCKED/);
    await locks.withMutation(root, ['sibling/free'], async () => writeFile(join(root, 'sibling', 'free'), 'ok'));
    revision = (await locks.setExplicit(root, 'locked/child', true, revision)).revision;
    revision = (await locks.setExplicit(root, 'locked', false, revision)).revision;
    assert.deepEqual(await locks.read(root, 'locked/child'), { revision, explicit: true, inheritedFrom: undefined });
    assert.equal((await locks.setExplicit(root, 'locked/child', false, revision)).explicit, false);
    await locks.withMutation(root, ['locked/child'], async () => writeFile(join(root, 'locked', 'child'), 'allowed'));
}));

test('native absolute paths serialize against a new project lock and reject aliases', async () => fixture(async (root, other, locks) => {
    await writeFile(join(root, 'protected'), 'original');
    await writeFile(join(root, 'free'), 'free');
    await locks.setExplicit(root, 'protected', true, 0);
    await assert.rejects(locks.withAbsoluteMutation([join(root, 'protected')], async () =>
        writeFile(join(root, 'protected'), 'bad')), /CHANGE_LOCKED/);
    await assert.rejects(locks.withAbsoluteMutation([join(root, 'free'), join(root, 'protected')], async () =>
        writeFile(join(root, 'free'), 'bad')), /CHANGE_LOCKED/);
    assert.equal(await readFile(join(root, 'free'), 'utf8'), 'free');
    await locks.withAbsoluteMutation([join(root, 'free')], async () => writeFile(join(root, 'free'), 'allowed'));
    await link(join(root, 'protected'), join(other, 'alias'));
    await assert.rejects(locks.withAbsoluteMutation([join(other, 'alias')], async () =>
        writeFile(join(other, 'alias'), 'bad')), /Unsafe native mutation alias/);
    assert.equal(await readFile(join(root, 'protected'), 'utf8'), 'original');
}));

test('state changes serialize with effects and concurrent revisions', async () => fixture(async (root, _other, locks, config) => {
    await writeFile(join(root, 'file'), 'old');
    let started!: () => void, release!: () => void;
    const entered = new Promise<void>(resolve => { started = resolve; });
    const held = new Promise<void>(resolve => { release = resolve; });
    const effect = locks.withMutation(root, ['file'], async () => { started(); await held; await writeFile(join(root, 'file'), 'new'); });
    await entered;
    const pending = new ChangeLockAuthority(config).setExplicit(root, 'file', true, 0);
    const raced = await Promise.race([pending.then(() => 'done'), new Promise(resolve => setTimeout(() => resolve('waiting'), 30))]);
    assert.equal(raced, 'waiting');
    release();
    await effect;
    assert.equal((await pending).revision, 1);
    await assert.rejects(locks.withMutation(root, ['file'], async () => writeFile(join(root, 'file'), 'bad')), /CHANGE_LOCKED/);
    assert.equal(await readFile(join(root, 'file'), 'utf8'), 'new');
    await assert.rejects(locks.setExplicit(root, 'file', false, 0), /Stale/);
    await assert.rejects(locks.withMutation(root, [], async () => writeFile(join(root, 'file'), 'bad')), /requires affected paths/);
}));

test('concurrent policy writers cannot both accept one revision', async () => fixture(async (root, _other, locks, config) => {
    await Promise.all([writeFile(join(root, 'a'), 'a'), writeFile(join(root, 'b'), 'b')]);
    const outcomes = await Promise.allSettled([
        locks.setExplicit(root, 'a', true, 0),
        new ChangeLockAuthority(config).setExplicit(root, 'b', true, 0)]);
    assert.equal(outcomes.filter(item => item.status === 'fulfilled').length, 1);
    assert.equal(outcomes.filter(item => item.status === 'rejected').length, 1);
    const a = await locks.read(root, 'a'), b = await locks.read(root, 'b');
    assert.equal(Number(a.explicit) + Number(b.explicit), 1);
}));

test('replacement of a project at the same path cannot inherit an empty registry', async () => fixture(async (root, _other, locks, config) => {
    await writeFile(join(root, 'file'), 'protected');
    await locks.setExplicit(root, 'file', true, 0);
    await rename(root, `${root}-old`);
    await mkdir(root);
    await writeFile(join(root, 'file'), 'replacement');
    await assert.rejects(new ChangeLockAuthority(config).withMutation(root, ['file'], async () => {}), /Corrupt/);
}));

test('missing or corrupt established state fails closed', async () => fixture(async (root, _other, locks, config) => {
    await writeFile(join(root, 'file'), 'original');
    await locks.setExplicit(root, 'file', true, 0);
    const names = await readdir(config);
    const state = join(config, names.find(name => name.endsWith('.json'))!);
    await writeFile(state, '{bad json');
    await assert.rejects(new ChangeLockAuthority(config).withMutation(root, ['file'], async () => {}), /Corrupt/);
    await unlink(state);
    await assert.rejects(new ChangeLockAuthority(config).read(root, 'file'), /Missing established/);
    assert.equal(await readFile(join(root, 'file'), 'utf8'), 'original');
}));
