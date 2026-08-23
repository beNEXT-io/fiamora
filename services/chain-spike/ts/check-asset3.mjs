import { ApiPromise, WsProvider } from "@polkadot/api";
const api = await ApiPromise.create({ provider: new WsProvider("wss://testnet-rpc.polymesh.live"), noInitWarn: true });
const id = 3;
console.log("name    :", (await api.query.confidentialAssets.names(id)).toHuman());
console.log("symbol  :", (await api.query.confidentialAssets.symbols(id)).toHuman());
console.log("decimals:", (await api.query.confidentialAssets.decimals(id)).toHuman());
console.log("details :", JSON.stringify((await api.query.confidentialAssets.details(id)).toHuman()));
console.log("keys    :", JSON.stringify((await api.query.confidentialAssets.keys(id)).toJSON(), null, 1));
await api.disconnect();
