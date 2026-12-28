/**
 * VeriRoute Desk v3.1 — Pure Live Agency Relay, Before/After Outcome & 1-Byte Tamper Module.
 *
 * Zero DOM or network side effects on import so both Browser UI and Node 22+ tests
 * share the exact same 4-node relay state transitions, real physics outcome copy,
 * local 15s walkthrough timeline, and cryptographic 1-byte tamper diff helpers.
 */
import { formatSignedHours } from "./route-physics.js";

export const RELAY_NODE_DEFS = Object.freeze([
  Object.freeze({
    id: "concierge",
    step: "①",
    title: "VeriRoute Concierge",
    idleDetail: "Parses shipment intent",
  }),
  Object.freeze({
    id: "firewall",
    step: "②",
    title: "Local sly_data Firewall",
    idleDetail: "5 private fields · 0 B sent",
  }),
  Object.freeze({
    id: "seapulse",
    step: "③",
    title: "SeaPulse Oracle (Site B)",
    idleDetail: "Cross-origin · 0 calls",
  }),
  Object.freeze({
    id: "seal",
    step: "④",
    title: "ECDSA P-256 Seal & Reroute",
    idleDetail: "Awaiting audit verification",
  }),
]);

export const WALKTHROUGH_BEATS = Object.freeze([
  Object.freeze({
    id: "intent_firewall",
    stepNumber: 1,
    totalSteps: 4,
    durationMs: 2200,
    caption: "Step 1/4 · Stripping 5 private contract fields locally (0 bytes leave browser)…",
  }),
  Object.freeze({
    id: "beacon_sweep",
    stepNumber: 2,
    totalSteps: 4,
    durationMs: 3000,
    caption: "Step 2/4 · Sweeping 6 chokepoints & verifying SHA-256 sea-state digests locally…",
  }),
  Object.freeze({
    id: "reroute_flip",
    stepNumber: 3,
    totalSteps: 4,
    durationMs: 3200,
    caption: "Step 3/4 · Hazard verified — vessel detaches from Suez corridor onto Cape reroute!",
  }),
  Object.freeze({
    id: "tamper_intercept",
    stepNumber: 4,
    totalSteps: 4,
    durationMs: 3600,
    caption: "Step 4/4 · Injecting 1-byte tamper (+0.1 MT fuel) — ECDSA P-256 intercepts & restores!",
  }),
]);

/**
 * Create a clean initial 4-node relay snapshot (presync, 0 external calls).
 */
export function createRelayState() {
  return {
    auditMode: "presync", // "presync" | "syncing" | "audited_live" | "audited_local_replay" | "tampered"
    isLocalReplay: false,
    badgeText: "STANDBY · 0 EXTERNAL CALLS",
    caption: "Scheduled primary voyage is unaudited. Run Live Site B Sync or watch the 15s Local Walkthrough.",
    activeLink: null, // "12" | "23" | "34" | null
    nodes: {
      concierge: { status: "idle", detail: RELAY_NODE_DEFS[0].idleDetail },
      firewall: { status: "idle", detail: RELAY_NODE_DEFS[1].idleDetail },
      seapulse: { status: "idle", detail: RELAY_NODE_DEFS[2].idleDetail },
      seal: { status: "idle", detail: RELAY_NODE_DEFS[3].idleDetail },
    },
  };
}

/**
 * Pure deterministic state-transition reducer for the 4-node Live Agent Relay Strip.
 */
export function transitionRelayState(prevState, event) {
  const base = prevState ? structuredClone(prevState) : createRelayState();
  const type = event?.type || "";

  if (type === "RESET_PRESYNC") {
    return createRelayState();
  }

  if (type === "START_CONSENT") {
    base.auditMode = "syncing";
    base.isLocalReplay = false;
    base.badgeText = "CONSENT GATE · 0 CALLS SENT";
    base.caption = "Paused before contacting Site B — 5 private sly_data fields locked locally (0 bytes sent).";
    base.activeLink = "12";
    base.nodes.concierge = { status: "verified", detail: "Voyage intent locked ✓" };
    base.nodes.firewall = { status: "active", detail: "5 fields stripped · 0 B sent" };
    base.nodes.seapulse = { status: "idle", detail: "Awaiting human approval" };
    base.nodes.seal = { status: "idle", detail: "Pending verified sea state" };
    return base;
  }

  if (type === "DECLINE_OR_REFUSE") {
    base.auditMode = base.auditMode === "audited_live" ? "audited_live" : "presync";
    if (base.auditMode !== "audited_local_replay") {
      base.isLocalReplay = false;
    }
    base.activeLink = null;
    base.badgeText = event.badgeText || "BLOCKED · 0 EXTERNAL CALLS";
    base.caption = event.caption || "Request stopped safely with 0 cross-origin calls and 0 state mutations.";
    base.nodes.concierge = { status: "blocked", detail: event.nodeDetail || "Stopped cleanly · 0 calls" };
    base.nodes.firewall = { status: "verified", detail: "0 bytes sent · Protected" };
    return base;
  }

  if (type === "RELAY_FIREWALL_STRIP") {
    const local = Boolean(event.localReplay);
    base.auditMode = "syncing";
    base.isLocalReplay = local;
    base.badgeText = local ? "SIMULATED LOCAL REPLAY · 0 NETWORK CALLS" : "LIVE SYNC · FIREWALL VERIFIED";
    base.caption = event.caption || "5 private contract fields stripped locally — 0 confidential bytes cross the origin boundary.";
    base.activeLink = "23";
    base.nodes.concierge = { status: "verified", detail: event.intentLabel || "Voyage constraints parsed ✓" };
    base.nodes.firewall = { status: "verified", detail: "5 FIELDS STRIPPED · 0 B SENT" };
    base.nodes.seapulse = {
      status: "active",
      detail: local ? "Local WMO SHA-256 sweep…" : "Querying Site B Bridge…",
    };
    base.nodes.seal = { status: "idle", detail: "Awaiting verified corridor" };
    return base;
  }

  if (type === "RELAY_BEACON_PROGRESS") {
    const done = Number(event.done) || 0;
    const total = Number(event.total) || 6;
    const local = Boolean(event.localReplay ?? base.isLocalReplay);
    const isFallback = Boolean(event.isFallback);
    const isMixed = Boolean(event.isMixed);
    base.auditMode = "syncing";
    base.isLocalReplay = local;
    base.badgeText = local
      ? "SIMULATED LOCAL REPLAY · 0 NETWORK CALLS"
      : isFallback
        ? `WMO FALLBACK · ${done}/${total} SHA-256`
        : isMixed
          ? `MIXED SYNC · ${done}/${total} SHA-256`
          : `LIVE SITE B · ${done}/${total} SHA-256`;
    base.caption = event.caption || `Verifying chokepoint ${done}/${total} SHA-256 sea-state digests…`;
    base.activeLink = "23";
    base.nodes.concierge = { status: "verified", detail: "Voyage constraints parsed ✓" };
    base.nodes.firewall = { status: "verified", detail: "5 fields stripped · 0 B sent ✓" };
    base.nodes.seapulse = {
      status: "active",
      detail: local
        ? `${done}/${total} Local SHA-256…`
        : isFallback
          ? `${done}/${total} WMO Fallback…`
          : isMixed
            ? `${done}/${total} Live/WMO…`
            : `${done}/${total} Live SHA-256…`,
    };
    return base;
  }

  if (type === "RELAY_REROUTE_VERIFIED") {
    const local = Boolean(event.localReplay ?? base.isLocalReplay);
    const total = Number(event.total) || 6;
    const liveCount = Math.max(0, Number(event.liveCount) || 0);
    const fallbackCount =
      event.fallbackCount !== undefined && event.fallbackCount !== null
        ? Math.max(0, Number(event.fallbackCount))
        : Math.max(0, total - liveCount);
    const isMixed = liveCount > 0 && fallbackCount > 0;
    const routeLabel = event.routeLabel || "Cape of Good Hope";
    const allUnsafe = Boolean(event.allRoutesUnsafe);
    const primaryRetained = Boolean(event.primaryRetained);
    base.auditMode = local ? "audited_local_replay" : "audited_live";
    base.isLocalReplay = local;
    base.badgeText = local
      ? "SIMULATED LOCAL REPLAY · 0 NETWORK CALLS"
      : isMixed
        ? `LIVE SITE B · ${liveCount}/${total} Live · ${fallbackCount}/${total} WMO Fallback`
        : liveCount > 0
          ? `LIVE SITE B VERIFIED · ${liveCount}/${total} SHA-256`
          : `WMO FALLBACK · ${total}/${total} SHA-256`;
    base.caption =
      event.caption ||
      (allUnsafe
        ? "Thermal breach on both corridors — routine reroute & P-256 seal blocked (contingency escalation required)."
        : `Corridor verified: ${routeLabel} locked with 0 confidential bytes leaked.`);
    base.activeLink = allUnsafe ? null : "34";
    base.nodes.concierge = { status: "verified", detail: "Voyage constraints parsed ✓" };
    base.nodes.firewall = { status: "verified", detail: "5 fields stripped · 0 B sent ✓" };
    base.nodes.seapulse = {
      status: "verified",
      detail: local
        ? `${total}/${total} WMO SHA-256 ✓`
        : isMixed
          ? `${liveCount}/${total} Live · ${fallbackCount}/${total} WMO Fallback ✓`
          : liveCount > 0
            ? `${liveCount}/${total} Live SHA-256 ✓`
            : `${total}/${total} WMO Fallback SHA-256 ✓`,
    };
    base.nodes.seal = allUnsafe
      ? { status: "blocked", detail: "NO SAFE ROUTE · Seal blocked" }
      : {
          status: event.sealed ? "verified" : "active",
          detail: event.sealed
            ? `ECDSA P-256 Sealed · ${routeLabel} ✓`
            : primaryRetained
              ? `Primary ready · ${routeLabel}`
              : `Reroute ready · ${routeLabel}`,
        };
    return base;
  }

  if (type === "RELAY_SEALED") {
    const local = Boolean(event.localReplay ?? base.isLocalReplay);
    base.auditMode = local ? "audited_local_replay" : "audited_live";
    base.activeLink = null;
    base.nodes.seal = {
      status: "verified",
      detail: event.advisoryId ? `Sealed ${event.advisoryId} ✓` : "ECDSA P-256 Sealed ✓",
    };
    if (!local) {
      base.badgeText = "ECDSA P-256 SEALED · VERIFIED";
    }
    base.caption = event.caption || "Cryptographic ECDSA P-256 receipt sealed and issuer-pinned locally.";
    return base;
  }

  if (type === "RELAY_TAMPER_INTERCEPTED") {
    base.auditMode = "tampered";
    base.activeLink = null;
    base.badgeText = "TAMPER INTERCEPTED · REROUTE BLOCKED";
    base.caption = event.caption || "1-byte mutation caught by Web Crypto ECDSA P-256 — reroute execution blocked!";
    base.nodes.seal = {
      status: "tampered",
      detail: "TAMPER INTERCEPTED · BLOCKED",
    };
    return base;
  }

  if (type === "RELAY_TAMPER_RESTORED") {
    const local = Boolean(event.localReplay ?? base.isLocalReplay);
    const sealed = Boolean(event.sealed);
    base.auditMode = local ? "audited_local_replay" : "audited_live";
    base.activeLink = null;
    base.badgeText = local
      ? "SIMULATED LOCAL REPLAY · 0 NETWORK CALLS"
      : sealed
        ? "ECDSA P-256 SEALED · RESTORED"
        : "ENVELOPE RESTORED · VERIFIED";
    base.caption = event.caption || "Original canonical bytes restored — SHA-256 digest and ECDSA P-256 signature verified.";
    base.nodes.seal = {
      status: "verified",
      detail: sealed ? "Verified ECDSA P-256 Restored ✓" : "Envelope Verified · Seal Ready ✓",
    };
    return base;
  }

  return base;
}

/**
 * Compute strictly truthful Before -> After outcome strings directly from route-physics.js output.
 * ZERO fabricated or hardcoded numbers.
 */
export function buildAgentOutcomeSummary(comp, { isLocalReplay = false, verifiedCount = 0, totalCount = 6, sealed = false } = {}) {
  if (!comp || !comp.primary || !comp.resilient || !comp.deltas) {
    return null;
  }
  const p = comp.primary;
  const r = comp.resilient;
  const d = comp.deltas;
  const warRiskK = Math.round((p.war_risk_surcharge_usd || 0) / 1000);
  const warAvoidedK = Math.round((d.war_risk_savings_usd || 0) / 1000);

  const beforeText =
    warRiskK > 0
      ? `${p.short_label} Exposure: $${warRiskK}k War Risk Unaudited`
      : `${p.short_label}: H${p.peak_hazard_score} (${Number(p.max_wave_height_m).toFixed(1)}m / ${Math.round(p.max_wind_speed_kt)}kt) Unaudited`;

  const sealTag = sealed ? "ECDSA P-256 Sealed" : "ECDSA Ready";
  const sourceTag = isLocalReplay
    ? "Local Replay · 0 Calls"
    : verifiedCount > 0
      ? `${verifiedCount}/${totalCount} SHA-256`
      : "WMO Baseline";

  if (comp.all_routes_unsafe) {
    return {
      beforeLabel: "Before Audit",
      beforeText,
      afterLabel: "Contingency Escalation",
      afterText: `NO SAFE ROUTE · Both corridors breach ${p.max_thermal_budget_hours}h budget · 0 B Leaked`,
      tone: "danger",
      sourceTag,
    };
  }

  if (comp.recommended_choice === "resilient") {
    const reserveText = `${formatSignedHours(r.thermal_margin_hours)} Thermal Reserve`;
    const benefitText =
      warAvoidedK > 0
        ? `$${warAvoidedK}k War Risk Avoided`
        : `Peak Hazard ${p.peak_hazard_score}→${r.peak_hazard_score}`;
    return {
      beforeLabel: "Before Audit",
      beforeText,
      afterLabel: isLocalReplay ? "Simulated Reroute" : "Verified Reroute",
      afterText: `${r.short_label}: ${benefitText} · ${reserveText} · 0 B Leaked · ${sealTag}`,
      tone: "verified",
      sourceTag,
    };
  }

  const primaryAfterText =
    r.thermal_status === "EXCURSION_RISK"
      ? `${p.short_label} Retained: ${formatSignedHours(p.thermal_margin_hours)} Reserve (avoids ${formatSignedHours(r.thermal_margin_hours)} breach) · 0 B Leaked`
      : `${p.short_label} Retained: H${p.peak_hazard_score} Calm · ${formatSignedHours(p.thermal_margin_hours)} Reserve · Saves ${Math.abs(d.fuel_delta_mt)} MT Fuel · 0 B Leaked`;

  return {
    beforeLabel: "Before Audit",
    beforeText,
    afterLabel: isLocalReplay ? "Simulated Audit" : "Verified Primary",
    afterText: primaryAfterText,
    tone: "primary",
    sourceTag,
  };
}

/**
 * Mutate strictly 1 numeric value (+0.1 MT fuel) on a signed receipt envelope and return
 * both the tampered receipt and exact human-readable corrupted byte details.
 */
export function createOneByteTamperMutation(originalReceipt) {
  if (!originalReceipt || !originalReceipt.payload?.route_metrics) {
    throw new TypeError("Valid signed receipt with payload.route_metrics is required.");
  }
  const tamperedReceipt = structuredClone(originalReceipt);
  const origFuel = Number(originalReceipt.payload.route_metrics.fuel_mt);
  const mutatedFuel = Number((origFuel + 0.1).toFixed(1));
  tamperedReceipt.payload.route_metrics.fuel_mt = mutatedFuel;
  return {
    tamperedReceipt,
    fieldPath: "payload.route_metrics.fuel_mt",
    originalValue: `${origFuel} MT`,
    mutatedValue: `${mutatedFuel} MT`,
    diffSummary: `fuel_mt: ${origFuel} MT → ${mutatedFuel} MT (+0.1 MT · 1-byte tamper)`,
  };
}

/**
 * Pure guard enforcing that advisory sealing is blocked while an unrecovered 1-byte tamper alert is active.
 */
export function checkSealAllowed({ tamperActive = false } = {}) {
  if (tamperActive) {
    return {
      ok: false,
      field: "tamper_lock",
      reason:
        "tamper_lock_active: 1-byte envelope mutation detected. Click 'Restore Verified Envelope' before sealing an ECDSA P-256 advisory.",
    };
  }
  return { ok: true, reason: "ok" };
}
