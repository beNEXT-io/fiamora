/** Submit a registration proof and decode the dispatch error precisely. */
import { ApiPromise, WsProvider, Keyring } from "@polkadot/api";
import { cryptoWaitReady } from "@polkadot/util-crypto";
import { readFileSync } from "node:fs";

const env = Object.fromEntries(readFileSync(process.argv[2], "utf8").trim().split("\n").map(l => l.split("=")));
const dotenv = Object.fromEntries(readFileSync("../.env", "utf8").split("\n")
  .filter(l => l.includes("=")).map(l => { const i = l.indexOf("="); return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, "")]; }));

await cryptoWaitReady();
const api = await ApiPromise.create({ provider: new WsProvider("wss://testnet-rpc.polymesh.live"), noInitWarn: true });
const keyring = new Keyring({ type: "sr25519", ss58Format: 42 });
const issuer = keyring.addFromMnemonic(dotenv.SPIKE_ISSUER_MNEMONIC);
console.log("signer:", issuer.address);

const which = process.argv[3] ?? "enc";
const tx = which === "enc"
  ? api.tx.confidentialAssets.registerEncryptionKeys(env.ENC_PROOF)
  : api.tx.confidentialAssets.registerAccounts(env.ACCT_PROOF);
console.log(`submitting ${which === "enc" ? "registerEncryptionKeys" : "registerAccounts"}…`);

await new Promise((resolve, reject) => {
  tx.signAndSend(issuer, ({ status, dispatchError, events }) => {
    if (dispatchError) {
      if (dispatchError.isModule) {
        const d = api.registry.findMetaError(dispatchError.asModule);
        console.log(`  DISPATCH ERROR: ${d.section}.${d.name}`);
        console.log(`  docs: ${d.docs.join(" ")}`);
      } else {
        console.log("  DISPATCH ERROR:", dispatchError.toString());
      }
      resolve();
    } else if (status.isInBlock) {
      console.log(`  in block ${status.asInBlock.toHex().slice(0, 18)}…`);
      for (const { event } of events) {
        if (event.section === "confidentialAssets" || event.section === "system")
          console.log(`  event: ${event.section}.${event.method}`);
      }
      resolve();
    }
  }).catch(reject);
});
await api.disconnect();
