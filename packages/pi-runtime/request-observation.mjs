import { createHash } from 'node:crypto';

const bytes = value => Buffer.byteLength(typeof value === 'string' ? value : JSON.stringify(value), 'utf8');
const serializedBytes = value => Buffer.byteLength(JSON.stringify(value), 'utf8');
const digest = value => createHash('sha256').update(value).digest('hex');
const sensitive = /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----[\s\S]*?-----END [^-]+-----|\b(?:sk-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9_]{16,}|AKIA[A-Z0-9]{16})\b|\b(?:access[_-]?token|refresh[_-]?token|id[_-]?token|api[_-]?key|authorization|password|secret)\s*[:=]\s*\S+|\b[A-Z][A-Z0-9_]*(?:API_KEY|TOKEN|PASSWORD|SECRET)\s*=\s*\S+|\bBearer\s+[A-Za-z0-9._~-]{8,}|(?:^|[\s"'(])\/[A-Za-z0-9._~-]+\/[^\s"')]*/giu;
export const redactObservation = value => value.replace(/<think(?:\s[^>]*)?>[\s\S]*?<\/think>/giu, '[reasoning omitted]')
  .replace(sensitive, '[redacted]')
  .replace(/(^|[\s"'(])(?:\.env(?:\.[^\s"')]+)?|(?:\.ssh|\.aws|\.kube|secrets?|credentials?|private)\/[^\s"')]+|id_(?:rsa|ed25519))(?=$|[\s"')])/gimu,
    '$1[protected path]')
  .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/gu, ' ');
const textOf = content => typeof content === 'string' ? content : Array.isArray(content) ?
  content.filter(part => part?.type === 'text' && typeof part.text === 'string').map(part => part.text).join('') : '';
const bounded = (value, limit) => {
  let text = '', size = 0;
  for (const character of value) {
    const next = bytes(character);
    if (size + next > limit) break;
    text += character; size += next;
  }
  return { text, truncated: text.length !== value.length };
};

export const CONTEXT_CATEGORIES = Object.freeze(['systemInstructions', 'projectInstructions', 'originalTask',
  'userMessages', 'toolDefinitions', 'assistantResponses', 'reasoning', 'toolCalls', 'toolResults',
  'workCard', 'carriedKnowledge', 'oldContext', 'recalledContext', 'compactionSummary', 'requestMetadata', 'unclassified']);

/** Each serialized field is counted once; the remaining JSON envelope is metadata. */
export function observeWorkRequest(body, raw, contextId, requestIndex, card, cardHash, sources, stepIndex,
  contextWindow, provenance = {}) {
  const started = performance.now();
  const counts = Object.fromEntries(CONTEXT_CATEGORIES.map(category => [category, 0]));
  const details = [];
  let detailsTruncated = false;
  let detailBudget = 8_000;
  const add = (category, size, identity, value, protectedContent = false) => {
    if (!size) return;
    counts[category] += size;
    if (details.length >= 48) { detailsTruncated = true; return; }
    const excerpt = !protectedContent && typeof value === 'string' && detailBudget > 0 ?
      bounded(redactObservation(value), Math.min(700, detailBudget)) : undefined;
    if (excerpt) detailBudget -= bytes(excerpt.text);
    details.push({ category, bytes: size, identity: bounded(redactObservation(identity), 160).text,
      ...(excerpt ? { text: excerpt.text, truncated: excerpt.truncated } :
        { omitted: protectedContent ? 'protected' : 'not-captured' }) });
  };
  let cardFound = false;
  const messages = Array.isArray(body?.messages) ? body.messages : [];
  const toolNames = new Map();
  let originalTaskSeen = false;
  for (const [index, message] of messages.entries()) {
    if (!message || typeof message !== 'object' || Array.isArray(message)) continue;
    const content = textOf(message?.content);
    const injected = !!card && index === messages.length - 1 && message?.role === 'user' && content === card;
    if (injected) cardFound = true;
    if (message.role === 'assistant' && Array.isArray(message.tool_calls))
      for (const call of message.tool_calls) if (typeof call?.id === 'string')
        toolNames.set(call.id, call.function?.name);
    let allocated = 0;
    const identity = `message ${index + 1} · ${String(message.role ?? 'unknown')}${message.role === 'tool' &&
      toolNames.get(message.tool_call_id) ? ` · ${toolNames.get(message.tool_call_id)}` : ''}`;
    const field = (category, value, excerpt, protectedContent = false) => {
      const size = serializedBytes(value); allocated += size; add(category, size, identity, excerpt, protectedContent);
    };
    for (const [key, value] of Object.entries(message)) {
      if (key === 'role') continue;
      if (key === 'tool_calls' && Array.isArray(value)) {
        let callBytes = 0;
        for (const call of value) {
          const size = bytes(call); callBytes += size;
          add('toolCalls', size, `${identity} · ${String(call?.function?.name ?? 'unknown tool')}`,
            undefined, true);
        }
        allocated += serializedBytes(value);
        add('requestMetadata', Math.max(0, serializedBytes(value) - callBytes), identity);
        continue;
      }
      if (key === 'function_call') { field('toolCalls', value, undefined, true); continue; }
      if (key === 'reasoning' || key === 'reasoning_content' || key === 'thinking') {
        field('reasoning', value, undefined, true); continue;
      }
      if (key !== 'content') {
        if (!['name', 'tool_call_id', 'id'].includes(key)) field('unclassified', value, undefined, true);
        continue;
      }
      if (injected) { field('workCard', value, card); continue; }
      if (message.role === 'system' || message.role === 'developer') {
        field('systemInstructions', value, content); continue;
      }
      if (message.role === 'assistant') {
        if (Array.isArray(value)) {
          let partBytes = 0;
          for (const part of value) {
            const size = bytes(part); partBytes += size;
            add(['reasoning', 'thinking'].includes(part?.type) ? 'reasoning' :
              part?.type === 'text' ? 'assistantResponses' : 'unclassified', size,
              identity, part?.type === 'text' ? part.text : undefined, part?.type !== 'text');
          }
          allocated += serializedBytes(value);
          add('requestMetadata', Math.max(0, serializedBytes(value) - partBytes), identity);
        } else field('assistantResponses', value, content);
        continue;
      }
      if (message.role === 'tool') {
        const name = toolNames.get(message.tool_call_id);
        field(name === 'archive_recall' ? 'recalledContext' : 'toolResults', value,
          name ? `${name} · ${content}` : content); continue;
      }
      if (message.role === 'user') {
        const parts = provenance.initialParts && index === provenance.initialMessageIndex ?
          provenance.initialParts : undefined;
        if (Array.isArray(parts) && parts.map(part => part.text).join('') === content &&
            (typeof value === 'string' || Array.isArray(value) &&
              value.every(part => part?.type === 'text' && typeof part.text === 'string'))) {
          let used = 0;
          for (const part of parts) {
            const size = bytes(JSON.stringify(part.text).slice(1, -1)); used += size;
            add(CONTEXT_CATEGORIES.includes(part.category) ? part.category : 'unclassified', size,
              part.source ? `${identity} · ${part.source}` : identity, part.text);
          }
          add('requestMetadata', Math.max(0, serializedBytes(value) - used), identity);
          allocated += serializedBytes(value); originalTaskSeen = true;
        } else if (provenance.compactionSummary && content.includes(provenance.compactionSummary))
          field('compactionSummary', value, content);
        else if (index === provenance.compactionMessageIndex) field('compactionSummary', value, content);
        else if (content === provenance.oldContext && provenance.oldContext) field('oldContext', value, content);
        else if (content === provenance.carriedText) field('carriedKnowledge', value, content);
        else if (!originalTaskSeen && !provenance.initialParts && provenance.allowOriginalTask !== false) {
          field('originalTask', value, content); originalTaskSeen = true;
        } else field('userMessages', value, content);
      } else field('unclassified', value, undefined);
    }
    add('requestMetadata', Math.max(0, bytes(message) - allocated), identity);
  }
  if (Array.isArray(body?.tools) && body.tools.length) {
    let toolBytes = 0;
    for (const tool of body.tools) {
      const size = bytes(tool); toolBytes += size;
      add('toolDefinitions', size, `provider tool · ${String(tool?.function?.name ?? 'unknown')}`,
        undefined, true);
    }
    add('requestMetadata', Math.max(0, bytes(body.tools) - toolBytes), 'tool list framing');
  }
  const requestBytes = bytes(raw);
  const attributed = Object.values(counts).reduce((sum, count) => sum + count, 0);
  add('requestMetadata', Math.max(0, requestBytes - attributed), 'request envelope');
  const redacted = cardFound ? bounded(redactObservation(card), 32_000) : undefined;
  const reserve = Number.isSafeInteger(body?.max_completion_tokens) ? body.max_completion_tokens : body?.max_tokens;
  const effectiveInputLimit = Number.isSafeInteger(contextWindow) && Number.isSafeInteger(reserve) &&
    reserve >= 0 ? Math.max(0, contextWindow - reserve) : undefined;
  return { requestIndex, contextId, ...(stepIndex === undefined ? {} : { stepIndex }),
    requestBytes, counts, details, detailsTruncated, cardBytes: cardFound ? bytes(card) : 0,
    ...(cardFound ? { cardHash: cardHash ?? digest(card), cardText: redacted.text,
      cardTruncated: redacted.truncated, sources: (sources ?? []).slice(0, 32).map(source =>
        bounded(redactObservation(source), 600).text) } : {}),
    ...(provenance.carriedText ? { knowledgeText: bounded(redactObservation(provenance.carriedText), 2048).text } : {}),
    contextWindow, contextWindowSource: 'sealed-loaded-model', effectiveInputLimit,
    ...(effectiveInputLimit === undefined ? {} : { effectiveInputLimitSource: 'outgoing-generation-reserve' }),
    ...(Number.isSafeInteger(reserve) ? { reservedOutputTokens: reserve } : {}),
    overheadMs: Math.min(10_000, Math.ceil(performance.now() - started)) };
}
