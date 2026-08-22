/** SPIKE-0001 — resolve the concrete shape of the identifiers and the status enum. */
import { ApiPromise, WsProvider } from "@polkadot/api";

const api = await ApiPromise.create({
  provider: new WsProvider(process.env.POLYMESH_WS ?? "wss://testnet-rpc.polymesh.live"),
  noInitWarn: true,
});

const meta = api.runtimeMetadata.asLatest;
const reg = api.registry;

const WANTED = [
  "SettlementStatus", "SettlementRef", "LegRef", "ConfidentialAssetId",
  "AccountPublicKey", "EncryptionPublicKey", "MediatorKeys", "AuditorKeys",
  "LegEncrypted", "AssetDetails", "AffirmationStatus", "LeafIndex",
];

const byName = new Map();
for (const t of meta.lookup.types) {
  const path = t.type.path.map(String);
  if (!path.length) continue;
  byName.set(path[path.length - 1], { id: t.id.toNumber(), path: path.join("::"), def: t.type.def });
}

for (const name of WANTED) {
  const hit = byName.get(name);
  if (!hit) { console.log(`\n### ${name}: NOT FOUND in lookup`); continue; }
  console.log(`\n### ${name}  (${hit.path}, type id ${hit.id})`);
  const def = hit.def;
  if (def.isVariant) {
    console.log("  VARIANT (enum):");
    for (const v of def.asVariant.variants) {
      const fields = v.fields.map((f) => `${f.name.toString() || "_"}: ${reg.lookup.getName(f.type) ?? f.type.toString()}`);
      console.log(`    ${v.index.toString().padStart(2)}  ${v.name.toString()}${fields.length ? `(${fields.join(", ")})` : ""}`);
    }
  } else if (def.isComposite) {
    console.log("  COMPOSITE (struct):");
    for (const f of def.asComposite.fields) {
      console.log(`    ${f.name.toString() || "_"}: ${f.typeName?.toString() ?? ""}  [${reg.lookup.getName(f.type) ?? f.type.toString()}]`);
    }
  } else if (def.isArray) {
    console.log(`  ARRAY: [${reg.lookup.getName(def.asArray.type) ?? def.asArray.type.toString()}; ${def.asArray.len.toString()}]`);
  } else if (def.isSequence) {
    console.log(`  SEQUENCE of ${reg.lookup.getName(def.asSequence.type) ?? def.asSequence.type.toString()}`);
  } else if (def.isTuple) {
    console.log(`  TUPLE of ${def.asTuple.map((t) => reg.lookup.getName(t) ?? t.toString()).join(", ")}`);
  } else if (def.isPrimitive) {
    console.log(`  PRIMITIVE ${def.asPrimitive.toString()}`);
  } else {
    console.log(`  ${def.type}`);
  }
}

await api.disconnect();
