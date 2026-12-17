// Encryption between the browser and the TV (the TV's side is Seal.kt), so cookies and stream
// addresses never cross the network in plain text.
//
// Pairing swaps P-384 public keys (ECDH); HKDF-SHA256 turns the shared secret into an AES-256 key.
// Every call after that is AES-GCM, with the token and endpoint as associated data.

export const SEALED_MIME = "application/x-tvstreamer-sealed";
const SALT = "TvStreamer";
const INFO = "seal v1 ";
const enc = new TextEncoder();
const dec = new TextDecoder();
const subtle = () => globalThis.crypto.subtle;

export const b64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes)));
export const unb64 = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

/** A new key pair for pairing, and its public key as base64 (uncompressed point, as the TV expects). */
export async function newKeyPair() {
  const pair = await subtle().generateKey({ name: "ECDH", namedCurve: "P-384" }, false, ["deriveBits"]);
  return { privateKey: pair.privateKey, publicKey: b64(await subtle().exportKey("raw", pair.publicKey)) };
}

/** The AES key (base64) both sides end up with, from our private key and the TV's public key. */
export async function deriveKey(privateKey, tvPublicKey, token) {
  const tv = await subtle().importKey("raw", unb64(tvPublicKey), { name: "ECDH", namedCurve: "P-384" }, false, []);
  const shared = await subtle().deriveBits({ name: "ECDH", public: tv }, privateKey, 384);
  return hkdf(new Uint8Array(shared), token);
}

/** HKDF-SHA256 of an ECDH secret, salted and labelled as on the TV. */
export async function hkdf(secret, token) {
  const ikm = await subtle().importKey("raw", secret, "HKDF", false, ["deriveBits"]);
  const bits = await subtle().deriveBits(
    { name: "HKDF", hash: "SHA-256", salt: enc.encode(SALT), info: enc.encode(INFO + token) }, ikm, 256);
  return b64(bits);
}

const aesKey = (key, use) => subtle().importKey("raw", unb64(key), "AES-GCM", false, [use]);
export const requestAad = (token, path) => `${token}\n${path}`;
export const replyAad = (token, path, iv) => `${token}\n${path}\nreply\n${iv}`;

/** Seals `message` (any JSON) for `aad`. Returns {iv, data}, both base64. */
export async function seal(key, message, aad, iv = globalThis.crypto.getRandomValues(new Uint8Array(12))) {
  const data = await subtle().encrypt(
    { name: "AES-GCM", iv, additionalData: enc.encode(aad) }, await aesKey(key, "encrypt"), enc.encode(JSON.stringify(message)));
  return { iv: b64(iv), data: b64(data) };
}

/** Opens {iv, data} sealed for `aad`; throws if it was changed or sealed for something else. */
export async function open(key, { iv, data }, aad) {
  const plain = await subtle().decrypt(
    { name: "AES-GCM", iv: unb64(iv), additionalData: enc.encode(aad) }, await aesKey(key, "decrypt"), unb64(data));
  return JSON.parse(dec.decode(plain));
}
