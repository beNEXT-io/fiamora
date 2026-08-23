import { ApiPromise, WsProvider } from "@polkadot/api";
const api = await ApiPromise.create({ provider: new WsProvider("wss://testnet-rpc.polymesh.live"), noInitWarn: true });
const DIDS = {
  issuer:   "0x56121724b1981ec1a2e093839294dc2556478d804e20dcf43d23de3770992deb",
  investor: "0x4f444e6e6adc8c25c50be4b70387f09b4968741391352a5e7d818d36e79ccea0",
  platform: "0xea2091195316943a96249121078effab6f2acf06ac79de9508cdad14594f7652",
};
for (const [role, did] of Object.entries(DIDS)) {
  const accts = await api.query.confidentialAssets.didAccounts.entries(did);
  console.log(`${role.padEnd(9)} ${accts.length} confidential account(s)`);
  for (const [k] of accts) {
    const parts = k.toHuman();
    console.log(`   ${JSON.stringify(parts)}`);
  }
}
await api.disconnect();
