/**
 * VeriRoute Desk — Web Crypto ECDSA P-256 + SHA-256 Full Canonical Envelope Seal.
 *
 * Signs a canonical envelope containing ALL receipt header & payload fields:
 *   { schema, algorithm, key_id, signed_at_utc, public_key_thumbprint, payload }
 * where public_key_thumbprint is the SHA-256 hex digest of canonical { crv, kty, x, y }.
 *
 * Enforces strict canonical base64url round-trip verification for signature_b64u (64 bytes)
 * and public_key_jwk x/y coordinates (32 bytes each), and pins public_key_jwk strictly to
 * the exact 4 canonical keys ["crv", "kty", "x", "y"].
 *
 * Works identically in Browser and Node 22+ using standard globalThis.crypto.subtle
 * with zero external dependencies.
 */

export const RECEIPT_SCHEMA = "veriroute.advisory.receipt.v1";
export const RECEIPT_ALGORITHM = "ECDSA-P256-SHA256";
const CANONICAL_JWK_KEYS = "crv,kty,x,y";
const SHA256_PREF_RE = /^sha256:[0-9a-f]{64}$/;

export function canonicalJson(value) {
  if (value === undefined) {
    throw new TypeError("canonicalJson does not accept undefined values.");
  }
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(",")}]`;
  }
  const keys = Object.keys(value).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(",")}}`;
}

export async function sha256Hex(value) {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error("Web Crypto subtle API is unavailable.");
  }
  const text = typeof value === "string" ? value : canonicalJson(value);
  const bytes = new TextEncoder().encode(text);
  const hashBuffer = await subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hashBuffer), (b) => b.toString(16).padStart(2, "0")).join("");
}

function bytesToBase64Url(bytes) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  const b64 = typeof btoa === "function" ? btoa(binary) : Buffer.from(bytes).toString("base64");
  return b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlToBytes(b64u) {
  if (typeof b64u !== "string" || !/^[A-Za-z0-9_-]+$/.test(b64u)) {
    throw new Error("Invalid base64url encoding.");
  }
  const normalized = b64u.replace(/-/g, "+").replace(/_/g, "/");
  const pad = normalized.length % 4 === 0 ? "" : "=".repeat(4 - (normalized.length % 4));
  const full = normalized + pad;
  if (typeof atob === "function") {
    const binary = atob(full);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      out[i] = binary.charCodeAt(i);
    }
    return out;
  }
  return new Uint8Array(Buffer.from(full, "base64"));
}

/**
 * Decode base64url and enforce exact byte length AND bit-exact canonical round-trip.
 * Rejects non-canonical trailing unused bits (e.g. mutating trailing bits in 64-byte ECDSA sigs).
 */
export function decodeCanonicalBase64Url(b64u, expectedByteLength) {
  if (typeof b64u !== "string" || !/^[A-Za-z0-9_-]+$/.test(b64u)) {
    throw new Error("Non-canonical or malformed base64url string.");
  }
  const bytes = base64UrlToBytes(b64u);
  if (bytes.length !== expectedByteLength) {
    throw new Error(`Expected ${expectedByteLength} decoded bytes, received ${bytes.length}.`);
  }
  if (bytesToBase64Url(bytes) !== b64u) {
    throw new Error("Non-canonical base64url encoding (trailing bit mutation detected).");
  }
  return bytes;
}

/**
 * Validate strict 4-key canonical ECDSA P-256 public JWK: exact keys ["crv", "kty", "x", "y"]
 * with canonical 32-byte base64url x and y coordinates.
 */
export function validateStrictPublicJwk(jwk) {
  if (!jwk || typeof jwk !== "object" || Array.isArray(jwk)) {
    throw new Error("public_key_jwk must be a JSON object.");
  }
  const sortedKeys = Object.keys(jwk).sort().join(",");
  if (sortedKeys !== CANONICAL_JWK_KEYS) {
    throw new Error(
      `public_key_jwk must contain strictly [${CANONICAL_JWK_KEYS}] with no extra or missing keys (received [${sortedKeys}]).`,
    );
  }
  if (jwk.kty !== "EC" || jwk.crv !== "P-256") {
    throw new Error(`Unsupported JWK key type/curve (${jwk.kty}/${jwk.crv}); expected EC/P-256.`);
  }
  decodeCanonicalBase64Url(jwk.x, 32);
  decodeCanonicalBase64Url(jwk.y, 32);
}

/**
 * Compute RFC 7638 canonical SHA-256 thumbprint over strict 4-key EC P-256 public JWK.
 */
export async function computePublicKeyThumbprint(jwk) {
  validateStrictPublicJwk(jwk);
  return sha256Hex({
    crv: jwk.crv,
    kty: jwk.kty,
    x: jwk.x,
    y: jwk.y,
  });
}

/**
 * Construct the full canonical envelope authenticated by ECDSA P-256.
 */
export function buildCanonicalEnvelope({
  schema,
  algorithm,
  key_id,
  signed_at_utc,
  public_key_thumbprint,
  payload,
}) {
  return {
    schema,
    algorithm,
    key_id,
    signed_at_utc,
    public_key_thumbprint,
    payload,
  };
}

/**
 * Generate an ephemeral ECDSA P-256 signing keypair for the session.
 * Exports strictly the 4 canonical public JWK keys { crv, kty, x, y }.
 */
export async function generateAdvisoryKeyPair() {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error("Web Crypto subtle API is unavailable.");
  }
  const keyPair = await subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["sign", "verify"],
  );
  const publicJwk = await subtle.exportKey("jwk", keyPair.publicKey);
  const cleanPublicJwk = {
    crv: publicJwk.crv,
    kty: publicJwk.kty,
    x: publicJwk.x,
    y: publicJwk.y,
  };
  const thumbprint = await computePublicKeyThumbprint(cleanPublicJwk);
  return {
    privateKey: keyPair.privateKey,
    publicKey: keyPair.publicKey,
    publicJwk: cleanPublicJwk,
    publicKeyThumbprint: thumbprint,
    keyId: `kid:p256:${thumbprint.slice(0, 16)}`,
  };
}

/**
 * Sign a full canonical advisory envelope with ECDSA P-256 + SHA-256.
 */
export async function signAdvisoryReceipt(payload, keyBundle = null) {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error("Web Crypto subtle API is unavailable.");
  }
  const bundle = keyBundle || (await generateAdvisoryKeyPair());
  const publicJwk = {
    crv: bundle.publicJwk.crv,
    kty: bundle.publicJwk.kty,
    x: bundle.publicJwk.x,
    y: bundle.publicJwk.y,
  };
  const thumbprint = await computePublicKeyThumbprint(publicJwk);
  const keyId = bundle.keyId || `kid:p256:${thumbprint.slice(0, 16)}`;
  const signedAtUtc = new Date().toISOString();

  const envelope = buildCanonicalEnvelope({
    schema: RECEIPT_SCHEMA,
    algorithm: RECEIPT_ALGORITHM,
    key_id: keyId,
    signed_at_utc: signedAtUtc,
    public_key_thumbprint: thumbprint,
    payload: structuredClone(payload),
  });

  const canonicalEnvelope = canonicalJson(envelope);
  const envelopeDigestHex = await sha256Hex(canonicalEnvelope);
  const payloadDigestHex = await sha256Hex(envelope.payload);

  const envelopeBytes = new TextEncoder().encode(canonicalEnvelope);
  const signatureBuffer = await subtle.sign(
    { name: "ECDSA", hash: { name: "SHA-256" } },
    bundle.privateKey,
    envelopeBytes,
  );
  const signatureB64u = bytesToBase64Url(new Uint8Array(signatureBuffer));
  decodeCanonicalBase64Url(signatureB64u, 64);

  return {
    schema: envelope.schema,
    algorithm: envelope.algorithm,
    signed_at_utc: envelope.signed_at_utc,
    key_id: envelope.key_id,
    public_key_thumbprint: thumbprint,
    public_key_jwk: publicJwk,
    payload_digest: `sha256:${payloadDigestHex}`,
    envelope_digest: `sha256:${envelopeDigestHex}`,
    signature_b64u: signatureB64u,
    payload: envelope.payload,
  };
}

/**
 * Independently verify ALL receipt envelope fields, strict 4-key JWK structure,
 * canonical base64url round-trip for signature_b64u (64B) & JWK x/y (32B),
 * optional expected public key pinning, payload & envelope SHA-256 digests,
 * and ECDSA P-256 signature over the full canonical envelope.
 */
export async function verifyAdvisoryReceipt(receipt, expectedPublicKeyJwk = null) {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error("Web Crypto subtle API is unavailable.");
  }
  if (!receipt || typeof receipt !== "object" || Array.isArray(receipt)) {
    return {
      valid: false,
      digest_valid: false,
      signature_valid: false,
      envelope_valid: false,
      reason: "Receipt must be a non-null JSON object.",
    };
  }

  if (receipt.schema !== RECEIPT_SCHEMA) {
    return {
      valid: false,
      digest_valid: false,
      signature_valid: false,
      envelope_valid: false,
      reason: `TAMPER DETECTED: Unsupported or modified receipt schema "${receipt.schema}".`,
    };
  }
  if (receipt.algorithm !== RECEIPT_ALGORITHM) {
    return {
      valid: false,
      digest_valid: false,
      signature_valid: false,
      envelope_valid: false,
      reason: `TAMPER DETECTED: Unsupported or modified signature algorithm "${receipt.algorithm}".`,
    };
  }
  if (typeof receipt.signed_at_utc !== "string" || !Number.isFinite(Date.parse(receipt.signed_at_utc))) {
    return {
      valid: false,
      digest_valid: false,
      signature_valid: false,
      envelope_valid: false,
      reason: "TAMPER DETECTED: Missing or invalid signed_at_utc timestamp.",
    };
  }
  if (typeof receipt.key_id !== "string" || !receipt.key_id.startsWith("kid:p256:")) {
    return {
      valid: false,
      digest_valid: false,
      signature_valid: false,
      envelope_valid: false,
      reason: "TAMPER DETECTED: Missing or malformed key_id.",
    };
  }
  if (typeof receipt.public_key_thumbprint !== "string" || !/^[0-9a-f]{64}$/.test(receipt.public_key_thumbprint)) {
    return {
      valid: false,
      digest_valid: false,
      signature_valid: false,
      envelope_valid: false,
      reason: "TAMPER DETECTED: Missing or malformed public_key_thumbprint.",
    };
  }
  if (typeof receipt.payload_digest !== "string" || !SHA256_PREF_RE.test(receipt.payload_digest)) {
    return {
      valid: false,
      digest_valid: false,
      signature_valid: false,
      envelope_valid: false,
      reason: "TAMPER DETECTED: Missing or malformed payload_digest.",
    };
  }
  if (typeof receipt.envelope_digest !== "string" || !SHA256_PREF_RE.test(receipt.envelope_digest)) {
    return {
      valid: false,
      digest_valid: false,
      signature_valid: false,
      envelope_valid: false,
      reason: "TAMPER DETECTED: Missing or malformed envelope_digest.",
    };
  }
  if (!receipt.payload || typeof receipt.payload !== "object" || Array.isArray(receipt.payload)) {
    return {
      valid: false,
      digest_valid: false,
      signature_valid: false,
      envelope_valid: false,
      reason: "TAMPER DETECTED: Missing receipt payload object.",
    };
  }

  // Enforce strict 4-key JWK structure and canonical 32-byte base64url x/y BEFORE crypto import.
  try {
    validateStrictPublicJwk(receipt.public_key_jwk);
  } catch (error) {
    return {
      valid: false,
      digest_valid: false,
      signature_valid: false,
      envelope_valid: false,
      reason: `TAMPER DETECTED: ${error.message}`,
    };
  }

  // Enforce canonical 64-byte base64url round-trip on signature_b64u BEFORE subtle.verify().
  let signatureBytes;
  try {
    signatureBytes = decodeCanonicalBase64Url(receipt.signature_b64u, 64);
  } catch (error) {
    return {
      valid: false,
      digest_valid: true,
      signature_valid: false,
      envelope_valid: true,
      reason: `TAMPER DETECTED: signature_b64u failed canonical 64-byte base64url check (${error.message}).`,
    };
  }

  try {
    const computedThumbprint = await computePublicKeyThumbprint(receipt.public_key_jwk);
    const thumbprintValid = computedThumbprint === receipt.public_key_thumbprint;
    const keyIdValid = receipt.key_id === `kid:p256:${computedThumbprint.slice(0, 16)}`;

    let expectedKeyValid = true;
    if (expectedPublicKeyJwk) {
      const expectedThumbprint = await computePublicKeyThumbprint(expectedPublicKeyJwk);
      expectedKeyValid = computedThumbprint === expectedThumbprint;
    }

    const computedPayloadDigest = `sha256:${await sha256Hex(receipt.payload)}`;
    const payloadDigestValid = computedPayloadDigest === receipt.payload_digest;

    const envelope = buildCanonicalEnvelope({
      schema: receipt.schema,
      algorithm: receipt.algorithm,
      key_id: receipt.key_id,
      signed_at_utc: receipt.signed_at_utc,
      public_key_thumbprint: receipt.public_key_thumbprint,
      payload: receipt.payload,
    });
    const canonicalEnvelope = canonicalJson(envelope);
    const computedEnvelopeDigest = `sha256:${await sha256Hex(canonicalEnvelope)}`;
    const envelopeDigestValid = computedEnvelopeDigest === receipt.envelope_digest;

    const importedKey = await subtle.importKey(
      "jwk",
      { ...receipt.public_key_jwk, ext: true },
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["verify"],
    );
    const envelopeBytes = new TextEncoder().encode(canonicalEnvelope);
    const signatureValid = await subtle.verify(
      { name: "ECDSA", hash: { name: "SHA-256" } },
      importedKey,
      signatureBytes,
      envelopeBytes,
    );

    const envelopeValid = Boolean(thumbprintValid && keyIdValid && envelopeDigestValid && expectedKeyValid);
    const digestValid = Boolean(payloadDigestValid && envelopeDigestValid && thumbprintValid && keyIdValid);
    const valid = Boolean(digestValid && signatureValid && expectedKeyValid);

    let reason =
      "Verified: Full canonical envelope SHA-256, strict 4-key JWK thumbprint, and canonical ECDSA P-256 signature all match.";
    if (!expectedKeyValid) {
      reason = "TAMPER DETECTED: Receipt public_key_jwk does not match expected trusted public key.";
    } else if (!thumbprintValid || !keyIdValid) {
      reason = "TAMPER DETECTED: public_key_jwk, public_key_thumbprint, or key_id mismatch.";
    } else if (!envelopeDigestValid && !signatureValid) {
      reason = "TAMPER DETECTED: Canonical envelope SHA-256 digest mismatch and ECDSA P-256 signature failed.";
    } else if (!payloadDigestValid) {
      reason = "TAMPER DETECTED: payload_digest does not match canonical payload SHA-256.";
    } else if (!envelopeDigestValid) {
      reason = "TAMPER DETECTED: envelope_digest does not match canonical envelope SHA-256.";
    } else if (!signatureValid) {
      reason = "TAMPER DETECTED: ECDSA P-256 signature failed verification against full canonical envelope.";
    }

    return {
      valid,
      digest_valid: digestValid,
      envelope_valid: envelopeValid,
      payload_digest_valid: payloadDigestValid,
      envelope_digest_valid: envelopeDigestValid,
      thumbprint_valid: thumbprintValid,
      key_id_valid: keyIdValid,
      expected_key_valid: expectedKeyValid,
      signature_valid: signatureValid,
      key_id: receipt.key_id,
      expected_digest: receipt.payload_digest,
      computed_digest: computedPayloadDigest,
      expected_envelope_digest: receipt.envelope_digest,
      computed_envelope_digest: computedEnvelopeDigest,
      computed_thumbprint: computedThumbprint,
      reason,
    };
  } catch (error) {
    return {
      valid: false,
      digest_valid: false,
      signature_valid: false,
      envelope_valid: false,
      reason: `Verification error: ${error.message}`,
    };
  }
}
