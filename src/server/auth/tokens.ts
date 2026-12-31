import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import type { Tokens } from "../hevy/client";

function key() {
  const value = Buffer.from(process.env.HEVY_TOKEN_KEY ?? "", "base64");
  if (value.length !== 32) throw new Error("Expected a 32-byte Hevy token key");
  return value;
}

function seal(value: string, context: string) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), nonce);
  cipher.setAAD(Buffer.from(context));
  const data = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return Buffer.concat([nonce, cipher.getAuthTag(), data]).toString("base64");
}

export function unseal(value: string, context: string) {
  const data = Buffer.from(value, "base64");
  const cipher = createDecipheriv("aes-256-gcm", key(), data.subarray(0, 12), { authTagLength: 16 });
  cipher.setAAD(Buffer.from(context));
  cipher.setAuthTag(data.subarray(12, 28));
  return Buffer.concat([cipher.update(data.subarray(28)), cipher.final()]).toString("utf8");
}

export function encrypted(tokens: Tokens) {
  return {
    accessTokenEncrypted: seal(tokens.access_token, "access:" + tokens.user_id),
    refreshTokenEncrypted: seal(tokens.refresh_token, "refresh:" + tokens.user_id),
    expiresAt: new Date(Date.now() + tokens.expires_in * 1000),
    refreshFailedAt: null,
    refreshRetryAt: null,
    refreshFailures: 0,
  };
}
