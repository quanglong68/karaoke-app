/**
 * Normalizes a room code entered or pasted by the user: strips leading `#`,
 * trims whitespace, and converts to lowercase.
 */
export function normalizeRoomCode(raw: string): string {
    return raw.trim().replace(/^#+/, "").trim().toLowerCase();
}
