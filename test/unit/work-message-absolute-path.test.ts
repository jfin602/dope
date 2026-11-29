import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { AgentStore } from '../../packages/agent-core/lib/node/agent-store.js';
import { createDefaultExecutionGrant } from '../../packages/agent-core/lib/authority.js';
import { makeWorkToolSelection } from '../../packages/agent-core/lib/work-tool-selection.js';
import { AgentExecutionRuntime } from '../../packages/theia-extension/lib/node/agent-execution-runtime.js';

test('only an active selected and granted Work message may retain its exact execution scripts path', async () => {
    const root = await mkdtemp(join(tmpdir(), 'dope-work-path-project-'));
    const parent = await mkdtemp(join(tmpdir(), 'dope-execution-'));
    const executionRoot = join(parent, 'work');
    try {
        await mkdir(join(executionRoot, 'scripts'), { recursive: true });
        const store = new AgentStore();
        const runtime = new AgentExecutionRuntime(store, { async resolve() {} } as any,
            { async inventory() {} } as any, new Map());
        const now = new Date().toISOString();
        const uri = pathToFileURL(root).href;
        const task: any = { version: 1, id: 'task-1', createdAt: now, objective: 'Inspect scripts',
            instructions: 'Inspect scripts', projectRoot: '.', modelPolicy: { kind: 'follow-coding-agent' },
            controls: {}, authority: { profile: 'phase-8b-project' },
            completion: { validation: [], requireValidationPass: false }, origin: { kind: 'direct' },
            executionMode: 'isolated' };
        await store.createTask(root, task);
        const selection = makeWorkToolSelection({ projectUri: uri, taskId: task.id, grantRevision: 0,
            grantId: 'grant-1', executionMode: 'isolated', connectionId: 'local', modelId: 'fixture' },
        ['read', 'ls', 'find', 'inspect_repository']);
        const grant = createDefaultExecutionGrant({ id: 'grant-1', revision: 0, taskId: task.id,
            acceptedAt: now, toolSelection: selection });
        const pending: any = { version: 1, id: 'run-1', taskId: task.id, status: 'pending',
            grantId: grant.id, grantRevision: grant.revision, executionMode: 'isolated',
            requestedPolicy: task.modelPolicy, projectRoot: '.', toolSelection: selection,
            createdAt: now, changedFiles: [], validationResults: [] };
        await store.createRun(root, pending);
        const running = { ...pending, status: 'running', startedAt: now,
            basis: { head: 'a'.repeat(40), clean: true },
            provenance: { version: 1, connectionId: 'local', modelId: 'fixture',
                providerId: 'local', runtimeKind: 'local', adapterId: 'pi-local-work' } };
        await store.updateRun(root, pending, running);
        const session: any = { version: 1, id: running.id, taskId: task.id, runId: running.id,
            createdAt: now, grantId: grant.id, grantRevision: grant.revision,
            connectionId: 'local', modelId: 'fixture',
            toolSelectionHash: createHash('sha256').update(JSON.stringify(selection)).digest('hex'),
            sandboxHash: 'b'.repeat(64), permissionCeiling: grant.permissions,
            status: 'running', revision: 0, messages: [], segments: [{ runId: running.id,
                taskId: task.id, grantId: grant.id, grantRevision: grant.revision,
                basisHead: 'a'.repeat(40), startedAt: now, executionMode: 'isolated' }] };
        await store.createWorkSession(root, session);
        const active: any = { root, run: running, task, grant, workSessionId: session.id,
            handle: { submitWorkMessage() {} }, workspace: { root: executionRoot,
                async assertActiveBasis() {} }, tail: Promise.resolve(), stopping: false, denied: false };
        (runtime as any).active.set(root, active);
        const path = `${join(executionRoot, 'scripts')}/`;
        const text = `Compare ls, find and inspect_repository for ${path} with scripts/ and ./scripts/.`;
        await assert.rejects(store.updateWorkSession(root, session, { ...session, revision: 1,
            messages: [{ id: 'unauthorized', text, queuedAt: now, status: 'queued' }] }),
        /credential or private-path/);
        const saved = await runtime.submitWorkMessage(root, session.id, 'approved', text);
        assert.equal(saved.messages[0].text, text);
        assert.equal((await new AgentStore().readWorkSession(root, session.id))?.messages[0].text, text);
        await assert.rejects(runtime.submitWorkMessage(root, session.id, 'outside',
            'Inspect /etc/passwd'), /credential or private-path/);
        await assert.rejects(runtime.submitWorkMessage(root, session.id, 'outside-directory',
            'Inspect `/etc/`'), /credential or private-path/);
        await assert.rejects(runtime.submitWorkMessage(root, session.id, 'other-workspace',
            'Inspect `/tmp/dope-execution-Other/work/scripts/`'), /credential or private-path/);
        await assert.rejects(runtime.submitWorkMessage(root, session.id, 'private',
            `Inspect ${path} and /home/owner/.ssh/id_rsa`), /credential or private-path/);
        await assert.rejects(runtime.submitWorkMessage(root, session.id, 'suffix',
            `Inspect ${path}../secret`), /credential or private-path/);
        const narrow = makeWorkToolSelection({ projectUri: uri, taskId: task.id, grantRevision: 0,
            grantId: 'grant-1', executionMode: 'isolated', connectionId: 'local', modelId: 'fixture' }, ['read']);
        active.grant = createDefaultExecutionGrant({ id: 'grant-1', revision: 0, taskId: task.id,
            acceptedAt: now, toolSelection: narrow });
        active.run = { ...running, toolSelection: narrow };
        await assert.rejects(runtime.submitWorkMessage(root, session.id, 'unselected', text),
            /active reviewed workspace and selected tools/);
        active.grant = { ...grant, id: 'forged' };
        active.run = running;
        await assert.rejects(runtime.submitWorkMessage(root, session.id, 'forged', text),
            /active reviewed workspace and selected tools/);
        active.grant = grant;
        await rm(join(executionRoot, 'scripts'), { recursive: true });
        await symlink(root, join(executionRoot, 'scripts'));
        await assert.rejects(runtime.submitWorkMessage(root, session.id, 'symlink', text),
            /active reviewed workspace and selected tools/);
        assert.equal((await store.readWorkSession(root, session.id))?.messages.length, 1);
    } finally {
        await rm(root, { recursive: true, force: true });
        await rm(parent, { recursive: true, force: true });
    }
});
