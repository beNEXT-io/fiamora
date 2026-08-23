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
