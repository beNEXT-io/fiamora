/**
 * ⚠ THIS SCRIPT MEASURES NOTHING. KEPT ON PURPOSE.
 *
 * It reads `ConfidentialAssets::currentWorkerSessionId` and I used a `null`
 * result as evidence that testnet's proof-verification worker was down. That
 * conclusion was wrong, and the Confidential Assets team corrected it:
 *
 *   - Proof verification ALWAYS runs. It is a host function present in every
 *     node, with a runtime fallback.
 *   - `currentWorkerSessionId` is BLOCK-SCOPED. It is cleared within the block,
 *     so an external client reading it sees `null` ALWAYS — on a healthy chain
 *     and a broken one alike.
 *
 * The real cause of the InvalidProof failures was version skew: the prover was
 * built against `main` while the deployed verifier matches `dart-v0.1.0`.
 *
 * It is kept rather than deleted because a deleted mistake teaches nobody. If
 * you reach for this storage item as a health signal, it cannot answer you.
 */
import { ApiPromise, WsProvider } from "@polkadot/api";
const api = await ApiPromise.create({ provider: new WsProvider("wss://testnet-rpc.polymesh.live"), noInitWarn: true });
const q = api.query.confidentialAssets;
console.log("storage items mentioning worker/session/verify:");
for (const k of Object.keys(q)) {
  if (/worker|session|verif|request|queue/i.test(k)) {
    try { const v = await q[k](); console.log(`  ${k} =`, JSON.stringify(v.toHuman())?.slice(0, 200)); }
    catch { console.log(`  ${k} = <needs key>`); }
  }
}
console.log("\nall storage keys:", Object.keys(q).join(", "));
await api.disconnect();
