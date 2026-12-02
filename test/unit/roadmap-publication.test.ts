import assert from 'node:assert/strict';
import { chmod, link, mkdir, mkdtemp, open, readFile, rename, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { RoadmapStore } from '../../packages/project-intelligence/lib/node/roadmap-store.js';
import { ChangeLockAuthority } from '../../packages/agent-core/lib/node/change-lock-authority.js';
import { readGateMappedDocument } from '../../packages/project-intelligence/lib/node/roadmap-gate-document.js';
import { prepareAutoSync, publishAutoSync, writeAutoSyncJournal } from
    '../../packages/project-intelligence/lib/node/roadmap-auto-sync.js';

const fixture = async (run: (root: string, store: RoadmapStore) => Promise<void>) => {
    const root = await mkdtemp(join(tmpdir(), 'dope-publish-'));
    try {
        const store = new RoadmapStore();
        await store.saveGateIndex(root, 0, 'uninitialized', {
            schemaVersion: 2, projectId: 'publish-owner', projectRoot: root, revision: 1,
            phases: [{ id: 'phase-one', projectId: 'publish-owner', title: 'First Phase',
                objective: 'Deliver the result', order: 0, dependencies: [], implementationStatus: 'unknown',
                qualificationStatus: 'unknown', draftAcceptance: 'accepted', gateSetCoverage: { status: 'unreviewed' } }],
            gates: [1, 2].map((number, order) => ({ id: `gate-${number}`, projectId: 'publish-owner',
                parentPhaseId: 'phase-one', designation: `G${number}`, title: `Gate ${number}`,
                purpose: `Verify result ${number}`, order, dependencies: number === 2 ? ['gate-1'] : [],
                criteria: [{ id: `criterion-${number}`, projectId: 'publish-owner', title: `Check ${number}`,
                    expectedResult: `Result ${number} is visible`, order: 0, evidence: [] }],
                implementationStatus: 'unknown' as const, qualificationStatus: 'unknown' as const,
                draftAcceptance: 'accepted' as const })), corrections: [],
        });
        await run(root, store);
    } finally { await rm(root, { recursive: true, force: true }); }
};

const lockedStore = async (root: string, run: (store: RoadmapStore, locks: ChangeLockAuthority) => Promise<void>) => {
    const registry = await mkdtemp(join(tmpdir(), 'dope-roadmap-locks-'));
    const locks = new ChangeLockAuthority(registry);
    try { await run(new RoadmapStore((project, paths, effect) => locks.withMutation(project, paths, effect)), locks); }
    finally { await rm(registry, { recursive: true, force: true }); }
};

test('change locks deny Roadmap publication before index or destination changes', async () => fixture(async root => {
    const locks = new ChangeLockAuthority(join(root, '..', 'lock-state'));
    const store = new RoadmapStore((project, paths, effect) => locks.withMutation(project, paths, effect));
    const preview = await store.previewRoadmapPublication(root, 'ROADMAP.md');
    const before = await readFile(join(root, '.dope', 'roadmap.json'));
    await writeFile(join(root, 'ROADMAP.md'), 'original');
    await locks.setExplicit(root, 'ROADMAP.md', true, 0);
    await assert.rejects(store.applyRoadmapPublication(root, preview, true), /CHANGE_LOCKED/);
    assert.deepEqual(await readFile(join(root, '.dope', 'roadmap.json')), before);
    assert.equal(await readFile(join(root, 'ROADMAP.md'), 'utf8'), 'original');
    await locks.setExplicit(root, 'ROADMAP.md', false, 1);
    await rm(join(root, 'ROADMAP.md'));
    const fresh = await store.previewRoadmapPublication(root, 'ROADMAP.md');
    assert.equal((await store.applyRoadmapPublication(root, fresh, true)).linkedDocument?.path, 'ROADMAP.md');
    await rm(join(root, '..', 'lock-state'), { recursive: true, force: true });
}));

test('developer publication on a locked target retains the checked publisher', async () => fixture(async root =>
    lockedStore(root, async (store, locks) => {
        await mkdir(join(root, 'docs'));
        await locks.setExplicit(root, 'docs', true, 0);
        const preview = await store.previewRoadmapPublication(root, 'docs/ROADMAP.md');
        const result = await store.applyRoadmapPublication(root, preview, true, 'developer');
        assert.equal(result.linkedDocument?.path, 'docs/ROADMAP.md');
        assert.equal(await readFile(join(root, preview.path), 'utf8'), preview.content);
        assert.equal((await readGateMappedDocument(root, result.linkedDocument!)).diagnostics.length, 0);
    })));

test('routine Roadmap index persistence proceeds while its internal folder is locked', async () => fixture(async root =>
    lockedStore(root, async (store, locks) => {
        await locks.setExplicit(root, '.dope', true, 0);
        const current = await store.read<import('../../packages/project-intelligence/lib/node/roadmap-gate-domain.js').RoadmapGateIndex>(root);
        const next = await store.mutateGateIndex(root, current.revision, current.projectId,
            { type: 'gate.edit', id: 'gate-1', title: 'Internal persistence', purpose: 'Verify result 1' });
        assert.equal(next.revision, current.revision + 1);
        assert.equal((await store.read<import('../../packages/project-intelligence/lib/node/roadmap-gate-domain.js').RoadmapGateIndex>(root))
            .gates[0].title, 'Internal persistence');
    })));

for (const origin of ['agent', 'developer'] as const) {
    test(`${origin} publication recovery checks durable origin after restart`, async () => fixture(async root =>
        lockedStore(root, async (store, locks) => {
            await mkdir(join(root, 'docs'));
            const preview = await store.previewRoadmapPublication(root, 'docs/ROADMAP.md');
            const owner = store as unknown as { settleRoadmapPublication: (...args: unknown[]) => Promise<unknown> };
            const settle = owner.settleRoadmapPublication;
            owner.settleRoadmapPublication = async () => { throw new Error('pause before external effect'); };
            await assert.rejects(store.applyRoadmapPublication(root, preview, true, origin), /pause before external effect/);
            owner.settleRoadmapPublication = settle;
            const pending = await store.read<import('../../packages/project-intelligence/lib/node/roadmap-gate-domain.js').RoadmapGateIndex>(root);
            assert.equal(pending.pendingPublication?.origin, origin);
            await locks.setExplicit(root, 'docs', true, 0);
            const restarted = new RoadmapStore((project, paths, effect) => locks.withMutation(project, paths, effect));
            if (origin === 'agent') {
                await assert.rejects(restarted.recoverRoadmapPublication(root), /CHANGE_LOCKED/);
                await assert.rejects(readFile(join(root, preview.path)), { code: 'ENOENT' });
                assert.equal((await restarted.read<import('../../packages/project-intelligence/lib/node/roadmap-gate-domain.js').RoadmapGateIndex>(root))
                    .pendingPublication?.origin, 'agent');
            } else {
                const recovered = await restarted.recoverRoadmapPublication(root);
                assert.equal(recovered.linkedDocument?.syncState, 'synced');
                assert.equal(await readFile(join(root, preview.path), 'utf8'), preview.content);
            }
        })));
}

test('missing or malformed durable auto-sync origin stops before external effects', async () => fixture(async root =>
    lockedStore(root, async (store, locks) => {
        const preview = await store.previewRoadmapPublication(root, 'PLAN.md');
        await store.applyRoadmapPublication(root, preview, true, 'developer');
        (store as unknown as { scheduleAutoSync: () => void }).scheduleAutoSync = () => {};
        const current = await store.read<import('../../packages/project-intelligence/lib/node/roadmap-gate-domain.js').RoadmapGateIndex>(root);
        await store.mutateGateIndex(root, current.revision, current.projectId,
            { type: 'gate.edit', id: 'gate-1', title: 'Pending title', purpose: 'Verify result 1' });
        await locks.setExplicit(root, 'PLAN.md', true, 0);
        const indexFile = join(root, '.dope', 'roadmap.json');
        const saved = JSON.parse(await readFile(indexFile, 'utf8'));
        delete saved.linkedDocument.syncIntent.origin;
        await writeFile(indexFile, JSON.stringify(saved));
        const restarted = new RoadmapStore((project, paths, effect) => locks.withMutation(project, paths, effect));
        await assert.rejects(restarted.recoverAutoSync(root), /no trusted origin/);
        assert.equal(await readFile(join(root, 'PLAN.md'), 'utf8'), preview.content);
        saved.linkedDocument.syncIntent.origin = 'model';
        await writeFile(indexFile, JSON.stringify(saved));
        await assert.rejects(restarted.recoverAutoSync(root), /linked automatic sync intent|Corrupt/);
        assert.equal(await readFile(join(root, 'PLAN.md'), 'utf8'), preview.content);
        saved.linkedDocument.syncIntent.origin = 'agent';
        await writeFile(indexFile, JSON.stringify(saved));
        const prepared = await prepareAutoSync(root, saved);
        await writeAutoSyncJournal(root, { version: 1, projectId: saved.projectId,
            intent: { ...saved.linkedDocument.syncIntent, origin: undefined }, status: 'pending',
            content: prepared.content, targetHash: prepared.targetHash,
            sections: prepared.sections, fields: prepared.fields });
        await assert.rejects(restarted.recoverAutoSync(root), /journal has no trusted origin/);
        assert.equal(await readFile(join(root, 'PLAN.md'), 'utf8'), preview.content);
    })));

test('accepted reconciliation preserves agent origin and cannot write a locked source', async () => fixture(async root =>
    lockedStore(root, async (store, locks) => {
        const preview = await store.previewRoadmapPublication(root, 'PLAN.md');
        await store.applyRoadmapPublication(root, preview, true, 'developer');
        (store as unknown as { scheduleAutoSync: () => void }).scheduleAutoSync = () => {};
        const current = await store.read<import('../../packages/project-intelligence/lib/node/roadmap-gate-domain.js').RoadmapGateIndex>(root);
        await store.mutateGateIndex(root, current.revision, current.projectId,
            { type: 'gate.edit', id: 'gate-1', title: 'Reconciled title', purpose: 'Verify result 1' });
        const file = join(root, 'PLAN.md');
        const authored = `${preview.content}\nIndependent author note.\n`;
        await writeFile(file, authored);
        const review = await store.previewAutoSyncReconciliation(root);
        assert.equal(review.compatible, true);
        await locks.setExplicit(root, 'PLAN.md', true, 0);
        const result = await store.applyAutoSyncReconciliation(root, review, true);
        assert.equal(result.linkedDocument?.syncState, 'failed');
        assert.equal(await readFile(file, 'utf8'), authored);
        assert.equal(JSON.parse(await readFile(join(root, '.dope', 'roadmap-auto-sync.json'), 'utf8')).intent.origin, 'agent');
    })));

test('developer revision cannot upgrade an unresolved agent sync intent', async () => fixture(async root =>
    lockedStore(root, async (store, locks) => {
        const preview = await store.previewRoadmapPublication(root, 'PLAN.md');
        await store.applyRoadmapPublication(root, preview, true, 'developer');
        (store as unknown as { scheduleAutoSync: () => void }).scheduleAutoSync = () => {};
        await locks.setExplicit(root, 'PLAN.md', true, 0);
        let current = await store.read<import('../../packages/project-intelligence/lib/node/roadmap-gate-domain.js').RoadmapGateIndex>(root);
        current = await store.mutateGateIndex(root, current.revision, current.projectId,
            { type: 'gate.edit', id: 'gate-1', title: 'Agent title', purpose: 'Verify result 1' });
        current = await store.mutateGateIndex(root, current.revision, current.projectId,
            { type: 'gate.edit', id: 'gate-2', title: 'Developer title', purpose: 'Verify result 2' },
            false, undefined, 'developer');
        assert.equal(current.linkedDocument?.syncIntent?.origin, 'agent');
        const recovered = await new RoadmapStore((project, paths, effect) =>
            locks.withMutation(project, paths, effect)).recoverAutoSync(root);
        assert.equal(recovered.linkedDocument?.syncState, 'failed');
        assert.equal(await readFile(join(root, 'PLAN.md'), 'utf8'), preview.content);
    })));

test('locked hard-link alias denies an agent automatic sync at its effect', async () => fixture(async root =>
    lockedStore(root, async (store, locks) => {
        const preview = await store.previewRoadmapPublication(root, 'PLAN.md');
        await store.applyRoadmapPublication(root, preview, true, 'developer');
        (store as unknown as { scheduleAutoSync: () => void }).scheduleAutoSync = () => {};
        await link(join(root, 'PLAN.md'), join(root, 'locked-alias.md'));
        await locks.setExplicit(root, 'locked-alias.md', true, 0);
        const before = await stat(join(root, 'PLAN.md'));
        const current = await store.read<import('../../packages/project-intelligence/lib/node/roadmap-gate-domain.js').RoadmapGateIndex>(root);
        await store.mutateGateIndex(root, current.revision, current.projectId,
            { type: 'gate.edit', id: 'gate-1', title: 'Alias attempted', purpose: 'Verify result 1' });
        const recovered = await new RoadmapStore((project, paths, effect) =>
            locks.withMutation(project, paths, effect)).recoverAutoSync(root);
        assert.equal(recovered.linkedDocument?.syncState, 'failed');
        assert.equal(await readFile(join(root, 'PLAN.md'), 'utf8'), preview.content);
        assert.equal((await stat(join(root, 'PLAN.md'))).mtimeMs, before.mtimeMs);
    })));

for (const origin of ['agent', 'developer'] as const) {
    test(`${origin} automatic sync checks locked file and backup after restart`, async () => fixture(async root =>
        lockedStore(root, async (store, locks) => {
            const preview = await store.previewRoadmapPublication(root, 'PLAN.md');
            await store.applyRoadmapPublication(root, preview, true, 'developer');
            (store as unknown as { scheduleAutoSync: () => void }).scheduleAutoSync = () => {};
            await locks.setExplicit(root, 'PLAN.md', true, 0);
            const file = join(root, 'PLAN.md');
            const before = await stat(file);
            const current = await store.read<import('../../packages/project-intelligence/lib/node/roadmap-gate-domain.js').RoadmapGateIndex>(root);
            const applied = await store.mutateGateIndex(root, current.revision, current.projectId,
                { type: 'gate.edit', id: 'gate-1', title: 'New checked title', purpose: 'Verify result 1' },
                false, undefined, origin);
            assert.equal(applied.linkedDocument?.syncIntent?.origin, origin);
            const prepared = await prepareAutoSync(root, applied);
            await writeAutoSyncJournal(root, { version: 1, projectId: applied.projectId,
                intent: applied.linkedDocument!.syncIntent!, status: 'pending',
                content: prepared.content, targetHash: prepared.targetHash,
                sections: prepared.sections, fields: prepared.fields });
            const restarted = new RoadmapStore((project, paths, effect) => locks.withMutation(project, paths, effect));
            (restarted as unknown as { scheduleAutoSync: () => void }).scheduleAutoSync = () => {};
            const result = await restarted.recoverAutoSync(root);
            if (origin === 'agent') {
                assert.equal(result.linkedDocument?.syncState, 'failed');
                assert.match(JSON.parse(await readFile(join(root, '.dope', 'roadmap-auto-sync.json'), 'utf8')).reason, /CHANGE_LOCKED/);
                assert.equal(await readFile(file, 'utf8'), preview.content);
                assert.equal((await stat(file)).mtimeMs, before.mtimeMs);
                assert.equal((await stat(file)).ino, before.ino);
                await assert.rejects(readFile(`${file}.dope-pending-backup`), { code: 'ENOENT' });
            } else {
                assert.equal(result.linkedDocument?.syncState, 'synced');
                assert.match(await readFile(file, 'utf8'), /New checked title/);
            }
        })));
}

test('approved schema-2 publication round-trips and remains qualification-neutral', async () => fixture(async (root, store) => {
    const preview = await store.previewRoadmapPublication(root, 'ROADMAP.md');
    assert.equal(preview.gateCount, 2);
    assert.match(preview.content, /Criterion 1 \[id: criterion-2\]/);
    assert.match(preview.content, /Dependencies: gate-1/);
    assert.match(preview.warnings.join(' '), /unreviewed/);
    await store.applyRoadmapPublication(root, preview, false);
    await assert.rejects(readFile(join(root, 'ROADMAP.md')), /ENOENT/);
    const approved = await store.previewRoadmapPublication(root, 'ROADMAP.md');
    let changes = 0;
    store.onChange(() => { changes++; });
    const result = await store.applyRoadmapPublication(root, approved, true);
    assert.equal(changes, 1);
    assert.equal(await readFile(join(root, 'ROADMAP.md'), 'utf8'), approved.content);
    assert.equal(result.linkedDocument?.sourceHash, approved.sourceHash);
    assert.equal(result.linkedDocument?.syncState, 'synced');
    assert.equal(result.phases[0].draftAcceptance, 'published');
    assert.equal(result.phases[0].gateSetCoverage.status, 'unreviewed');
    assert.equal(result.phases[0].qualificationStatus, 'unknown');
    assert.deepEqual(result.gates.map(g => g.qualificationStatus), ['unknown', 'unknown']);
    const mapped = await readGateMappedDocument(root, result.linkedDocument!);
    assert.deepEqual(mapped.fields, approved.fields);
    assert.deepEqual(mapped.diagnostics, []);
    assert.deepEqual(await new RoadmapStore().read(root), result);
    assert.equal((await store.applyRoadmapPublication(root, approved, true)).revision, result.revision);
    assert.equal((await new RoadmapStore().applyRoadmapPublication(root, approved, true)).revision, result.revision);
    await assert.rejects(store.applyRoadmapPublication(root,
        { ...approved, approvalId: 'different-intent' }, true), /Stale/);
    await assert.rejects(store.applyRoadmapPublication(root,
        { ...approved, content: 'changed preview' }, true), /Stale/);
    assert.equal(changes, 1);
}));

test('edited dependency metadata is a source conflict, never silently synchronized', async () => fixture(async (root, store) => {
    const preview = await store.previewRoadmapPublication(root, 'ROADMAP.md');
    await store.applyRoadmapPublication(root, preview, true);
    const source = join(root, 'ROADMAP.md');
    const before = await readFile(source, 'utf8');
    await writeFile(source, before.replace('Dependencies: gate-1', 'Dependencies: none'));
    const sync = await store.previewGateDocumentSync(root);
    assert.equal(sync.state, 'conflict');
    assert.match(sync.diagnostics.join(' '), /topology differs/);
    assert.deepEqual((await store.read<import('../../packages/project-intelligence/lib/node/roadmap-gate-domain.js').RoadmapGateIndex>(root))
        .gates[1].dependencies, ['gate-1']);
}));

test('published mapped text follows the existing reviewed source synchronization', async () => fixture(async (root, store) => {
    const preview = await store.previewRoadmapPublication(root, 'ROADMAP.md');
    const published = await store.applyRoadmapPublication(root, preview, true);
    const source = join(root, 'ROADMAP.md');
    await writeFile(source, (await readFile(source, 'utf8')).replace('Objective: Deliver the result',
        'Objective: Deliver the revised result'));
    const sync = await store.previewGateDocumentSync(root);
    assert.equal(sync.state, 'source-changed');
    assert.deepEqual(sync.changes.map(change => [change.kind, change.id, change.field]),
        [['phase', 'phase-one', 'detail']]);
    const accepted = await store.applyGateDocumentSync(root, sync, true);
    assert.equal(accepted.phases[0].objective, 'Deliver the revised result');
    assert.equal(accepted.linkedDocument?.syncState, 'synced');
    assert.notEqual(accepted.linkedDocument?.sourceHash, published.linkedDocument?.sourceHash);
    assert.equal((await store.previewGateDocumentSync(root)).state, 'unchanged');
}));

test('collision, unsafe path, symlink, stale approval and conflicting review do not publish', async () => fixture(async (root, store) => {
    await writeFile(join(root, 'ROADMAP.md'), 'owner document\n');
    await assert.rejects(store.previewRoadmapPublication(root, 'ROADMAP.md'), /already exists/);
    assert.equal(await readFile(join(root, 'ROADMAP.md'), 'utf8'), 'owner document\n');
    for (const path of ['../escape.md', '/tmp/escape.md', '.dope/roadmap.md'])
        await assert.rejects(store.previewRoadmapPublication(root, path), /Unsafe/);
    await assert.rejects(store.previewRoadmapPublication(root, 'docs/roadmap.md'), /Publication parent does not exist/);
    await symlink(root, join(root, 'alias'));
    await assert.rejects(store.previewRoadmapPublication(root, 'alias/alternate.md'), /Unsafe/);
    const preview = await store.previewRoadmapPublication(root, 'alternate.md');
    await assert.rejects(store.applyRoadmapPublication(root, { ...preview, path: 'tampered.md' }, true), /Stale/);
    await assert.rejects(store.applyRoadmapPublication(root, { ...preview, content: 'tampered' }, true), /Stale/);
    const revision = (await store.read(root)).revision;
    await store.mutateGateIndex(root, revision, 'publish-owner', {
        type: 'gate.edit', id: 'gate-1', title: 'New title', purpose: 'Verify result 1',
    });
    await assert.rejects(store.applyRoadmapPublication(root, preview, true), /Stale/);
    await assert.rejects(readFile(join(root, 'alternate.md')), /ENOENT/);
}));

test('nested publication persists exact bytes and mapping without qualification', async () => fixture(async (root, store) => {
    await mkdir(join(root, 'docs', 'roadmap'), { recursive: true });
    const preview = await store.previewRoadmapPublication(root, 'docs/roadmap/ROADMAP.md');
    const result = await store.applyRoadmapPublication(root, preview, true);
    assert.equal(await readFile(join(root, preview.path), 'utf8'), preview.content);
    assert.equal(result.linkedDocument?.path, preview.path);
    assert.deepEqual((await readGateMappedDocument(root, result.linkedDocument!)).fields, preview.fields);
    assert.equal(result.phases[0].qualificationStatus, 'unknown');
    assert.equal((await new RoadmapStore().recoverRoadmapPublication(root)).revision, result.revision);
}));

test('compatible existing Markdown links without a byte write and supports source sync', async () => fixture(async (root, store) => {
    await mkdir(join(root, 'planning'));
    const generated = await store.previewRoadmapPublication(root, 'planning/plan.md');
    const source = join(root, 'planning/plan.md');
    const original = `${generated.content}\nUnrelated author prose.\n`;
    await writeFile(source, original);
    const cancelled = await store.previewExistingRoadmapLink(root, 'planning/plan.md');
    assert.equal(cancelled.compatible, true, cancelled.diagnostics.join('; '));
    await store.applyExistingRoadmapLink(root, cancelled, false);
    assert.equal((await store.read<import('../../packages/project-intelligence/lib/node/roadmap-gate-domain.js').RoadmapGateIndex>(root)).linkedDocument, undefined);
    const preview = await store.previewExistingRoadmapLink(root, 'planning/plan.md');
    const result = await store.applyExistingRoadmapLink(root, preview, true);
    assert.equal(await readFile(source, 'utf8'), original);
    assert.equal(result.linkedDocument?.sourceHash, preview.sourceHash);
    assert.equal(result.linkedDocument?.sections.length, preview.sections.length);
    assert.equal(result.phases[0].qualificationStatus, 'unknown');
    assert.equal((await new RoadmapStore().applyExistingRoadmapLink(root, preview, true)).revision, result.revision);
    await writeFile(source, original.replace('Objective: Deliver the result', 'Objective: Updated result'));
    assert.equal((await store.previewGateDocumentSync(root)).state, 'source-changed');
}));

test('existing Markdown mismatch, changed bytes and symlink parents cannot link', async () => fixture(async (root, store) => {
    const generated = await store.previewRoadmapPublication(root, 'PLAN.md');
    const source = join(root, 'PLAN.md');
    await writeFile(source, generated.content.replace('[id: gate-1]', '[id: other-gate]'));
    const mismatch = await store.previewExistingRoadmapLink(root, 'PLAN.md');
    assert.equal(mismatch.compatible, false);
    assert.match(mismatch.diagnostics.join(' '), /topology|Missing|section/i);
    await assert.rejects(store.applyExistingRoadmapLink(root, mismatch, true), /Stale|incompatible/);
    await writeFile(source, generated.content);
    const preview = await store.previewExistingRoadmapLink(root, 'PLAN.md');
    await writeFile(source, `${generated.content}\nChanged after review\n`);
    await assert.rejects(store.applyExistingRoadmapLink(root, preview, true), /Stale/);
    await mkdir(join(root, 'real'));
    await symlink(join(root, 'real'), join(root, 'alias'));
    await assert.rejects(store.previewExistingRoadmapLink(root, 'alias/PLAN.md'), /Unsafe/);
    assert.equal((await store.read<import('../../packages/project-intelligence/lib/node/roadmap-gate-domain.js').RoadmapGateIndex>(root)).linkedDocument, undefined);
}));

test('existing Markdown must state mapped order and dependencies before direct linking', async () => fixture(async (root, store) => {
    const generated = await store.previewRoadmapPublication(root, 'PLAN.md');
    await writeFile(join(root, 'PLAN.md'), generated.content.replace('Order: 0\nDependencies: none\n', ''));
    const review = await store.previewExistingRoadmapLink(root, 'PLAN.md');
    assert.equal(review.compatible, false);
    assert.match(review.diagnostics.join(' '), /Missing explicit Order or Dependencies/);
    await assert.rejects(store.applyExistingRoadmapLink(root, review, true), /incompatible/);
    assert.equal((await store.read<import('../../packages/project-intelligence/lib/node/roadmap-gate-domain.js').RoadmapGateIndex>(root)).linkedDocument, undefined);
}));

test('existing-link interruption before persistence leaves no link; lost response replays once', async () => fixture(async (root, store) => {
    const generated = await store.previewRoadmapPublication(root, 'PLAN.md');
    await writeFile(join(root, 'PLAN.md'), generated.content);
    const review = await store.previewExistingRoadmapLink(root, 'PLAN.md');
    const owner = store as unknown as { replace: (...args: unknown[]) => Promise<void>; publish: (...args: unknown[]) => void };
    const replace = owner.replace;
    owner.replace = async () => { throw new Error('injected before link persistence'); };
    await assert.rejects(store.applyExistingRoadmapLink(root, review, true), /injected before link/);
    owner.replace = replace;
    assert.equal((await new RoadmapStore().read<import('../../packages/project-intelligence/lib/node/roadmap-gate-domain.js').RoadmapGateIndex>(root)).linkedDocument, undefined);
    const publish = owner.publish;
    owner.publish = () => { throw new Error('injected response loss'); };
    await assert.rejects(store.applyExistingRoadmapLink(root, review, true), /injected response loss/);
    owner.publish = publish;
    const persisted = await new RoadmapStore().read<import('../../packages/project-intelligence/lib/node/roadmap-gate-domain.js').RoadmapGateIndex>(root);
    assert.equal(persisted.linkedDocument?.sourceHash, review.sourceHash);
    assert.equal((await new RoadmapStore().applyExistingRoadmapLink(root, review, true)).revision, persisted.revision);
    assert.equal(await readFile(join(root, 'PLAN.md'), 'utf8'), generated.content);
}));

test('a parent swapped to a symlink after review blocks both link and publication', async () => fixture(async (root, store) => {
    await mkdir(join(root, 'planning'));
    const generated = await store.previewRoadmapPublication(root, 'planning/PLAN.md');
    await writeFile(join(root, 'planning', 'PLAN.md'), generated.content);
    const link = await store.previewExistingRoadmapLink(root, 'planning/PLAN.md');
    const publish = await store.previewRoadmapPublication(root, 'planning/OTHER.md');
    await rename(join(root, 'planning'), join(root, 'original-planning'));
    await symlink(join(root, 'original-planning'), join(root, 'planning'));
    await assert.rejects(store.applyExistingRoadmapLink(root, link, true), /Unsafe/);
    await assert.rejects(store.applyRoadmapPublication(root, publish, true), /Unsafe/);
    await assert.rejects(readFile(join(root, 'original-planning', 'OTHER.md')), /ENOENT/);
}));

test('accepted Corrections retain objective, owner and criterion in published Markdown', async () => fixture(async (root, store) => {
    const current = await store.read<import('../../packages/project-intelligence/lib/node/roadmap-gate-domain.js').RoadmapGateIndex>(root);
    await store.mutateGateIndex(root, current.revision, current.projectId, {
        type: 'correction.attach', id: 'correction-one', parent: { kind: 'gate', id: 'gate-1' }, criterionId: 'criterion-1',
        title: 'Repair finding', objective: 'Verify repaired result',
    });
    const preview = await store.previewRoadmapPublication(root, 'PLAN.md');
    assert.match(preview.content, /\[criterion: criterion-1\]: Repair finding\nObjective: Verify repaired result/);
    const result = await store.applyRoadmapPublication(root, preview, true);
    assert.equal(await readFile(join(root, 'PLAN.md'), 'utf8'), preview.content);
    assert.deepEqual(result.corrections.map(c => [c.id, c.parent, c.criterionId, c.title, c.objective]),
        [['correction-one', { kind: 'gate', id: 'gate-1' }, 'criterion-1', 'Repair finding', 'Verify repaired result']]);
    assert.equal(result.corrections[0].draftAcceptance, 'published');
    const mapped = await readGateMappedDocument(root, result.linkedDocument!);
    assert.deepEqual(mapped.diagnostics, []);
    assert.deepEqual(mapped.fields, preview.fields);
}));

test('compatible Correction Markdown links without replacing unrelated prose', async () => fixture(async (root, store) => {
    const current = await store.read<import('../../packages/project-intelligence/lib/node/roadmap-gate-domain.js').RoadmapGateIndex>(root);
    await store.mutateGateIndex(root, current.revision, current.projectId, {
        type: 'correction.attach', id: 'correction-one', parent: { kind: 'phase', id: 'phase-one' },
        title: 'Repair finding', objective: 'Check the fix',
    });
    const generated = await store.previewRoadmapPublication(root, 'PLAN.md');
    const original = `${generated.content}\nUnrelated author prose.\n`;
    await writeFile(join(root, 'PLAN.md'), original);
    await writeFile(join(root, 'PLAN.md'), original.replace('[phase: phase-one]', '[gate: gate-1]'));
    const wrongOwner = await store.previewExistingRoadmapLink(root, 'PLAN.md');
    assert.equal(wrongOwner.compatible, false);
    assert.match(wrongOwner.diagnostics.join(' '), /topology differs/);
    await writeFile(join(root, 'PLAN.md'), original);
    const review = await store.previewExistingRoadmapLink(root, 'PLAN.md');
    assert.equal(review.compatible, true, review.diagnostics.join('; '));
    const linked = await store.applyExistingRoadmapLink(root, review, true);
    assert.equal(await readFile(join(root, 'PLAN.md'), 'utf8'), original);
    assert.equal(linked.corrections[0].draftAcceptance, 'published');
    assert.deepEqual((await readGateMappedDocument(root, linked.linkedDocument!)).fields, review.fields);
}));

test('existing-link review rejects a changed Roadmap revision without touching the file', async () => fixture(async (root, store) => {
    const generated = await store.previewRoadmapPublication(root, 'PLAN.md');
    await writeFile(join(root, 'PLAN.md'), generated.content);
    const review = await store.previewExistingRoadmapLink(root, 'PLAN.md');
    await store.mutateGateIndex(root, review.revision, review.projectId, {
        type: 'gate.edit', id: 'gate-1', title: 'Updated Gate', purpose: 'Verify result 1',
    });
    await assert.rejects(store.applyExistingRoadmapLink(root, review, true), /Stale/);
    const current = await store.read<import('../../packages/project-intelligence/lib/node/roadmap-gate-domain.js').RoadmapGateIndex>(root);
    assert.equal(current.linkedDocument, undefined);
    assert.equal(await readFile(join(root, 'PLAN.md'), 'utf8'), generated.content);
}));

test('a published nested document relinks to another safe nested path', async () => fixture(async (root, store) => {
    await mkdir(join(root, 'docs', 'roadmap'), { recursive: true });
    await mkdir(join(root, 'planning'));
    const generated = await store.previewRoadmapPublication(root, 'docs/roadmap/ROADMAP.md');
    await store.applyRoadmapPublication(root, generated, true);
    await rename(join(root, 'docs', 'roadmap', 'ROADMAP.md'), join(root, 'planning', 'ROADMAP.md'));
    assert.equal((await store.previewGateDocumentSync(root)).state, 'relink-needed');
    const review = await store.previewGateRelink(root, 'planning/ROADMAP.md');
    assert.equal(review.state, 'ready', review.diagnostics.join('; '));
    const linked = await store.applyGateRelink(root, review, true);
    assert.equal(linked.linkedDocument?.path, 'planning/ROADMAP.md');
    assert.equal(linked.linkedDocument?.sourceHash, generated.sourceHash);
    assert.equal((await new RoadmapStore().previewGateDocumentSync(root)).state, 'unchanged');
}));

test('competing destinations cannot publish twice', async () => fixture(async (root, store) => {
    const first = await store.previewRoadmapPublication(root, 'ROADMAP.md');
    const competing = await store.previewRoadmapPublication(root, 'OTHER.md');
    await store.applyRoadmapPublication(root, first, true);
    await assert.rejects(store.applyRoadmapPublication(root, competing, true), /Stale/);
    await assert.rejects(readFile(join(root, 'OTHER.md')), /ENOENT/);
}));

test('approved intent recovers before file creation', async () => fixture(async (root, store) => {
    const preview = await store.previewRoadmapPublication(root, 'ROADMAP.md');
    const owner = store as unknown as { settleRoadmapPublication: (...args: unknown[]) => Promise<unknown> };
    const settle = owner.settleRoadmapPublication;
    owner.settleRoadmapPublication = async () => { throw new Error('injected before file'); };
    await assert.rejects(store.applyRoadmapPublication(root, preview, true), /injected/);
    owner.settleRoadmapPublication = settle;
    assert.equal((await store.read<{ pendingPublication?: unknown } & import('../../packages/project-intelligence/lib/node/roadmap-gate-domain.js').RoadmapGateIndex>(root)).pendingPublication !== undefined, true);
    await assert.rejects(readFile(join(root, 'ROADMAP.md')), /ENOENT/);
    const recovered = await new RoadmapStore().recoverRoadmapPublication(root);
    assert.equal(recovered.linkedDocument?.sourceHash, preview.sourceHash);
    assert.equal(await readFile(join(root, 'ROADMAP.md'), 'utf8'), preview.content);
}));

test('approved intent recovers after file creation before linked persistence', async () => fixture(async (root, store) => {
    const preview = await store.previewRoadmapPublication(root, 'ROADMAP.md');
    const owner = store as unknown as { replace: (...args: unknown[]) => Promise<void> };
    const replace = owner.replace;
    let writes = 0;
    owner.replace = async (...args) => { if (++writes === 2) throw new Error('injected after file');
        return replace.apply(store, args); };
    await assert.rejects(store.applyRoadmapPublication(root, preview, true), /injected/);
    owner.replace = replace;
    assert.equal(await readFile(join(root, 'ROADMAP.md'), 'utf8'), preview.content);
    const pending = await new RoadmapStore().read<import('../../packages/project-intelligence/lib/node/roadmap-gate-domain.js').RoadmapGateIndex>(root);
    assert.equal(pending.linkedDocument, undefined);
    assert.equal(pending.pendingPublication?.sourceHash, preview.sourceHash);
    const recovered = await new RoadmapStore().recoverRoadmapPublication(root);
    assert.equal(recovered.linkedDocument?.sourceHash, preview.sourceHash);
    assert.equal(recovered.revision, preview.revision + 2);
    assert.equal((await new RoadmapStore().recoverRoadmapPublication(root)).revision, recovered.revision);
}));

test('changed destination during publication recovery stays pending and never overwrites it', async () => fixture(async (root, store) => {
    await mkdir(join(root, 'docs'));
    const preview = await store.previewRoadmapPublication(root, 'docs/ROADMAP.md');
    const owner = store as unknown as { replace: (...args: unknown[]) => Promise<void> };
    const replace = owner.replace;
    let writes = 0;
    owner.replace = async (...args) => { if (++writes === 2) throw new Error('injected before linked persistence');
        return replace.apply(store, args); };
    await assert.rejects(store.applyRoadmapPublication(root, preview, true), /injected/);
    owner.replace = replace;
    const source = join(root, 'docs', 'ROADMAP.md');
    await writeFile(source, 'Competing owner bytes\n');
    await assert.rejects(new RoadmapStore().recoverRoadmapPublication(root), /differs from approved bytes/);
    assert.equal(await readFile(source, 'utf8'), 'Competing owner bytes\n');
    const current = await new RoadmapStore().read<import('../../packages/project-intelligence/lib/node/roadmap-gate-domain.js').RoadmapGateIndex>(root);
    assert.equal(current.linkedDocument, undefined);
    assert.equal(current.pendingPublication?.sourceHash, preview.sourceHash);
}));

test('damaged interrupted staging bytes keep publication noncanonical', async () => fixture(async (root, store) => {
    const preview = await store.previewRoadmapPublication(root, 'ROADMAP.md');
    const owner = store as unknown as { settleRoadmapPublication: (...args: unknown[]) => Promise<unknown> };
    const settle = owner.settleRoadmapPublication;
    owner.settleRoadmapPublication = async () => { throw new Error('injected before stage'); };
    await assert.rejects(store.applyRoadmapPublication(root, preview, true), /injected/);
    owner.settleRoadmapPublication = settle;
    await writeFile(join(root, `.${preview.approvalId}.dope-roadmap-publish.tmp`), 'partial');
    await assert.rejects(new RoadmapStore().recoverRoadmapPublication(root), /differs from approved bytes/);
    const current = await new RoadmapStore().read<import('../../packages/project-intelligence/lib/node/roadmap-gate-domain.js').RoadmapGateIndex>(root);
    assert.equal(current.linkedDocument, undefined);
    assert.equal(current.pendingPublication?.approvalId, preview.approvalId);
    await assert.rejects(readFile(join(root, 'ROADMAP.md')), /ENOENT/);
}));

test('response loss after linked persistence is an idempotent confirmed result', async () => fixture(async (root, store) => {
    const preview = await store.previewRoadmapPublication(root, 'ROADMAP.md');
    const owner = store as unknown as { publish: (...args: unknown[]) => void };
    const publish = owner.publish;
    owner.publish = () => { throw new Error('injected lost response'); };
    await assert.rejects(store.applyRoadmapPublication(root, preview, true), /lost response/);
    owner.publish = publish;
    const persisted = await new RoadmapStore().read<import('../../packages/project-intelligence/lib/node/roadmap-gate-domain.js').RoadmapGateIndex>(root);
    assert.equal(persisted.linkedDocument?.sourceHash, preview.sourceHash);
    assert.equal((await store.applyRoadmapPublication(root, preview, true)).revision, persisted.revision);
}));

test('linked structural edits synchronize through a durable revision intent and preserve author prose', async () => fixture(async (root, store) => {
    const first = await store.previewRoadmapPublication(root, 'ROADMAP.md');
    await store.applyRoadmapPublication(root, first, true);
    const file = join(root, 'ROADMAP.md');
    await writeFile(file, `${first.content}\nAuthor note outside the Roadmap grammar.\n`);
    // The edited source must first be deliberately linked as a basis; ordinary external edits conflict.
    const changed = await store.read<import('../../packages/project-intelligence/lib/node/roadmap-gate-domain.js').RoadmapGateIndex>(root);
    await store.mutateGateIndex(root, changed.revision, changed.projectId, [
        { type: 'gate.edit', id: 'gate-1', title: 'Revised Gate', purpose: 'Verify the new result' },
        { type: 'correction.attach', id: 'correction-new', parent: { kind: 'gate', id: 'gate-1' },
            criterionId: 'criterion-1', title: 'Repair result', objective: 'Confirm the repair' },
    ]);
    const blocked = await store.recoverAutoSync(root);
    assert.equal(blocked.linkedDocument?.syncState, 'conflict');
    assert.match(await readFile(file, 'utf8'), /Author note outside/);
    assert.equal(blocked.corrections[0].id, 'correction-new');
    const review = await store.previewAutoSyncReconciliation(root);
    assert.equal(review.compatible, true, review.diagnostics.join('; '));
    assert.match(review.after!, /Author note outside/);
    assert.match(review.after!, /Revised Gate/);
    const settled = await store.applyAutoSyncReconciliation(root, review, true);
    assert.equal(settled.linkedDocument?.syncState, 'synced');
    assert.match(await readFile(file, 'utf8'), /Author note outside/);
    assert.match(await readFile(file, 'utf8'), /Correction correction-new/);
    assert.equal((await new RoadmapStore().recoverAutoSync(root)).revision, settled.revision);
}));

test('reviewed external prose rejects stale approval and structural overlap', async () => fixture(async (root, store) => {
    const first = await store.previewRoadmapPublication(root, 'PLAN.md');
    await store.applyRoadmapPublication(root, first, true);
    (store as unknown as { scheduleAutoSync: () => void }).scheduleAutoSync = () => {};
    const saved = await store.read<import('../../packages/project-intelligence/lib/node/roadmap-gate-domain.js').RoadmapGateIndex>(root);
    await store.mutateGateIndex(root, saved.revision, saved.projectId,
        { type: 'gate.edit', id: 'gate-1', title: 'Canonical change', purpose: 'Check' });
    const file = join(root, 'PLAN.md');
    await writeFile(file, `${first.content}\nIndependent note.\n`);
    const review = await store.previewAutoSyncReconciliation(root);
    assert.equal(review.compatible, true, review.diagnostics.join('; '));
    await writeFile(file, `${first.content}\nAnother independent note.\n`);
    await assert.rejects(store.applyAutoSyncReconciliation(root, review, true), /changed externally/);
    const structural = first.content.replace('Dependencies: gate-1', 'Dependencies: none');
    await writeFile(file, structural);
    const overlap = await store.previewAutoSyncReconciliation(root);
    assert.equal(overlap.compatible, false);
    assert.match(overlap.diagnostics.join(' '), /structure differs/);
    assert.equal(await readFile(file, 'utf8'), structural);
    await assert.rejects(store.applyAutoSyncReconciliation(root, overlap, true), /unissued/);
}));

test('automatic linked sync writes manual and structural changes and survives restart', async () => fixture(async (root, store) => {
    const first = await store.previewRoadmapPublication(root, 'ROADMAP.md');
    await store.applyRoadmapPublication(root, first, true);
    const file = join(root, 'ROADMAP.md');
    const current = await store.read<import('../../packages/project-intelligence/lib/node/roadmap-gate-domain.js').RoadmapGateIndex>(root);
    const applied = await store.mutateGateIndex(root, current.revision, current.projectId, [
        { type: 'gate.edit', id: 'gate-1', title: 'Revised Gate', purpose: 'Verify the new result' },
        { type: 'correction.attach', id: 'correction-new', parent: { kind: 'gate', id: 'gate-1' },
            criterionId: 'criterion-1', title: 'Repair result', objective: 'Confirm the repair' },
    ]);
    assert.equal(applied.linkedDocument?.syncIntent?.revision, applied.revision);
    const recovered = await new RoadmapStore().recoverAutoSync(root);
    assert.equal(recovered.linkedDocument?.syncState, 'synced');
    assert.match(await readFile(file, 'utf8'), /Revised Gate/);
    assert.match(await readFile(file, 'utf8'), /Correction correction-new/);
    assert.equal((await new RoadmapStore().read<import('../../packages/project-intelligence/lib/node/roadmap-gate-domain.js').RoadmapGateIndex>(root))
        .linkedDocument?.syncState, 'synced');
    const next = await store.mutateGateIndex(root, recovered.revision, recovered.projectId,
        { type: 'criterion.edit', gateId: 'gate-1', id: 'criterion-1', title: 'Check revised',
            expectedResult: 'Revised result is visible' });
    assert.equal((await new RoadmapStore().recoverAutoSync(root)).revision, next.revision);
    assert.match(await readFile(file, 'utf8'), /Check revised — Expected: Revised result is visible/);
}));

test('compatible existing prose survives structural reorder and field changes', async () => fixture(async (root, store) => {
    const generated = await store.previewRoadmapPublication(root, 'PLAN.md');
    const file = join(root, 'PLAN.md');
    await writeFile(file, generated.content.replace('Dependencies: none\n- Criterion 1 [id: criterion-1]',
        'Dependencies: none\nHuman note for the first Gate.\n- Criterion 1 [id: criterion-1]'));
    const review = await store.previewExistingRoadmapLink(root, 'PLAN.md');
    assert.equal(review.compatible, true, review.diagnostics.join('; '));
    const linked = await store.applyExistingRoadmapLink(root, review, true);
    const updated = await store.mutateGateIndex(root, linked.revision, linked.projectId, [
        { type: 'gate.edit', id: 'gate-1', title: 'Changed Gate', purpose: 'New check' },
        { type: 'gate.reorder', parentPhaseId: 'phase-one', ids: ['gate-2', 'gate-1'] },
    ]);
    const result = await new RoadmapStore().recoverAutoSync(root);
    assert.equal(result.revision, updated.revision);
    assert.equal(result.linkedDocument?.syncState, 'synced');
    const content = await readFile(file, 'utf8');
    assert.match(content, /Human note for the first Gate/);
    assert.ok(content.indexOf('Gate G2') < content.indexOf('Gate G1'));
    assert.equal((await readGateMappedDocument(root, result.linkedDocument!)).diagnostics.length, 0);
}));

test('restart recovers source written before acknowledgment without another revision', async () => fixture(async (root, store) => {
    const first = await store.previewRoadmapPublication(root, 'PLAN.md');
    await store.applyRoadmapPublication(root, first, true);
    const current = await store.read<import('../../packages/project-intelligence/lib/node/roadmap-gate-domain.js').RoadmapGateIndex>(root);
    const applied = await store.mutateGateIndex(root, current.revision, current.projectId,
        { type: 'gate.edit', id: 'gate-1', title: 'After interruption', purpose: 'Check' });
    const prepared = await prepareAutoSync(root, applied);
    const journal = { version: 1 as const, projectId: applied.projectId, intent: applied.linkedDocument!.syncIntent!,
        status: 'syncing' as const, content: prepared.content, targetHash: prepared.targetHash,
        sections: prepared.sections, fields: prepared.fields };
    await writeAutoSyncJournal(root, journal);
    await publishAutoSync(root, applied, journal);
    const restarted = await new RoadmapStore().recoverAutoSync(root);
    assert.equal(restarted.revision, applied.revision);
    assert.equal(restarted.linkedDocument?.syncState, 'synced');
    assert.match(await readFile(join(root, 'PLAN.md'), 'utf8'), /After interruption/);
}));

test('queued revisions coalesce at the latest canonical head and remove deleted mapped sections', async () => fixture(async (root, store) => {
    const first = await store.previewRoadmapPublication(root, 'PLAN.md');
    await store.applyRoadmapPublication(root, first, true);
    (store as unknown as { scheduleAutoSync: () => void }).scheduleAutoSync = () => {};
    let current = await store.read<import('../../packages/project-intelligence/lib/node/roadmap-gate-domain.js').RoadmapGateIndex>(root);
    current = await store.mutateGateIndex(root, current.revision, current.projectId,
        { type: 'gate.edit', id: 'gate-1', title: 'Queued first', purpose: 'Check first' });
    current = await store.mutateGateIndex(root, current.revision, current.projectId,
        { type: 'gate.delete', id: 'gate-2' });
    assert.equal(current.linkedDocument?.syncIntent?.revision, current.revision);
    assert.equal(await readFile(join(root, 'PLAN.md'), 'utf8'), first.content);
    const settled = await new RoadmapStore().recoverAutoSync(root);
    const content = await readFile(join(root, 'PLAN.md'), 'utf8');
    assert.match(content, /Queued first/);
    assert.doesNotMatch(content, /Gate G2/);
    assert.equal(settled.linkedDocument?.syncState, 'synced');
    assert.equal((await new RoadmapStore().recoverAutoSync(root)).revision, current.revision);
}));

test('deleted file and symlink replacement block automatic sync without rolling back the Roadmap', async () => fixture(async (root, store) => {
    const first = await store.previewRoadmapPublication(root, 'PLAN.md');
    await store.applyRoadmapPublication(root, first, true);
    const file = join(root, 'PLAN.md');
    (store as unknown as { scheduleAutoSync: () => void }).scheduleAutoSync = () => {};
    const current = await store.read<import('../../packages/project-intelligence/lib/node/roadmap-gate-domain.js').RoadmapGateIndex>(root);
    const applied = await store.mutateGateIndex(root, current.revision, current.projectId,
        { type: 'gate.edit', id: 'gate-1', title: 'Saved only', purpose: 'Check' });
    await rm(file);
    const missing = await new RoadmapStore().recoverAutoSync(root);
    assert.equal(missing.revision, applied.revision);
    assert.equal(missing.linkedDocument?.syncState, 'failed');
    const outside = join(root, 'outside.txt');
    await writeFile(outside, 'unrelated\n');
    await symlink(outside, file);
    const unsafe = await new RoadmapStore().recoverAutoSync(root);
    assert.equal(unsafe.linkedDocument?.syncState, 'conflict');
    assert.equal(await readFile(outside, 'utf8'), 'unrelated\n');
}));

test('backup collision and permission denial leave the canonical edit pending and source intact', async () => fixture(async (root, store) => {
    const first = await store.previewRoadmapPublication(root, 'PLAN.md');
    await store.applyRoadmapPublication(root, first, true);
    (store as unknown as { scheduleAutoSync: () => void }).scheduleAutoSync = () => {};
    const current = await store.read<import('../../packages/project-intelligence/lib/node/roadmap-gate-domain.js').RoadmapGateIndex>(root);
    const applied = await store.mutateGateIndex(root, current.revision, current.projectId,
        { type: 'gate.edit', id: 'gate-1', title: 'Pending after failure', purpose: 'Check' });
    const file = join(root, 'PLAN.md');
    const unrelated = join(root, 'unrelated.txt');
    await writeFile(unrelated, 'keep this\n');
    const backup = `${file}.dope-pending-backup`;
    await mkdir(backup);
    const collision = await new RoadmapStore().recoverAutoSync(root);
    assert.equal(collision.revision, applied.revision);
    assert.equal(collision.linkedDocument?.syncState, 'conflict');
    assert.equal(await readFile(file, 'utf8'), first.content);
    assert.equal(await readFile(unrelated, 'utf8'), 'keep this\n');
    await rm(backup, { recursive: true });
    await chmod(root, 0o500);
    try {
        const denied = await new RoadmapStore().recoverAutoSync(root);
        assert.equal(denied.linkedDocument?.syncState, 'failed');
        assert.equal(await readFile(file, 'utf8'), first.content);
    } finally { await chmod(root, 0o700); }
    const recovered = await new RoadmapStore().recoverAutoSync(root);
    assert.equal(recovered.linkedDocument?.syncState, 'synced');
    assert.match(await readFile(file, 'utf8'), /Pending after failure/);
    assert.equal(await readFile(unrelated, 'utf8'), 'keep this\n');
}));

test('partial external source bytes are a conflict and never become an automatic result', async () => fixture(async (root, store) => {
    const first = await store.previewRoadmapPublication(root, 'PLAN.md');
    await store.applyRoadmapPublication(root, first, true);
    (store as unknown as { scheduleAutoSync: () => void }).scheduleAutoSync = () => {};
    const current = await store.read<import('../../packages/project-intelligence/lib/node/roadmap-gate-domain.js').RoadmapGateIndex>(root);
    await store.mutateGateIndex(root, current.revision, current.projectId,
        { type: 'gate.edit', id: 'gate-1', title: 'Pending result', purpose: 'Check' });
    const file = join(root, 'PLAN.md');
    const partial = first.content.slice(0, Math.floor(first.content.length / 2));
    await writeFile(file, partial);
    const blocked = await new RoadmapStore().recoverAutoSync(root);
    assert.equal(blocked.linkedDocument?.syncState, 'conflict');
    assert.equal(await readFile(file, 'utf8'), partial);
    assert.equal((await new RoadmapStore().previewAutoSyncReconciliation(root)).compatible, false);
}));

test('evidence-only canonical revisions do not queue or rewrite unchanged Markdown', async () => fixture(async (root, store) => {
    const first = await store.previewRoadmapPublication(root, 'PLAN.md');
    await store.applyRoadmapPublication(root, first, true);
    const current = await store.read<import('../../packages/project-intelligence/lib/node/roadmap-gate-domain.js').RoadmapGateIndex>(root);
    const file = join(root, 'PLAN.md');
    const bytes = await readFile(file);
    const next = await store.mutateGateIndex(root, current.revision, current.projectId,
        { type: 'gate.blockers', id: 'gate-1', reasons: ['Independent qualification pending'] });
    assert.equal(next.revision, current.revision + 1);
    assert.equal(next.linkedDocument?.syncIntent, undefined);
    assert.deepEqual(await readFile(file), bytes);
    assert.equal((await new RoadmapStore().read<import('../../packages/project-intelligence/lib/node/roadmap-gate-domain.js').RoadmapGateIndex>(root))
        .linkedDocument?.syncState, 'synced');
}));

test('partial temporary source write fails closed and a restart retries exact bytes', async () => fixture(async (root, store) => {
    const first = await store.previewRoadmapPublication(root, 'PLAN.md');
    await store.applyRoadmapPublication(root, first, true);
    (store as unknown as { scheduleAutoSync: () => void }).scheduleAutoSync = () => {};
    const current = await store.read<import('../../packages/project-intelligence/lib/node/roadmap-gate-domain.js').RoadmapGateIndex>(root);
    const applied = await store.mutateGateIndex(root, current.revision, current.projectId,
        { type: 'gate.edit', id: 'gate-1', title: 'After partial write', purpose: 'Check' });
    const prepared = await prepareAutoSync(root, applied);
    const journal = { version: 1 as const, projectId: applied.projectId, intent: applied.linkedDocument!.syncIntent!,
        status: 'syncing' as const, content: prepared.content, targetHash: prepared.targetHash,
        sections: prepared.sections, fields: prepared.fields };
    const handle = await open(join(root, 'PLAN.md'), 'r');
    const prototype = Object.getPrototypeOf(handle) as { writeFile: (...args: unknown[]) => Promise<void> };
    const original = prototype.writeFile;
    await handle.close();
    let injected = false;
    prototype.writeFile = async function (this: { write: (value: string) => Promise<unknown> },
        ...args: unknown[]): Promise<void> {
        if (!injected) { injected = true; await this.write('partial'); throw new Error('injected partial write'); }
        return original.apply(this, args);
    };
    try { await assert.rejects(publishAutoSync(root, applied, journal), /injected partial write/); }
    finally { prototype.writeFile = original; }
    assert.equal(injected, true);
    assert.equal(await readFile(join(root, 'PLAN.md'), 'utf8'), first.content);
    const settled = await new RoadmapStore().recoverAutoSync(root);
    assert.equal(settled.linkedDocument?.syncState, 'synced');
    assert.match(await readFile(join(root, 'PLAN.md'), 'utf8'), /After partial write/);
}));
