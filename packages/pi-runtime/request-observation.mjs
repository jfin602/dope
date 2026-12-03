import { createHash } from 'node:crypto';

const bytes = value => Buffer.byteLength(typeof value === 'string' ? value : JSON.stringify(value), 'utf8');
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

/** Counts the exact outgoing JSON fields. No component token counts are inferred from provider totals. */
export function observeWorkRequest(body, raw, contextId, requestIndex, card, cardHash, sources, stepIndex, contextWindow) {
  const started = performance.now();
  const counts = { instructions: 0, tools: 0, history: 0, knowledge: 0, card: 0, other: 0, recall: 0 };
  let cardFound = false;
  const messages = Array.isArray(body?.messages) ? body.messages : [];
  for (const [index, message] of messages.entries()) {
    const content = textOf(message?.content);
    const injected = !!card && index === messages.length - 1 && message?.role === 'user' && content === card;
    if (injected) cardFound = true;
    const category = injected ? 'card' : message?.role === 'tool' &&
      content.startsWith('status: completed\n{"category":"recall",') ? 'recall' : message?.role === 'system' ||
      message?.role === 'user' && content.includes('Dope execution reference:') ? 'instructions' :
      message?.role === 'user' && content.startsWith('Current reviewed Work step ') ? 'knowledge' : 'history';
    counts[category] += bytes(message);
  }
  if (Array.isArray(body?.tools) && body.tools.length) counts.tools = bytes(body.tools);
  const requestBytes = bytes(raw);
  const attributed = Object.values(counts).reduce((sum, count) => sum + count, 0);
  counts.other = Math.max(0, requestBytes - attributed);
  const redacted = cardFound ? bounded(redactObservation(card), 32_000) : undefined;
  const carryover = (Array.isArray(body?.messages) ? body.messages : []).find(message => message?.role === 'user' &&
    textOf(message.content).startsWith('Current reviewed Work step '));
  return { requestIndex, contextId, ...(stepIndex === undefined ? {} : { stepIndex }),
    requestBytes, counts, cardBytes: cardFound ? bytes(card) : 0,
    ...(cardFound ? { cardHash: cardHash ?? digest(card), cardText: redacted.text,
      cardTruncated: redacted.truncated, sources: (sources ?? []).slice(0, 32).map(source =>
        bounded(redactObservation(source), 600).text) } : {}),
    ...(carryover ? { knowledgeText: bounded(redactObservation(textOf(carryover.content)), 2048).text } : {}),
    contextWindow, overheadMs: Math.min(10_000, Math.ceil(performance.now() - started)) };
}
