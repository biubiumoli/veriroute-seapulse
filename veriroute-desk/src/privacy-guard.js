/**
 * VeriRoute Desk — Deny-by-Default sly_data Privacy Firewall.
 *
 * Strictly isolates confidential shipper data & credentials in browser-local memory.
 * Zero confidential fields may cross to external peer origins (e.g. SeaPulse Marine Oracle)
 * or leak into LLM prompts, traces, or signed public receipts.
 */

export const PRIVATE_SLY_KEYS = Object.freeze([
  "shipper_account_id",
  "cargo_invoice_usd",
  "insurance_policy_ref",
  "contact_email",
  "api_key",
]);

const HARD_BLOCKED_KEYS = new Set(["api_key", "authorization", "token", "secret", "password"]);

const SENSITIVE_KEY_PATTERN =
  /^(shipper_account_id|cargo_invoice_usd|insurance_policy_ref|contact_email|api_key)$|api[_-]?key|secret|password|authorization|bearer|invoice|policy_ref|account_id|(?:api[_-]?)?token|private_key/i;

const SECRET_STRING_PATTERNS = [
  /\b(?:sk|sk-proj|sk-or|sk-ant|otk|otk_v1|otk_v1_eu)-[A-Za-z0-9_\-]{8,}\b/g,
  /\botk_[A-Za-z0-9_\-]{8,}\b/g,
  /\bAIza[0-9A-Za-z\-_]{20,}\b/g,
  /\bAQ\.[A-Za-z0-9_\-]{12,}\b/g,
  /\bgsk_[A-Za-z0-9_\-]{12,}\b/g,
  /\bBearer\s+[A-Za-z0-9\-._~+/]+=*\b/gi,
];

export const DEFAULT_SLY_DATA = Object.freeze({
  shipper_account_id: "ACCT-VR-90482-BIO",
  cargo_invoice_usd: 4850000,
  insurance_policy_ref: "MAR-POL-2027-88412",
  contact_email: "ops@veriroute.example",
  api_key: "",
});

/**
 * Filter confidential sly_data strictly by an explicit allowlist before crossing an origin boundary.
 * Deny-by-default: empty allowlist -> empty outbound object. Wildcards ("*") are never expanded.
 */
export function filterOutboundSlyData(slyData, allowOutboundFields = []) {
  const source = slyData && typeof slyData === "object" ? slyData : {};
  const allowSet = new Set(
    Array.isArray(allowOutboundFields)
      ? allowOutboundFields.filter((k) => typeof k === "string" && k !== "*" && !HARD_BLOCKED_KEYS.has(k.toLowerCase()))
      : [],
  );

  const outbound = {};
  const allowedFields = [];
  const blockedFields = [];

  for (const key of Object.keys(source)) {
    const val = source[key];
    if (allowSet.has(key) && val !== undefined && val !== null) {
      outbound[key] = val;
      allowedFields.push(key);
    } else {
      blockedFields.push(key);
    }
  }

  return {
    outbound,
    allowed_fields: allowedFields,
    blocked_fields: blockedFields,
    policy: "deny-by-default",
    leaked_count: 0,
  };
}

/**
 * Deep-clone any trace, prompt, or log structure and redact sensitive keys and raw secret strings.
 */
export function redactSecretsFromTrace(value, secretValues = []) {
  const literals = Array.isArray(secretValues)
    ? secretValues
        .filter((v) => v !== null && v !== undefined && String(v).trim().length >= 4)
        .map((v) => String(v))
    : [];

  function scrubString(str) {
    let out = str;
    for (const pattern of SECRET_STRING_PATTERNS) {
      out = out.replace(pattern, "[REDACTED:credential]");
    }
    for (const secret of literals) {
      if (out.includes(secret)) {
        out = out.split(secret).join("[REDACTED:sly_data]");
      }
    }
    return out;
  }

  function walk(node, keyName = "") {
    if (keyName && SENSITIVE_KEY_PATTERN.test(keyName)) {
      return "[REDACTED:sly_data]";
    }
    if (typeof node === "string") {
      return scrubString(node);
    }
    if (node === null || typeof node !== "object") {
      return node;
    }
    if (Array.isArray(node)) {
      return node.map((item) => walk(item, ""));
    }
    const result = {};
    for (const [k, v] of Object.entries(node)) {
      result[k] = walk(v, k);
    }
    return result;
  }

  return walk(value, "");
}

/**
 * Stateful browser-local confidential vault with immutable audit trail.
 */
export class SlyDataVault {
  constructor(initial = DEFAULT_SLY_DATA) {
    this._store = { ...DEFAULT_SLY_DATA, ...(initial || {}) };
    this._auditTrail = [];
  }

  setField(key, value) {
    if (!PRIVATE_SLY_KEYS.includes(key)) {
      return { ok: false, field: key, reason: `Unsupported confidential sly_data key "${key}".` };
    }
    this._store[key] = value;
    return { ok: true, key };
  }

  /**
   * Returns metadata only (keys + masked summaries) safe for local UI inspection without leaking raw secrets.
   * Accepts an optional boolean `runtimeByokActive` reflecting whether the official BYOK runtime holds a key
   * in browser storage/memory (NEVER reads or copies the raw secret value).
   */
  getMaskedSummary({ runtimeByokActive = false } = {}) {
    const account = String(this._store.shipper_account_id || "");
    const invoice = Number(this._store.cargo_invoice_usd || 0);
    const policy = String(this._store.insurance_policy_ref || "");
    const email = String(this._store.contact_email || "");
    const hasKey = Boolean(String(this._store.api_key || "").trim());
    return {
      shipper_account_id: account ? `${account.slice(0, 7)}••••${account.slice(-3)}` : "unset",
      cargo_invoice_usd: invoice ? `$${(invoice / 1_000_000).toFixed(2)}M (local-only)` : "unset",
      insurance_policy_ref: policy ? `${policy.slice(0, 8)}••••${policy.slice(-3)}` : "unset",
      contact_email: email
        ? email.includes("@")
          ? `${email.slice(0, 3)}•••@${email.split("@")[1]}`
          : `${email.slice(0, 3)}••• (local mailbox)`
        : "unset",
      api_key: runtimeByokActive
        ? "Active in BYOK Runtime (router-only · blocked from peers)"
        : hasKey
          ? "in-memory only (blocked from peers & traces)"
          : "none (Zero-Key Walkthrough · configure in ⚙ AI model settings)",
    };
  }

  /**
   * Prepare an outbound peer call, enforcing deny-by-default sly_data isolation and recording an audit event.
   */
  preparePeerCall(targetOrigin, actionName, allowOutboundFields = [], status = "pending_consent") {
    const filtered = filterOutboundSlyData(this._store, allowOutboundFields);
    const confidentialBytes =
      filtered.allowed_fields.length === 0 ? 0 : JSON.stringify(filtered.outbound).length;
    const event = {
      timestamp_utc: new Date().toISOString(),
      target_origin: targetOrigin,
      action: actionName,
      status,
      policy: filtered.policy,
      allowed_fields: filtered.allowed_fields,
      blocked_fields: filtered.blocked_fields,
      confidential_bytes: confidentialBytes,
      outbound_sly_bytes: confidentialBytes,
    };
    this._auditTrail.unshift(event);
    if (this._auditTrail.length > 25) this._auditTrail.pop();
    return { ...filtered, audit_event: event };
  }

  /**
   * Update the outcome status ("sent", "declined", "stale_discarded") of a recorded peer audit event.
   */
  setAuditEventStatus(eventRef, nextStatus) {
    if (!eventRef || typeof nextStatus !== "string") return;
    eventRef.status = nextStatus;
  }

  redact(traceObj) {
    const secrets = Object.values(this._store).filter((v) => v !== "" && v !== null && v !== undefined);
    return redactSecretsFromTrace(traceObj, secrets);
  }

  getAuditTrail() {
    return structuredClone(this._auditTrail);
  }
}
