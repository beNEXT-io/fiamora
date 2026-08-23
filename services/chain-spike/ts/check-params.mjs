import { ApiPromise, WsProvider } from "@polkadot/api";
const api = await ApiPromise.create({ provider: new WsProvider("wss://testnet-rpc.polymesh.live"), noInitWarn: true });
const p = await api.query.confidentialAssets.cachedDartParameters();
const raw = p.toHex();
console.log("cachedDartParameters present:", p.isEmpty ? "EMPTY" : `${(raw.length - 2) / 2} bytes`);
console.log("first 80 hex:", raw.slice(0, 82));
await api.disconnect();
