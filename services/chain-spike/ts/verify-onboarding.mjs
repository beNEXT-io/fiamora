/** SPIKE-0001 step 01b — verify onboarding ON CHAIN, not from the HTTP reply. */
import { ApiPromise, WsProvider } from "@polkadot/api";

const ACCOUNTS = [
  ["issuer",   "5GU5mGBydNV5EfCsD2U14Fjd6coKhdUv8XEj1oGFCcZYcexK"],
  ["investor", "5D743Tz1PTcLYMBQS1eJhtSWcKNRS2gibwG6D2Ci1vBRUqFk"],
  ["platform", "5E1w9hEhF3j7Ru31XwtxuWUfRemKF3YxL3sxQZWPT48eWW5s"],
];

const api = await ApiPromise.create({ provider: new WsProvider("wss://testnet-rpc.polymesh.live"), noInitWarn: true });
const { tokenDecimals, tokenSymbol } = api.registry.chainDecimals ? { tokenDecimals: api.registry.chainDecimals[0], tokenSymbol: api.registry.chainTokens[0] } : {};
console.log(`chain: ${await api.rpc.system.chain()}  |  token: ${tokenSymbol} (${tokenDecimals} dp)\n`);

for (const [role, addr] of ACCOUNTS) {
  const did = await api.query.identity.keyRecords(addr);
  const bal = await api.query.system.account(addr);
  const free = bal.data.free.toBigInt();
  const j = did.toJSON();
  const didHex = j?.primaryKey ?? j?.secondaryKey?.[0] ?? null;
  console.log(`${role.padEnd(9)} ${addr}`);
  console.log(`  keyRecords : ${JSON.stringify(j)}`);
  console.log(`  free POLYX : ${free} (${Number(free) / 10 ** tokenDecimals})`);
  if (didHex) {
    const claims = await api.query.identity.claims.entries();
    const mine = claims.filter(([k, v]) => JSON.stringify(v.toJSON())?.includes(didHex.slice(2, 18)));
    console.log(`  CDD claims : ${mine.length} found for this DID`);
  }
  console.log();
}
await api.disconnect();
