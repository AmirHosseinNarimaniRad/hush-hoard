/** Thief colours by seat, shared by the lobby, the lair and the confession. */
export const SEAT_SPRITES = ["thief-teal", "thief-orange", "thief-purple", "thief-yellow"] as const;

export function inviteLink(id: bigint): string {
  return `${window.location.origin}${window.location.pathname}#/m/${id}`;
}

export function short(addr: string): string {
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
}
