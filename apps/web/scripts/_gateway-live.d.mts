/** Types for `_gateway-live.mjs` — the suite imports it from TypeScript (`allowJs` is off). */

/** The freshest heartbeat in `chain_service_status`: its age in whole seconds, and the instance that wrote it. */
export declare const HEARTBEAT_SQL: string;

export declare function heartbeatRefusal(input: {
  subject: string;
  database: string;
  heartbeatAgeSeconds: number | null | undefined;
  instance: string | null | undefined;
}): string | null;

/** One cursor row as a hold names it. */
export interface CursorRow {
  block: bigint;
  at: Date;
}

/** The rows a hold plants, by name; a name left out is left as found. */
export interface CursorRows {
  interpreter?: CursorRow;
  watcher?: CursorRow;
}

export interface HeldCursor {
  release(): Promise<void>;
}

export declare function holdCursor(rows: CursorRows, options?: { url?: string }): Promise<HeldCursor>;

/** A heartbeat with nothing else to say is a live process under this many seconds old (chain chore 3, R-23). */
export declare const LIVE_WITHIN_SECONDS: number;

/** The pulse and the halt a status hold plants (chain chore 3). */
export interface StatusPlant {
  instance?: string;
  heartbeatSecondsAgo: number;
  halt?: { secondsAgo: number; block: bigint; text: string } | null;
}

export interface HeldStatus {
  release(): Promise<void>;
}

export declare function holdStatus(plant: StatusPlant, options?: { url?: string }): Promise<HeldStatus>;
