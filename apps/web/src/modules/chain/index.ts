/**
 * CHAIN MODULE — future Custody & Chain Gateway service.
 * The ONLY module that talks to a blockchain or holds signing material.
 * Phase 0a: Polymesh TESTNET via the official TS SDK, demo signing key from
 * env (testnet only). Real key custody (HSM + policy engine) is phase 2 —
 * ADR-0009/D3.
 *
 * The interface below is chain-agnostic on purpose (ADR-0006): a DSS-substrate
 * or other-chain adapter must be able to implement it without the callers
 * changing.
 */

export interface ChainAdapter {
  createAsset(req: {
    tenantId: string;
    ticker: string;
    name: string;
    totalSupply: bigint;
  }): Promise<{ assetId: string; txHash: string }>;

  settle(req: {
    tenantId: string;
    assetId: string;
    from: string;
    to: string;
    amount: bigint;
    reference: string; // idempotency + ledger linkage
  }): Promise<{ txHash: string }>;
}

// Implemented in the issuance slice as PolymeshTestnetAdapter.
export {};
