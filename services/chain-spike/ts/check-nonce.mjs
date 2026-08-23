import { ApiPromise, WsProvider } from "@polkadot/api";
const api = await ApiPromise.create({ provider: new WsProvider("wss://testnet-rpc.polymesh.live"), noInitWarn: true });
const ADDR = "5GU5mGBydNV5EfCsD2U14Fjd6coKhdUv8XEj1oGFCcZYcexK";
const acc = await api.query.system.account(ADDR);
console.log("issuer nonce :", acc.nonce.toString());
console.log("issuer free  :", acc.data.free.toString(), "(started 100000000000)");
const head = await api.rpc.chain.getHeader();
console.log("chain head   :", head.number.toString());
await api.disconnect();
