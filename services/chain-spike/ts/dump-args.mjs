/** Resolve the CONCRETE types behind createAsset's args and the asset-id storage key. */
import { ApiPromise, WsProvider } from "@polkadot/api";
const api = await ApiPromise.create({
  provider: new WsProvider(process.env.POLYMESH_WS ?? "wss://testnet-rpc.polymesh.live"),
  noInitWarn: true,
});
const reg = api.registry;

function describe(id, depth = 0, seen = new Set()) {
  const pad = "  ".repeat(depth + 1);
  if (seen.has(id) || depth > 3) return `${pad}(…)`;
  seen.add(id);
  const t = reg.lookup.getSiType(id);
  const path = t.path.map(String).join("::");
  const def = t.def;
  let head = path || "";
  if (def.isPrimitive) return `${pad}${head || def.asPrimitive.toString()} [primitive ${def.asPrimitive.toString()}]`;
  if (def.isArray) return `${pad}${head} = [${reg.lookup.getName(def.asArray.type) ?? def.asArray.type} ; ${def.asArray.len}]`;
  if (def.isSequence) return `${pad}${head} = Vec<${reg.lookup.getName(def.asSequence.type) ?? def.asSequence.type}>`;
  if (def.isComposite) {
    const fs = def.asComposite.fields.map((f) =>
      `${pad}  ${f.name.toString() || "_"}: ${f.typeName?.toString() ?? ""}`).join("\n");
    const inner = def.asComposite.fields.length === 1
      ? "\n" + describe(def.asComposite.fields[0].type.toNumber(), depth + 1, seen) : "";
    return `${pad}${head} {\n${fs}\n${pad}}` + inner;
  }
  if (def.isVariant) {
    return `${pad}${head} enum: ` + def.asVariant.variants.map((v) => v.name.toString()).join(" | ");
  }
  if (def.isTuple) return `${pad}${head} tuple(${def.asTuple.map(String).join(", ")})`;
  return `${pad}${head} ${def.type}`;
}

const call = api.tx.confidentialAssets.createAsset;
console.log("### createAsset arguments, resolved\n");
for (const a of call.meta.args) {
  console.log(`- ${a.name.toString()}: ${a.typeName?.toString()}`);
  console.log(describe(Number(a.type.toString())));
  console.log();
}

console.log("\n### storage key type for `details` (the asset id)\n");
const q = api.query.confidentialAssets.details;
const k = q.creator.meta.type.asMap.key.toNumber();
console.log(describe(k));

console.log("\n### nextAssetId return type\n");
const n = api.query.confidentialAssets.nextAssetId;
console.log(describe(n.creator.meta.type.asPlain.toNumber()));

console.log("\n### live chain state\n");
console.log("nextAssetId =", (await api.query.confidentialAssets.nextAssetId()).toString());
console.log("assetCurveTreeHeight =", (await api.query.confidentialAssets.assetCurveTreeHeight()).toString());
console.log("counterForAssetLeaves =", (await api.query.confidentialAssets.counterForAssetLeaves()).toString());

await api.disconnect();
