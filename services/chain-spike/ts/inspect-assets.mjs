import { ApiPromise, WsProvider } from "@polkadot/api";
const api = await ApiPromise.create({ provider: new WsProvider("wss://testnet-rpc.polymesh.live"), noInitWarn: true });

const next = (await api.query.confidentialAssets.nextAssetId()).toNumber();
console.log(`existing confidential assets on testnet: ids 0..${next - 1}\n`);

for (let id = 0; id < next; id++) {
  const [details, keys, name, symbol, dec] = await Promise.all([
    api.query.confidentialAssets.details(id),
    api.query.confidentialAssets.keys(id),
    api.query.confidentialAssets.names(id),
    api.query.confidentialAssets.symbols(id),
    api.query.confidentialAssets.decimals(id),
  ]);
  console.log(`### asset ${id}`);
  console.log(`  name/symbol/decimals : ${name.toHuman()} / ${symbol.toHuman()} / ${dec.toHuman()}`);
  console.log(`  details              : ${JSON.stringify(details.toHuman())}`);
  const k = keys.toJSON();
  console.log(`  keys (auditors/mediators):`);
  console.log(`    ${JSON.stringify(k)}`.slice(0, 600));
  console.log();
}

// byte width of a confidential account key
const reg = api.registry;
const cp = reg.lookup.getSiType(2);
console.log("CompressedPoint (type id 2) def:", cp.def.isArray
  ? `[u8; ${cp.def.asArray.len}]` : cp.def.type, cp.path.map(String).join("::"));

await api.disconnect();
