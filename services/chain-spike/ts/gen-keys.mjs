/**
 * SPIKE-0001 step 01a — mint three throwaway TESTNET signers.
 *
 * Mnemonics are written to .env (gitignored) and NEVER printed. These keys are
 * faucet-funded, used for this spike, and burned afterwards. The habit is the
 * point: a testnet key pattern that differs from the mainnet one is a pattern
 * nobody actually has.
 */
import { Keyring } from "@polkadot/keyring";
import { cryptoWaitReady, mnemonicGenerate, blake2AsHex } from "@polkadot/util-crypto";
import { readFileSync, writeFileSync, existsSync } from "node:fs";

await cryptoWaitReady();
const keyring = new Keyring({ type: "sr25519", ss58Format: 42 });

const ROLES = [
  ["SPIKE_ISSUER_MNEMONIC", "issuer"],
  ["SPIKE_INVESTOR_MNEMONIC", "investor"],
  ["SPIKE_PLATFORM_MNEMONIC", "platform"],
];

const ENV = "../.env";
let env = existsSync(ENV) ? readFileSync(ENV, "utf8") : readFileSync("../.env.example", "utf8");
const out = [];

for (const [key, role] of ROLES) {
  const mnemonic = mnemonicGenerate(12);
  const pair = keyring.addFromMnemonic(mnemonic);
  // Replace the (empty) value in .env, never echo the mnemonic.
  const re = new RegExp(`^${key}=.*$`, "m");
  env = re.test(env) ? env.replace(re, `${key}=${mnemonic}`) : `${env}\n${key}=${mnemonic}`;
  out.push({ role, address: pair.address, fingerprint: blake2AsHex(pair.publicKey, 64).slice(0, 10) });
}

writeFileSync(ENV, env, { mode: 0o600 });
console.log("wrote 3 mnemonics to services/chain-spike/.env (0600, gitignored)\n");
for (const r of out) console.log(`  ${r.role.padEnd(9)} ${r.address}   fp=${r.fingerprint}`);
console.log("\nmnemonics deliberately not printed. SS58 prefix 42.");
