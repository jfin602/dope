/** Trusted Work registration. Each eligible definition has a broker implementation;
 * the hashes are independently checked against the pinned Pi/adapter schemas by
 * the worker and again on every broker call. */
export const WORK_TOOL_CATALOG_REVISION = 11;
export const WORK_PI_VERSION = '1.4.0';
export const WORK_TOOL_CATALOG = [
    { id: 'read', group: 'Inspect', name: 'Read', description: 'Read a text file through the Dope broker using the Pi file schema.', effect: 'workspace-read', schemaRevision: 1 },
    { id: 'ls', group: 'Inspect', name: 'List', description: 'List a directory through the Dope broker using the Pi list schema.', effect: 'workspace-read', schemaRevision: 1 },
    { id: 'find', group: 'Discovery', name: 'Find', description: 'Find files and directories by Pi glob in the bounded selected Work view.', effect: 'workspace-read', schemaRevision: 1 },
    { id: 'write', group: 'Edit', name: 'Write', description: 'Create or overwrite a file through a whole Dope operation.', effect: 'workspace-write', schemaRevision: 1 },
    { id: 'edit', group: 'Edit', name: 'Exact edit', description: 'Apply unique exact replacements through a whole Dope operation.', effect: 'workspace-write', schemaRevision: 1 },
    { id: 'bash', group: 'Commands', name: 'Bash', description: 'Confined Pi Bash operation.', effect: 'workspace-process', schemaRevision: 1 },
    { id: 'run_validation', group: 'Validation', name: 'Run approved validation', description: 'Run an exact Start Work target by ID on a fingerprint-verified disposable snapshot; return diagnostic evidence. Independent final validation is still required.', effect: 'workspace-test', schemaRevision: 1 },
    { id: 'ask_quill_for_code', group: 'Inspect', name: 'Ask Quill for code', description: 'Required before each edit or write in Reasoning + Autocomplete; returns one unverified completion from bounded current source and task context.', effect: 'workspace-read', schemaRevision: 1 },
    { id: 'mcp_godot_server_info', group: 'External', name: 'Godot server information', description: 'Observe the reviewed Godot server method after project activation and per-call approval.', effect: 'workspace-read', schemaRevision: 1, serverId: 'godot', toolName: 'godot_get_server_info' }
] as const;
export const WORK_TOOL_REGISTRY = [
    { id: 'read', schemaHash: '134f19bcabe3e29d63c5cebb38f1d2556759fd08adad6bc90a4b4d3cd1fb8441', origin: 'pi', broker: 'file-read' },
    { id: 'ls', schemaHash: 'ad4ee18683e9c3d6bfa7969709a0683bc9f896099ed6a74db0b6c49444718a0c', origin: 'pi', broker: 'directory-list' },
    { id: 'find', schemaHash: 'fd95c0d507c9b0e6db36704bbe038363f24d43d72d5c5f217dd5c44f94459632', origin: 'pi', broker: 'bounded-glob' },
    { id: 'write', schemaHash: 'e98a2484f667cf7c22d76ca103bf2022bf9113dc63fe38b899e71c328cb1e833', origin: 'pi', broker: 'whole-write' },
    { id: 'edit', schemaHash: '55866598f02c5e00ddfcbcae3df78081e3712de09a622bac7a6bc02ef2acc1bc', origin: 'pi', broker: 'whole-exact-edit' },
    { id: 'bash', schemaHash: '1ad6bb2c22082daa3c896b8b96ee6f799cbe3c6efeca93a3cbefbb4f9965f1fb', origin: 'pi', broker: 'bounded-shell' },
    { id: 'run_validation', schemaHash: '3ecd3e8c29126bdc98835e6384c945a668733663cbdf478cc259aa0539bc9884', origin: 'bounded-adapter', broker: 'approved-validation-snapshot' },
    { id: 'ask_quill_for_code', schemaHash: 'e559438c104cec8a1436c055e7b7630034113fff32a42452ca59951335635b9f', origin: 'bounded-adapter', broker: 'read-only-completion' }
] as const;
/** Internal Guided control, never offered by the developer tool catalog. */
export const GUIDED_PLAN_SUBMIT_SCHEMA_HASH = 'e62a92b65ffa033fa220cdb3727d70846a78dc631be5ce614ccabed410399153';
export const GUIDED_ARCHIVE_RECALL_SCHEMA_HASH = '711d2b48d4bd84adb24580c80dbb0724364e1062cf22a8c37dce7270c0a0519e';
export const WORK_TOOL_UNAVAILABLE = [
    { id: 'grep', name: 'Grep', description: 'Pi content search', unavailableReason: 'Pi implementation can spawn rg outside the Work broker' },
    { id: 'powershell', name: 'PowerShell', description: 'Pi shell command', unavailableReason: 'Unrestricted shell cannot meet the fixed Work effect ceiling' }
] as const;
export const workToolRegistration = (id: string) => WORK_TOOL_REGISTRY.find(tool => tool.id === id);
export type WorkToolId = typeof WORK_TOOL_CATALOG[number]['id'];
export type WorkToolGroup = 'Inspect' | 'Discovery' | 'Edit' | 'Commands' | 'Validation' | 'External';
export interface WorkToolCatalogContext {
    locality: 'local' | 'hosted' | undefined;
    commandsAvailable: boolean;
    validationAvailable?: boolean;
    externalOffered: boolean;
    externalConsent: boolean;
    strategy?: 'standard' | 'guided' | 'reasoning-autocomplete';
}
/** Only registrations with an explicit Dope Work broker mapping appear here. */
export function workToolCatalogFor(context: WorkToolCatalogContext) {
    const eligible = WORK_TOOL_CATALOG.filter(tool => tool.id !== 'ask_quill_for_code' ||
        context.strategy === 'reasoning-autocomplete').map(tool => {
        const unavailableReason = context.locality !== 'local' ?
            'Individual tools are enforceable only for the local Pi provider' :
            tool.group === 'Validation' && !context.validationAvailable ?
                'No exact task validation target is approved' :
            tool.group === 'External' && !context.externalOffered ?
                'Reviewed server is unavailable or inactive for this project and model' :
            tool.group === 'External' && !context.externalConsent ?
                'Project observation consent is required' : undefined;
        return { ...tool, catalogRevision: WORK_TOOL_CATALOG_REVISION,
            provider: 'local-pi' as const, projectScope: tool.group === 'External' ?
                'activated-project' as const : 'selected-work-mode' as const,
            available: unavailableReason === undefined, unavailableReason };
    });
    return [...eligible, ...WORK_TOOL_UNAVAILABLE.map(tool => ({ ...tool, group: 'Unavailable' as const,
        effect: 'unavailable' as const, schemaRevision: 0, catalogRevision: WORK_TOOL_CATALOG_REVISION,
        provider: 'local-pi' as const, projectScope: 'selected-work-mode' as const,
        available: false }))];
}
export interface WorkToolChoice { selected: string[] }
export interface WorkToolCustomGroup { id: string; name: string; tools: string[] }
export interface WorkToolSelection {
    catalogRevision: number; projectUri: string; taskId: string; grantRevision: number;
    connectionId: string; modelId: string;
    executionStrategy?: 'standard' | 'guided' | 'reasoning-autocomplete';
    autocompleteModel?: { connectionId: string; modelId: string };
    piVersion: string; executionMode: 'direct' | 'isolated'; grantId: string;
    tools: { id: WorkToolId; schemaRevision: number; schemaHash?: string }[];
}
const ids = new Set<string>(WORK_TOOL_CATALOG.map(tool => tool.id));
export function resolveWorkTools(choice: WorkToolChoice,
    commandsAvailable: boolean, externalAvailable = false, validationAvailable = false,
    strategy: 'standard' | 'guided' | 'reasoning-autocomplete' = 'standard'): { tools: WorkToolId[]; unavailable: string[] } {
    const selected = new Set<string>(choice.selected);
    const unavailable: string[] = [];
    for (const id of selected) {
        if (!ids.has(id)) unavailable.push(`${id}: unknown or changed tool`);
        else if (id === 'ask_quill_for_code' && strategy !== 'reasoning-autocomplete')
            unavailable.push(`${id}: available only in Reasoning + Autocomplete`);
        else if (!validationAvailable && id === 'run_validation')
            unavailable.push(`${id}: no exact task validation target`);
        else if (id === 'mcp_godot_server_info' && !externalAvailable)
            unavailable.push(`${id}: reviewed server unavailable or project observation consent missing`);
    }
    return { tools: WORK_TOOL_CATALOG.filter(tool => selected.has(tool.id) &&
        (strategy === 'reasoning-autocomplete' || tool.id !== 'ask_quill_for_code') &&
        (validationAvailable || tool.group !== 'Validation') &&
        (externalAvailable || tool.group !== 'External')).map(tool => tool.id), unavailable };
}
export function makeWorkToolSelection(input: Omit<WorkToolSelection,
    'catalogRevision' | 'tools' | 'piVersion' | 'grantId' | 'executionMode'> &
    Partial<Pick<WorkToolSelection, 'grantId' | 'executionMode'>>,
    toolIds: readonly WorkToolId[]): WorkToolSelection {
    if (!input.grantId || !['direct', 'isolated'].includes(input.executionMode ?? ''))
        throw new Error('New Work tool selection requires grant and execution mode');
    if (toolIds.some(id => !WORK_TOOL_CATALOG.some(tool => tool.id === id)))
        throw new Error('Unknown or changed Work tool');
    return parseWorkToolSelection({ ...input, catalogRevision: WORK_TOOL_CATALOG_REVISION,
        piVersion: WORK_PI_VERSION,
        tools: WORK_TOOL_CATALOG.filter(tool => toolIds.includes(tool.id)).map(tool =>
            ({ id: tool.id, schemaRevision: tool.schemaRevision,
                ...(workToolRegistration(tool.id) ? { schemaHash: workToolRegistration(tool.id)!.schemaHash } : {}) })) });
}
export function parseWorkToolSelection(value: unknown): WorkToolSelection {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid Work tool selection');
    const x = value as Record<string, unknown>;
    if (Object.keys(x).some(key => !['catalogRevision', 'connectionId', 'executionMode', 'grantId',
        'grantRevision', 'modelId', 'piVersion', 'projectUri', 'taskId', 'tools', 'executionStrategy',
        'autocompleteModel'].includes(key)) ||
        x.catalogRevision !== WORK_TOOL_CATALOG_REVISION ||
        (x.piVersion !== WORK_PI_VERSION ||
            !['direct', 'isolated'].includes(x.executionMode as string) ||
            typeof x.grantId !== 'string' || !x.grantId) ||
        typeof x.projectUri !== 'string' || !x.projectUri.startsWith('file:///') ||
        typeof x.taskId !== 'string' || !x.taskId ||
        !Number.isSafeInteger(x.grantRevision) || (x.grantRevision as number) < 0 ||
        typeof x.connectionId !== 'string' || !x.connectionId ||
        typeof x.modelId !== 'string' || !x.modelId || !Array.isArray(x.tools) ||
        x.tools.length > WORK_TOOL_CATALOG.length)
        throw new Error('Invalid Work tool selection');
    const strategy = x.executionStrategy ?? 'standard';
    if (!['standard', 'guided', 'reasoning-autocomplete'].includes(strategy as string) ||
        (strategy === 'reasoning-autocomplete') !== Boolean(x.autocompleteModel) ||
        x.autocompleteModel && (typeof x.autocompleteModel !== 'object' || Array.isArray(x.autocompleteModel) ||
            Object.keys(x.autocompleteModel).sort().join(',') !== 'connectionId,modelId' ||
            !Object.values(x.autocompleteModel).every(value => typeof value === 'string' && value.length > 0 && value.length <= 200)))
        throw new Error('Invalid Work autocomplete model binding');
    const tools: WorkToolSelection['tools'] = [];
    for (const item of x.tools) {
        if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error('Invalid Work tool identity');
        const entry = item as Record<string, unknown>;
        const definition = WORK_TOOL_CATALOG.find(tool => tool.id === entry.id);
        const registration = workToolRegistration(entry.id as string);
        if (!definition || Object.keys(entry).sort().join(',') !== (registration ?
            'id,schemaHash,schemaRevision' : 'id,schemaRevision') ||
            entry.schemaRevision !== definition.schemaRevision ||
            (!registration && definition.group !== 'External' ||
                registration && entry.schemaHash !== registration.schemaHash) ||
            tools.some(tool => tool.id === entry.id))
            throw new Error('Unknown or changed Work tool');
        if (entry.id === 'ask_quill_for_code' && strategy !== 'reasoning-autocomplete')
            throw new Error('Ask Quill for code requires Reasoning + Autocomplete');
        tools.push({ id: definition.id, schemaRevision: definition.schemaRevision,
            ...(registration ? { schemaHash: registration.schemaHash } : {}) });
    }
    return { catalogRevision: x.catalogRevision as number, projectUri: x.projectUri,
        taskId: x.taskId, grantRevision: x.grantRevision as number,
        connectionId: x.connectionId, modelId: x.modelId,
        ...(x.executionStrategy === undefined ? {} : { executionStrategy: strategy as WorkToolSelection['executionStrategy'] }),
        ...(x.autocompleteModel === undefined ? {} : { autocompleteModel: x.autocompleteModel as WorkToolSelection['autocompleteModel'] }),
        piVersion: WORK_PI_VERSION, executionMode: x.executionMode as 'direct' | 'isolated',
        grantId: x.grantId as string, tools };
}
