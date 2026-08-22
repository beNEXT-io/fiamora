/**
 * SPIKE-0001 — ask the chain what it actually carries.
 *
 * Dumps the ConfidentialAssets pallet surface from live testnet metadata:
 * extrinsics with argument types, events, errors, storage, constants.
 * Read-only; no keys, no signing.
 */
import { ApiPromise, WsProvider } from "@polkadot/api";

const ENDPOINT = process.env.POLYMESH_WS ?? "wss://testnet-rpc.polymesh.live";
const WANTED = (process.env.PALLET ?? "confidentialAssets").toLowerCase();

const api = await ApiPromise.create({ provider: new WsProvider(ENDPOINT), noInitWarn: true });

console.log(`chain:   ${await api.rpc.system.chain()}`);
console.log(`version: ${(await api.rpc.system.version()).toString()}`);
const rt = api.runtimeVersion;
console.log(`runtime: ${rt.specName} spec=${rt.specVersion} tx=${rt.transactionVersion}`);

const meta = api.runtimeMetadata.asLatest;
const pallets = meta.pallets.map((p) => p.name.toString());
console.log(`\npallets (${pallets.length}): ${pallets.join(", ")}\n`);

const hits = pallets.filter((p) => p.toLowerCase().includes(WANTED));
console.log(`=== pallets matching "${WANTED}": ${hits.join(", ") || "none"} ===\n`);

for (const name of hits) {
  const lc = name.charAt(0).toLowerCase() + name.slice(1);

  console.log(`########## ${name} — EXTRINSICS ##########`);
  const calls = api.tx[lc] ?? {};
  for (const [fn, f] of Object.entries(calls)) {
    const m = f.meta;
    const args = m.args.map((a) => `${a.name.toString()}: ${a.typeName?.toString() ?? a.type.toString()}`);
    console.log(`  ${fn}(${args.join(", ")})`);
  }

  console.log(`\n########## ${name} — EVENTS ##########`);
  const evs = api.events[lc] ?? {};
  for (const [ev, e] of Object.entries(evs)) {
    const fields = e.meta.fields.map((f) => `${f.name.toString() || "_"}: ${f.typeName?.toString() ?? ""}`);
    console.log(`  ${ev}(${fields.join(", ")})`);
  }

  console.log(`\n########## ${name} — ERRORS ##########`);
  const errs = api.errors[lc] ?? {};
  console.log("  " + Object.keys(errs).join(", "));

  console.log(`\n########## ${name} — STORAGE ##########`);
  const st = api.query[lc] ?? {};
  for (const [k, q] of Object.entries(st)) {
    console.log(`  ${k}  ->  ${q.creator.meta.docs.map(String).join(" ").trim().slice(0, 90)}`);
  }

  console.log(`\n########## ${name} — CONSTANTS ##########`);
  const cs = api.consts[lc] ?? {};
  for (const [k, v] of Object.entries(cs)) console.log(`  ${k} = ${v.toString()}`);
  console.log();
}

await api.disconnect();
