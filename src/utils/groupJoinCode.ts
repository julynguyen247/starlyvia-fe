const uuidPattern = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const joinCodePattern = new RegExp(`^starlyvia://join/(${uuidPattern})/?(?:[?#].*)?$`, 'i');

export function buildGroupJoinQrValue(token: string): string {
  return `starlyvia://join/${token}`;
}

export function parseGroupJoinQrValue(value: string): string | null {
  return value.trim().match(joinCodePattern)?.[1] ?? null;
}
