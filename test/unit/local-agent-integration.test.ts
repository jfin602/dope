import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveWorkTools } from '../../packages/agent-core/lib/work-tool-selection.js';

test('Work command selection exposes Bash and rejects removed command tools', () => {
    assert.deepEqual(resolveWorkTools({ selected: ['bash'] }, true).tools, ['bash']);
    assert.deepEqual(resolveWorkTools({ selected: ['run_command', 'read_command_output'] }, true).tools, []);
});
