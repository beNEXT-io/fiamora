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
