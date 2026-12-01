/** Server-side policy for Pi read calls in Work, Chat, and Planning. */
export const READ_POLICY = Object.freeze({ defaultLines: 50, maxLines: 200, textBytes: 8192 });

export function effectiveReadLimit(value: unknown): number {
    if (value === undefined) return READ_POLICY.defaultLines;
    if (!Number.isSafeInteger(value) || (value as number) < 1)
        throw new Error('Invalid read limit');
    return Math.min(value as number, READ_POLICY.maxLines);
}
