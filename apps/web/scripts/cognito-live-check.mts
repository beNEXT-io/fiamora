/**
 * Drives ONE REAL sign-in against the configured Cognito pool, end to end.
 *
 * This exists because `pnpm test` deliberately never touches AWS, so nothing in
 * any gate can tell you the pool is right — a wrong client secret, a missing
 * auth flow, or a pool without EMAIL_OTP all present identically as "that code
 * is not valid".
 *
 * It has already earned its place. Running it is what revealed that Cognito
 * sends EIGHT-digit codes while the form demanded six, so every real sign-in
 * was refused by our own validation. 204 tests were green at the time.
 *
 *   AWS_PROFILE=fiamora npx tsx scripts/cognito-live-check.mts you@example.com
 *   AWS_PROFILE=fiamora npx tsx scripts/cognito-live-check.mts you@example.com 12345678
 *
 * Reads .env like the app does. Not part of any gate: it sends a real email and
 * needs a human to read it. Cognito's challenge expires in about three minutes.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { createCognitoProvider } from "../src/auth/providers/cognito";

const provider = createCognitoProvider();
const [email, code] = process.argv.slice(2);
const file = "/tmp/fiamora-live-continuation.txt";

if (!code) {
  const { continuation } = await provider.startSignIn({ email: email as string });
  writeFileSync(file, continuation, { mode: 0o600 });
  console.log(`code sent to ${email}. Now run:\n  npx tsx scripts/cognito-live-check.mts ${email} <code>`);
} else {
  const identity = await provider.completeSignIn({
    email: email as string,
    code,
    continuation: readFileSync(file, "utf8"),
  });
  console.log("VERIFIED IDENTITY:", JSON.stringify(identity, null, 2));
}
