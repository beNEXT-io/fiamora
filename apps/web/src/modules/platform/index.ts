/**
 * PLATFORM MODULE — future Platform App service.
 * Tenancy, marketplaces, offerings, order workflow, investor profiles.
 * Owns the product surface; delegates verdicts to `compliance`, value movement
 * to `ledger`, and chain operations to `chain`. See src/modules/README.md.
 */

export type TenantId = string & { readonly __brand: "TenantId" };

// Public interface grows slice by slice. Keep every export here explicit —
// this file IS the future service API.
export {};
