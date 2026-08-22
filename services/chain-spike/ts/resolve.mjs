import { ApiPromise, WsProvider } from "@polkadot/api";
const api = await ApiPromise.create({ provider: new WsProvider("wss://testnet-rpc.polymesh.live"), noInitWarn: true });
const reg = api.registry;

function show(id, depth = 0, seen = new Set()) {
  const pad = "  ".repeat(depth);
  if (seen.has(id) || depth > 4) return `${pad}…`;
  seen.add(id);
  const t = reg.lookup.getSiType(id);
  const path = t.path.map(String).join("::") || "(anon)";
  const d = t.def;
  if (d.isPrimitive) return `${pad}${path} [${d.asPrimitive.toString()}]`;
  if (d.isArray) return `${pad}${path} = [id${d.asArray.type}; ${d.asArray.len}]\n` + show(Number(d.asArray.type), depth + 1, seen);
  if (d.isSequence) return `${pad}${path} = Vec<id${d.asSequence.type}>\n` + show(Number(d.asSequence.type), depth + 1, seen);
  if (d.isComposite) {
    const fs = d.asComposite.fields;
    let out = `${pad}${path} {`;
    for (const f of fs) out += `\n${pad}  ${f.name.toString() || "_"}: ${f.typeName?.toString() ?? ""} (id${f.type})`;
    out += `\n${pad}}`;
    for (const f of fs) out += "\n" + show(Number(f.type.toString()), depth + 1, seen);
    return out;
  }
  if (d.isVariant) return `${pad}${path} enum: ${d.asVariant.variants.map((v) => v.name.toString()).join(" | ")}`;
  if (d.isTuple) return `${pad}${path} tuple`;
  return `${pad}${path} ${d.type}`;
}

const meta = api.runtimeMetadata.asLatest;
const pallet = meta.pallets.find((p) => p.name.toString() === "ConfidentialAssets");
const variants = reg.lookup.getSiType(pallet.calls.unwrap().type).def.asVariant.variants;
const ca = variants.find((v) => v.name.toString() === "create_asset");

console.log("########## createAsset — resolved argument types ##########");
for (const f of ca.fields) {
  console.log(`\n--- ${f.name.toString()} : ${f.typeName?.toString()} ---`);
  console.log(show(Number(f.type.toString())));
}

console.log("\n########## the ASSET ID (storage key of `details`) ##########");
console.log(show(Number(api.query.confidentialAssets.details.creator.meta.type.asMap.key.toString())));

console.log("\n########## nextAssetId ##########");
console.log(show(Number(api.query.confidentialAssets.nextAssetId.creator.meta.type.asPlain.toString())));

console.log("\n########## live state ##########");
console.log("nextAssetId          =", (await api.query.confidentialAssets.nextAssetId()).toString());
console.log("assetCurveTreeHeight =", (await api.query.confidentialAssets.assetCurveTreeHeight()).toString());
console.log("assetLeaves count    =", (await api.query.confidentialAssets.counterForAssetLeaves()).toString());
await api.disconnect();
