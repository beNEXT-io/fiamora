import { ApiPromise, WsProvider } from "@polkadot/api";
const api = await ApiPromise.create({ provider: new WsProvider("wss://testnet-rpc.polymesh.live"), noInitWarn: true });
const a = api.tx.confidentialAssets.createAsset.meta.args[0];
console.log("keys:", Object.keys(a.toJSON()));
console.log("toJSON:", JSON.stringify(a.toJSON()));
console.log("type ctor:", a.type.constructor?.name, "| value:", a.type.toString());
console.log("typeName:", a.typeName?.toString());
// meta v14 stores the lookup id on the call's SiType fields instead
const meta = api.runtimeMetadata.asLatest;
const pallet = meta.pallets.find((p) => p.name.toString() === "ConfidentialAssets");
const callsTypeId = pallet.calls.unwrap().type;
const callsType = api.registry.lookup.getSiType(callsTypeId);
const variant = callsType.def.asVariant.variants.find((v) => v.name.toString() === "create_asset");
console.log("\ncreate_asset variant fields:");
for (const f of variant.fields) {
  console.log(`  ${f.name.toString()}: typeName=${f.typeName?.toString()} lookupId=${f.type.toString()}`);
}
await api.disconnect();
