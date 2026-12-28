/**
 * VeriRoute Desk — Page Controller & Shared App.page State.
 *
 * Safe to import in Node 22+ with zero DOM side effects on import.
 * Coordinates deterministic route physics, deny-by-default sly_data privacy firewall,
 * monotonic state_version checks, concurrent issuance mutex, telemetry version
 * invalidation, and full canonical-envelope ECDSA P-256 cryptographic advisory receipts.
 */
import {
  CARGO_PROFILES,
  CARGO_PROFILE_IDS,
  FALLBACK_CHOKEPOINT_BASELINES,
  TRADE_LANES,
  TRADE_LANE_IDS,
  VLSFO_PRICE_USD_PER_MT,
  buildCorridorRationale,
  compareCorridorOptions,
  formatSignedHours,
} from "./src/route-physics.js";
import { PRIVATE_SLY_KEYS, SlyDataVault } from "./src/privacy-guard.js";
import {
  generateAdvisoryKeyPair,
  sha256Hex,
  signAdvisoryReceipt,
  verifyAdvisoryReceipt,
} from "./src/crypto-receipt.js";

export const INITIAL_SHIPMENTS = Object.freeze([
  Object.freeze({
    shipment_id: "VR-BIO-2027-01",
    vessel_name: "MV Nordic Horizon",
    lane_id: "shanghai_rotterdam",
    cargo_profile: "biologics_2c_8c",
    cargo_label: "Monoclonal Antibody Cold-Chain Lot (2°C–8°C)",
    container_count: 14,
    departure_port: "Shanghai (CNSHA)",
    destination_port: "Rotterdam (NLRTM)",
    custom_thermal_budget_hours: 860,
    status: "UNDER_REVIEW",
  }),
  Object.freeze({
    shipment_id: "VR-CRYO-2027-02",
    vessel_name: "MV Atlantic Meridian",
    lane_id: "rotterdam_new_york",
    cargo_profile: "mrna_cryo_neg70c",
    cargo_label: "Cryo mRNA Clinical Biologics (-70°C)",
    container_count: 6,
    departure_port: "Rotterdam (NLRTM)",
    destination_port: "New York / Newark (USNYC)",
    custom_thermal_budget_hours: 252,
    status: "UNDER_REVIEW",
  }),
]);

export const DEFAULT_SEAPULSE_ORIGIN = "https://seapulse-oracle.pages.dev";
export const ALLOWED_PEER_ORIGINS = Object.freeze([DEFAULT_SEAPULSE_ORIGIN]);

export function isLoopbackHost(hostname) {
  return hostname === "127.0.0.1" || hostname === "localhost";
}

function defaultAllowLoopback() {
  return typeof window !== "undefined" && isLoopbackHost(window.location?.hostname);
}

export function validatePeerOrigin(
  raw,
  { allowedPeers = ALLOWED_PEER_ORIGINS, allowLoopback = false } = {},
) {
  const input = String(raw || "").trim();
  if (!input) {
    return { ok: false, origin: null, reason: "Peer origin URL cannot be empty." };
  }
  let parsed;
  try {
    parsed = new URL(input);
  } catch {
    return { ok: false, origin: null, reason: "Invalid URL format — enter a valid https:// origin." };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, origin: null, reason: "Credentialed peer URLs are forbidden." };
  }
  if (!parsed.origin || parsed.origin === "null") {
    return { ok: false, origin: null, reason: "Opaque or non-network origins (e.g. javascript:, data:) are forbidden." };
  }
  const loopback = isLoopbackHost(parsed.hostname);
  if (parsed.protocol !== "https:" && !(allowLoopback && loopback && parsed.protocol === "http:")) {
    return {
      ok: false,
      origin: null,
      reason: "Peer origin must use https:// (http:// is permitted only for local loopback development).",
    };
  }
  const cleanOrigin = parsed.origin.replace(/\/$/, "");
  const allowedSet = new Set((allowedPeers || []).map((o) => String(o).replace(/\/$/, "")));
  if (!allowedSet.has(cleanOrigin) && !(allowLoopback && loopback)) {
    return {
      ok: false,
      origin: null,
      reason: `Peer origin "${cleanOrigin}" is not in allowed_peers (${[...allowedSet].join(", ")}).`,
    };
  }
  return { ok: true, origin: cleanOrigin, reason: "ok" };
}

/**
 * Verify a SeaPulse telemetry snapshot's SHA-256 content-integrity digest.
 */
export async function verifyTelemetrySnapshotDigest(snapshot) {
  if (!snapshot || typeof snapshot !== "object" || typeof snapshot.snapshot_digest !== "string") {
    return { valid: false, expected_digest: null, computed_digest: null };
  }
  const clone = { ...snapshot };
  const expected = clone.snapshot_digest;
  delete clone.snapshot_digest;
  delete clone.digest_verified;
  const computed = `sha256:${await sha256Hex(clone)}`;
  return {
    valid: computed === expected,
    expected_digest: expected,
    computed_digest: computed,
  };
}

/**
 * Fail-closed verifier for a full SeaPulse compare_chokepoints response batch.
 * Verifies BOTH the outer comparison_digest AND every individual snapshot_digest.
 * Rejects the entire batch if ANY digest fails.
 */
export async function verifyTelemetryComparisonBatch(batch) {
  if (!batch || typeof batch !== "object" || !Array.isArray(batch.snapshots) || !batch.snapshots.length) {
    return {
      valid: false,
      comparison_digest_valid: false,
      failed_chokepoints: [],
      verified_snapshots: [],
      reason: "Peer telemetry batch is empty or malformed.",
    };
  }
  if (typeof batch.comparison_digest !== "string" || !/^sha256:[0-9a-f]{64}$/.test(batch.comparison_digest)) {
    return {
      valid: false,
      comparison_digest_valid: false,
      failed_chokepoints: batch.snapshots.map((s) => s?.chokepoint_id || "unknown"),
      verified_snapshots: [],
      reason: "Peer telemetry batch is missing a valid SHA-256 comparison_digest.",
    };
  }

  const batchClone = { ...batch };
  const expectedBatchDigest = batchClone.comparison_digest;
  delete batchClone.comparison_digest;
  const computedBatchDigest = `sha256:${await sha256Hex(batchClone)}`;
  const comparisonDigestValid = computedBatchDigest === expectedBatchDigest;

  const failedChokepoints = [];
  const verifiedSnapshots = [];
  for (const snap of batch.snapshots) {
    const check = await verifyTelemetrySnapshotDigest(snap);
    if (!check.valid) {
      failedChokepoints.push(snap?.chokepoint_id || "unknown");
    } else {
      verifiedSnapshots.push({ ...structuredClone(snap), digest_verified: true });
    }
  }

  if (!comparisonDigestValid || failedChokepoints.length > 0) {
    const parts = [];
    if (!comparisonDigestValid) parts.push("outer comparison_digest mismatch");
    if (failedChokepoints.length) parts.push(`snapshot_digest failed for [${failedChokepoints.join(", ")}]`);
    return {
      valid: false,
      comparison_digest_valid: comparisonDigestValid,
      failed_chokepoints: failedChokepoints,
      verified_snapshots: [],
      reason: `SHA-256 telemetry integrity check failed: ${parts.join("; ")}.`,
    };
  }

  return {
    valid: true,
    comparison_digest_valid: true,
    failed_chokepoints: [],
    verified_snapshots: verifiedSnapshots,
    reason: `Verified outer comparison_digest and ${verifiedSnapshots.length}/${verifiedSnapshots.length} snapshot SHA-256 digests.`,
  };
}

class VeriRoutePage {
  constructor() {
    this.shipments = new Map(INITIAL_SHIPMENTS.map((s) => [s.shipment_id, { ...s }]));
    this.activeShipmentId = "VR-BIO-2027-01";
    this.activeLaneId = "shanghai_rotterdam";
    this.activeCargoProfile = "biologics_2c_8c";
    this.customThermalBudgetHours = 860;
    this.vlsfoPriceUsdPerMt = VLSFO_PRICE_USD_PER_MT;
    this.hazardStressMode = "live";
    this.telemetryById = {};
    this.peerMeta = {
      origin: DEFAULT_SEAPULSE_ORIGIN,
      network_url: `${DEFAULT_SEAPULSE_ORIGIN}/seapulse_oracle`,
      manifest_sha256: null,
      last_sync_utc: null,
      last_sync_mode: "idle_pre_consent",
      last_comparison_digest: null,
      last_comparison_digest_verified: false,
    };
    this.stateVersion = 1;
    this.peerEpoch = 1;
    this.contextRevision = 1;
    this.telemetryVersion = 0;
    this._telemetryStationSeq = new Map();
    this.tamperedEnvelopeActive = false;
    this.tamperedEnvelopeReason = null;
    this.tamperedEnvelopeShipmentId = null;
    this.stagedDraft = null;
    this.issuedAdvisories = [];
    this.advisoriesByShipment = new Map();
    this.latestAdvisory = null;
    this._historicalRationales = new Set();
    this.vault = new SlyDataVault();
    this._keyBundlePromise = null;
    this._issuanceInFlight = false;
    this._peerTelemetryFetcher = null;
    this.listeners = new Set();
    this.currentComparison = compareCorridorOptions({
      laneId: this.activeLaneId,
      cargoProfileId: this.activeCargoProfile,
      telemetryById: this.telemetryById,
      customThermalBudgetHours: this.customThermalBudgetHours,
      vlsfoPriceUsdPerMt: this.vlsfoPriceUsdPerMt,
      hazardStressMode: this.hazardStressMode,
    });
    this._recordComparisonRationale(this.currentComparison);
  }

  _recordComparisonRationale(comp) {
    const r = String(comp?.decision_rationale || "").trim();
    if (r) this._historicalRationales.add(r);
  }

  getActiveShipmentAdvisory(shipmentId = this.activeShipmentId) {
    return this.advisoriesByShipment.get(shipmentId) || null;
  }

  getContextSnapshot() {
    return {
      contextRevision: this.contextRevision,
      shipmentId: this.activeShipmentId,
      laneId: this.activeLaneId,
      cargoProfile: this.activeCargoProfile,
      customThermalBudgetHours: this.customThermalBudgetHours,
      vlsfoPriceUsdPerMt: this.vlsfoPriceUsdPerMt,
      hazardStressMode: this.hazardStressMode,
    };
  }

  bumpContextRevision() {
    this.contextRevision += 1;
    return this.contextRevision;
  }

  setTamperedEnvelopeState(active, reason = null, shipmentId = this.activeShipmentId) {
    this.tamperedEnvelopeActive = Boolean(active);
    this.tamperedEnvelopeReason = this.tamperedEnvelopeActive
      ? String(reason || "1-byte envelope mutation detected")
      : null;
    this.tamperedEnvelopeShipmentId = this.tamperedEnvelopeActive
      ? shipmentId || this.activeShipmentId
      : null;
    this.notify();
    return {
      tampered: this.tamperedEnvelopeActive,
      reason: this.tamperedEnvelopeReason,
      shipment_id: this.tamperedEnvelopeShipmentId,
    };
  }

  isTamperedEnvelopeActive() {
    return Boolean(this.tamperedEnvelopeActive);
  }

  /**
   * Compute a deterministic fingerprint of the telemetry batch and resulting route comparison
   * for a shipment's trade lane so any telemetry ingestion/refresh invalidates older receipts'
   * is_current freshness even under the same peer manifest SHA-256.
   */
  computeTelemetryBatchFingerprint(shipmentId = this.activeShipmentId, comparisonOverride = null) {
    const ship = this.shipments.get(shipmentId);
    const laneId = ship?.lane_id || this.activeLaneId;
    const lane = TRADE_LANES[laneId];
    if (!lane) return "no_lane";
    const ids = [...new Set([...lane.primary.chokepointIds, ...lane.resilient.chokepointIds])].sort();
    const stationParts = ids.map((id) => {
      const snap = this.telemetryById[id];
      const seq = this._telemetryStationSeq.get(id) || 0;
      return [
        id,
        snap?.source || "internal_baseline",
        snap?.snapshot_digest || "none",
        snap?.observed_at_utc || "none",
        snap?.digest_verified ? "1" : "0",
        `seq${seq}`,
      ].join("|");
    });
    const comp =
      comparisonOverride ||
      (shipmentId === this.activeShipmentId
        ? this.currentComparison
        : compareCorridorOptions({
            laneId,
            cargoProfileId: ship?.cargo_profile || this.activeCargoProfile,
            telemetryById: this.telemetryById,
            customThermalBudgetHours: ship?.custom_thermal_budget_hours ?? this.customThermalBudgetHours,
            vlsfoPriceUsdPerMt: this.vlsfoPriceUsdPerMt,
            hazardStressMode: this.hazardStressMode,
          }));
    return [
      laneId,
      comp?.recommended_option_id || "none",
      comp?.primary?.thermal_margin_hours ?? "none",
      comp?.resilient?.thermal_margin_hours ?? "none",
      stationParts.join(";"),
    ].join("::");
  }

  isAdvisoryCurrent(record) {
    return this._isAdvisoryCurrentForActiveState(record);
  }

  _isAdvisoryCurrentForActiveState(record) {
    if (!record?.receipt?.payload) return false;
    const p = record.receipt.payload;
    const expectedFingerprint = this.computeTelemetryBatchFingerprint(this.activeShipmentId, this.currentComparison);
    return (
      p.shipment_id === this.activeShipmentId &&
      p.lane_id === this.activeLaneId &&
      p.cargo_profile === this.activeCargoProfile &&
      p.max_thermal_budget_hours === this.customThermalBudgetHours &&
      p.route_metrics?.vlsfo_price_usd_per_mt === this.vlsfoPriceUsdPerMt &&
      (p.hazard_stress_mode || "live") === this.hazardStressMode &&
      (p.peer_manifest_sha256 ?? null) === (this.peerMeta.manifest_sha256 ?? null) &&
      (p.telemetry_fingerprint ?? null) === expectedFingerprint
    );
  }

  _summarizeAdvisory(record) {
    if (!record) return null;
    const p = record.receipt.payload;
    return {
      advisory_id: record.advisory_id,
      shipment_id: p.shipment_id,
      lane_id: p.lane_id,
      cargo_profile: p.cargo_profile,
      max_thermal_budget_hours: p.max_thermal_budget_hours,
      bound_state_version: p.bound_state_version,
      issued_state_version: record.issued_state_version ?? p.bound_state_version + 1,
      chosen_option_id: p.chosen_option_id,
      chosen_label: p.chosen_label,
      signed_at_utc: record.receipt.signed_at_utc,
      algorithm: record.receipt.algorithm,
      key_id: record.receipt.key_id,
      payload_digest: record.receipt.payload_digest,
      envelope_digest: record.receipt.envelope_digest,
      verified: record.verification.valid,
      is_current: this._isAdvisoryCurrentForActiveState(record),
    };
  }

  laneIds() {
    return [...TRADE_LANE_IDS];
  }

  cargoProfileIds() {
    return [...CARGO_PROFILE_IDS];
  }

  shipmentIds() {
    return [...this.shipments.keys()];
  }

  chokepointIds() {
    return Object.keys(FALLBACK_CHOKEPOINT_BASELINES);
  }

  setPeerTelemetryFetcher(fetcher) {
    this._peerTelemetryFetcher = typeof fetcher === "function" ? fetcher : null;
  }

  /**
   * Agent-callable, fail-closed peer telemetry synchronization.
   * NEVER accepts raw unverified snapshots from caller arguments; instead fetches from the
   * configured SeaPulse Action Bridge (via browser consent + manifest pin hook or test fetcher),
   * recomputes outer comparison_digest AND every individual snapshot_digest via SHA-256,
   * enforces peerEpoch parity, and writes verified snapshots into telemetryById.
   */
  async syncVerifiedPeerTelemetry(params = {}) {
    if (params && Object.hasOwn(params, "telemetry_snapshots")) {
      return {
        ok: false,
        field: "telemetry_snapshots",
        reason:
          "unverified_telemetry_rejected: Direct raw telemetry_snapshots are forbidden. Pass lane_id or chokepoint_ids to fetch SHA-256 verified telemetry over the SeaPulse Action Bridge.",
      };
    }

    const validChokepoints = new Set(this.chokepointIds());
    let laneId = this.activeLaneId;
    if (params?.lane_id !== undefined && params.lane_id !== null && String(params.lane_id).trim() !== "") {
      if (!TRADE_LANES[params.lane_id]) {
        return {
          ok: false,
          field: "lane_id",
          reason: `Unknown lane_id "${params.lane_id}". Valid lanes: ${TRADE_LANE_IDS.join(", ")}.`,
        };
      }
      laneId = params.lane_id;
    }

    let chokepointIds;
    if (Array.isArray(params?.chokepoint_ids) && params.chokepoint_ids.length > 0) {
      const unique = [...new Set(params.chokepoint_ids)];
      if (unique.length !== params.chokepoint_ids.length) {
        return {
          ok: false,
          field: "chokepoint_ids",
          reason: "Duplicate chokepoint IDs are not allowed. Provide 2 to 8 distinct chokepoint IDs.",
        };
      }
      if (unique.length < 2 || unique.length > 8) {
        return {
          ok: false,
          field: "chokepoint_ids",
          reason: `Provide between 2 and 8 distinct chokepoint IDs (received ${unique.length}).`,
        };
      }
      for (const id of unique) {
        if (!validChokepoints.has(id)) {
          return {
            ok: false,
            field: "chokepoint_ids",
            reason: `Unknown chokepoint_id "${id}". Valid IDs: ${[...validChokepoints].join(", ")}.`,
          };
        }
      }
      chokepointIds = unique;
    } else {
      const lane = TRADE_LANES[laneId];
      chokepointIds = [
        ...new Set([...lane.primary.chokepointIds, ...lane.resilient.chokepointIds]),
      ];
    }

    if (typeof this._peerTelemetryFetcher !== "function") {
      return {
        ok: false,
        field: "peer_bridge",
        reason:
          "Peer Action Bridge fetcher is not initialized in this environment. Open VeriRoute Desk in a browser to run verified cross-origin SeaPulse telemetry sync.",
      };
    }

    const initialBinding = this.getPeerBinding();
    const reqContext = this.getContextSnapshot();
    const originCheck = validatePeerOrigin(initialBinding.origin, {
      allowedPeers: ALLOWED_PEER_ORIGINS,
      allowLoopback: defaultAllowLoopback(),
    });
    if (!originCheck.ok) {
      return {
        ok: false,
        field: "peer_origin",
        reason: `peer_origin_rejected: ${originCheck.reason}`,
      };
    }
    const firewall = this.vault.preparePeerCall(originCheck.origin, "compare_chokepoints", []);

    let fetched;
    try {
      fetched = await this._peerTelemetryFetcher({
        origin: initialBinding.origin,
        chokepointIds,
        outboundSlyData: firewall.outbound,
        blockedFields: firewall.blocked_fields,
        expectedBinding: initialBinding,
        expectedContext: reqContext,
      });
    } catch (error) {
      this.vault.setAuditEventStatus(firewall.audit_event, "error");
      this.notify();
      return {
        ok: false,
        field: "peer_bridge",
        reason: `SeaPulse Action Bridge sync failed: ${error?.message || String(error)}`,
      };
    }

    if (!fetched || fetched.declined) {
      this.vault.setAuditEventStatus(firewall.audit_event, "declined");
      this.notify();
      return {
        ok: false,
        declined: true,
        field: "consent",
        reason:
          fetched?.reason ||
          `Visitor declined contacting ${initialBinding.origin}. 0 cross-origin requests sent.`,
      };
    }
    if (fetched.stale) {
      this.vault.setAuditEventStatus(firewall.audit_event, "stale_discarded");
      this.notify();
      return {
        ok: false,
        stale: true,
        field: "peer_epoch",
        reason: fetched.reason || "stale_peer_response_discarded: Peer origin or manifest changed while telemetry sync was in flight.",
      };
    }
    if (
      this.contextRevision !== reqContext.contextRevision ||
      this.activeShipmentId !== reqContext.shipmentId ||
      this.activeCargoProfile !== reqContext.cargoProfile
    ) {
      this.vault.setAuditEventStatus(firewall.audit_event, "stale_discarded");
      this.notify();
      return {
        ok: false,
        stale: true,
        field: "context_revision",
        reason: "context_changed_during_audit",
      };
    }

    this.vault.setAuditEventStatus(firewall.audit_event, "sent");

    // Fail-closed local SHA-256 re-verification of outer comparison_digest AND every snapshot_digest.
    const batchCheck = await verifyTelemetryComparisonBatch(fetched.result);
    if (
      this.contextRevision !== reqContext.contextRevision ||
      this.activeShipmentId !== reqContext.shipmentId ||
      this.activeCargoProfile !== reqContext.cargoProfile
    ) {
      return {
        ok: false,
        stale: true,
        field: "context_revision",
        reason: "context_changed_during_audit",
      };
    }
    if (!batchCheck.valid) {
      return {
        ok: false,
        field: "telemetry",
        reason: `telemetry_integrity_failed: ${batchCheck.reason}`,
      };
    }

    const activeBinding = fetched.binding || this.getPeerBinding();
    const ingestRes = this.ingestPeerTelemetry(batchCheck.verified_snapshots, {
      expected_peer_epoch: activeBinding.peerEpoch,
      expected_peer_origin: activeBinding.origin,
      expected_peer_manifest_sha256: activeBinding.manifestSha256,
      expected_context_revision: reqContext.contextRevision,
      last_sync_mode: fetched.transport || "cross_origin_action_bridge",
      last_comparison_digest: fetched.result.comparison_digest,
      last_comparison_digest_verified: true,
    });
    if (ingestRes && ingestRes.ok === false) {
      return ingestRes;
    }

    const liveCount = batchCheck.verified_snapshots.filter((s) => s.source === "open_meteo_live").length;
    return {
      ok: true,
      state_version: this.stateVersion,
      peer_origin: this.peerMeta.origin,
      peer_manifest_sha256: this.peerMeta.manifest_sha256,
      transport: fetched.transport || "cross_origin_action_bridge",
      comparison_digest: fetched.result.comparison_digest,
      synced_chokepoints: batchCheck.verified_snapshots.map((s) => ({
        chokepoint_id: s.chokepoint_id,
        source: s.source,
        wave_height_m: s.metrics?.wave_height_m,
        wind_speed_kt: s.metrics?.wind_speed_kt,
        hazard_score: s.hazard_score,
        snapshot_digest: s.snapshot_digest,
        digest_verified: true,
      })),
      synced_count: batchCheck.verified_snapshots.length,
      live_count: liveCount,
      confidential_sly_bytes_sent: firewall.audit_event.confidential_bytes,
      comparison: structuredClone(this.currentComparison),
    };
  }

  subscribe(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  notify() {
    const snapshot = this.getState();
    for (const listener of this.listeners) {
      try {
        listener(snapshot);
      } catch (error) {
        console.error("VeriRoute UI subscriber error:", error);
      }
    }
  }

  getPeerBinding() {
    return {
      peerEpoch: this.peerEpoch,
      origin: this.peerMeta.origin,
      manifestSha256: this.peerMeta.manifest_sha256,
    };
  }

  setPeerOrigin(originUrl, meta = {}) {
    const {
      silentInit = false,
      isManifestPin = false,
      allowedPeers = ALLOWED_PEER_ORIGINS,
      allowLoopback = defaultAllowLoopback(),
      ...cleanMeta
    } = meta || {};
    const candidate = originUrl === undefined || originUrl === null ? DEFAULT_SEAPULSE_ORIGIN : originUrl;
    const validation = validatePeerOrigin(candidate, { allowedPeers, allowLoopback });
    if (!validation.ok) {
      return {
        ok: false,
        field: "peer_origin",
        reason: `peer_origin_rejected: ${validation.reason}`,
      };
    }
    const nextOrigin = validation.origin;
    const originChanged = nextOrigin !== this.peerMeta.origin;
    const nextManifestSha = Object.hasOwn(cleanMeta, "manifest_sha256")
      ? cleanMeta.manifest_sha256
      : originChanged
        ? null
        : this.peerMeta.manifest_sha256;
    const manifestChanged = nextManifestSha !== this.peerMeta.manifest_sha256;

    this.peerMeta = {
      ...this.peerMeta,
      ...cleanMeta,
      origin: nextOrigin,
      network_url: `${nextOrigin}/seapulse_oracle`,
      manifest_sha256: nextManifestSha,
    };

    // Changing peer origin or manifest pin bumps peerEpoch, invalidates cached peer telemetry,
    // clears staged drafts, recomputes baseline comparison, and increments stateVersion so
    // receipts and in-flight responses can never bind old telemetry to a different peer/manifest.
    if (!silentInit && (originChanged || manifestChanged)) {
      this.peerEpoch += 1;
      if (originChanged || !isManifestPin) {
        this.contextRevision += 1;
      }
      this.telemetryById = {};
      this._telemetryStationSeq.clear();
      this.telemetryVersion += 1;
      this.stagedDraft = null;
      if (!Object.hasOwn(cleanMeta, "last_sync_utc")) this.peerMeta.last_sync_utc = null;
      if (!Object.hasOwn(cleanMeta, "last_comparison_digest")) this.peerMeta.last_comparison_digest = null;
      if (!Object.hasOwn(cleanMeta, "last_comparison_digest_verified")) {
        this.peerMeta.last_comparison_digest_verified = false;
      }
      this.stateVersion += 1;
      this.currentComparison = compareCorridorOptions({
        laneId: this.activeLaneId,
        cargoProfileId: this.activeCargoProfile,
        telemetryById: this.telemetryById,
        customThermalBudgetHours: this.customThermalBudgetHours,
        vlsfoPriceUsdPerMt: this.vlsfoPriceUsdPerMt,
        hazardStressMode: this.hazardStressMode,
      });
      this._recordComparisonRationale(this.currentComparison);
    }

    this.notify();
    return { ok: true, origin: nextOrigin, peer_epoch: this.peerEpoch };
  }

  /**
   * Authoritative parameter resolver shared across selectCorridorComparison, stageRerouteDraft,
   * precheckAdvisory, and issueRerouteAdvisory so shipment, lane, cargo profile, and thermal
   * budget can NEVER silently drift or reset across steps.
   */
  _resolveOperationContext(params = {}) {
    const hasShipmentParam =
      params.shipment_id !== undefined && params.shipment_id !== null && String(params.shipment_id).trim() !== "";
    const hasLaneParam =
      params.lane_id !== undefined && params.lane_id !== null && String(params.lane_id).trim() !== "";
    const hasCargoParam =
      params.cargo_profile !== undefined && params.cargo_profile !== null && String(params.cargo_profile).trim() !== "";
    const hasBudgetParam =
      params.custom_thermal_budget_hours !== undefined && params.custom_thermal_budget_hours !== null;

    if (hasShipmentParam && !this.shipments.has(params.shipment_id)) {
      return {
        ok: false,
        field: "shipment_id",
        reason: `Unknown shipment_id "${params.shipment_id}". Valid IDs: ${this.shipmentIds().join(", ")}.`,
      };
    }
    if (hasLaneParam && !TRADE_LANES[params.lane_id]) {
      return {
        ok: false,
        field: "lane_id",
        reason: `Unknown lane_id "${params.lane_id}". Valid lanes: ${TRADE_LANE_IDS.join(", ")}.`,
      };
    }
    if (hasCargoParam && !CARGO_PROFILES[params.cargo_profile]) {
      return {
        ok: false,
        field: "cargo_profile",
        reason: `Unknown cargo_profile "${params.cargo_profile}". Valid profiles: ${CARGO_PROFILE_IDS.join(", ")}.`,
      };
    }

    let shipmentId = this.activeShipmentId;
    if (hasShipmentParam) {
      shipmentId = params.shipment_id;
    } else if (hasLaneParam) {
      const currentShip = this.shipments.get(this.activeShipmentId);
      if (!currentShip || currentShip.lane_id !== params.lane_id) {
        const matched = [...this.shipments.values()].find((s) => s.lane_id === params.lane_id);
        if (!matched) {
          return {
            ok: false,
            field: "lane_id",
            reason: `No active shipment is assigned to trade lane "${params.lane_id}".`,
          };
        }
        shipmentId = matched.shipment_id;
      }
    }

    const shipment = this.shipments.get(shipmentId);
    const laneId = hasLaneParam ? params.lane_id : shipment.lane_id;

    // Refuse explicit shipment + lane mismatch instead of silently computing the wrong lane.
    if (laneId !== shipment.lane_id) {
      return {
        ok: false,
        field: "lane_id",
        reason: `Lane "${laneId}" does not match shipment ${shipmentId} (assigned lane: "${shipment.lane_id}").`,
      };
    }

    const cargoProfile = hasCargoParam ? params.cargo_profile : shipment.cargo_profile;

    let thermalBudgetHours = shipment.custom_thermal_budget_hours;
    if (hasBudgetParam) {
      const budget = Number(params.custom_thermal_budget_hours);
      if (!Number.isFinite(budget) || budget < 72 || budget > 1500) {
        return {
          ok: false,
          field: "custom_thermal_budget_hours",
          reason: "custom_thermal_budget_hours must be between 72 and 1500 hours.",
        };
      }
      thermalBudgetHours = Math.round(budget);
    } else if (hasCargoParam && cargoProfile !== shipment.cargo_profile) {
      thermalBudgetHours = Math.round(
        TRADE_LANES[laneId].baseThermalBudgetHours * CARGO_PROFILES[cargoProfile].thermalMultiplier,
      );
    }

    return {
      ok: true,
      shipment_id: shipmentId,
      shipment,
      lane_id: laneId,
      cargo_profile: cargoProfile,
      custom_thermal_budget_hours: thermalBudgetHours,
    };
  }

  /**
   * Apply verified peer marine telemetry snapshots, increment state_version, and invalidate
   * any previously staged draft so stale drafts can never be sealed against newer sea-state data.
   * Fails closed if ANY snapshot carries digest_verified === false OR if expected peerEpoch/origin/
   * manifest changed while the async fetch was in flight.
   */
  ingestPeerTelemetry(snapshots, meta = {}) {
    const {
      expected_peer_epoch,
      expected_peer_origin,
      expected_peer_manifest_sha256,
      expected_context_revision,
      ...cleanMeta
    } = meta || {};

    // Async peer-switch epoch guard: discard stale in-flight responses with zero state mutation.
    if (expected_peer_epoch !== undefined && expected_peer_epoch !== this.peerEpoch) {
      return {
        ok: false,
        stale: true,
        field: "peer_epoch",
        reason: `stale_peer_response_discarded: Expected peerEpoch ${expected_peer_epoch}, current peerEpoch is ${this.peerEpoch}.`,
      };
    }
    if (
      expected_peer_origin !== undefined &&
      String(expected_peer_origin).replace(/\/$/, "") !== this.peerMeta.origin
    ) {
      return {
        ok: false,
        stale: true,
        field: "peer_origin",
        reason: `stale_peer_response_discarded: Expected peer origin "${expected_peer_origin}", current origin is "${this.peerMeta.origin}".`,
      };
    }
    if (
      expected_peer_manifest_sha256 !== undefined &&
      expected_peer_manifest_sha256 !== this.peerMeta.manifest_sha256
    ) {
      return {
        ok: false,
        stale: true,
        field: "peer_manifest_sha256",
        reason: "stale_peer_response_discarded: Peer manifest SHA-256 changed while telemetry fetch was in flight.",
      };
    }
    if (
      expected_context_revision !== undefined &&
      expected_context_revision !== this.contextRevision
    ) {
      return {
        ok: false,
        stale: true,
        field: "context_revision",
        reason: "context_changed_during_audit",
      };
    }

    const list = Array.isArray(snapshots)
      ? snapshots
      : snapshots && typeof snapshots === "object" && snapshots.chokepoint_id
        ? [snapshots]
        : [];

    // Fail-closed guard: refuse any batch containing an unverified/tampered snapshot.
    const badSnap = list.find((s) => s && s.digest_verified === false);
    if (badSnap) {
      return {
        ok: false,
        field: "telemetry",
        reason: `telemetry_integrity_failed: Refused untrusted peer telemetry for "${badSnap.chokepoint_id}" (SHA-256 digest verification failed).`,
      };
    }

    let appliedCount = 0;
    for (const snap of list) {
      if (snap && snap.chokepoint_id) {
        this.telemetryById[snap.chokepoint_id] = structuredClone(snap);
        this._telemetryStationSeq.set(
          snap.chokepoint_id,
          (this._telemetryStationSeq.get(snap.chokepoint_id) || 0) + 1,
        );
        appliedCount += 1;
      }
    }

    this.peerMeta = {
      ...this.peerMeta,
      ...cleanMeta,
      last_sync_utc: cleanMeta.last_sync_utc || new Date().toISOString(),
    };

    if (appliedCount > 0) {
      // Telemetry changed underlying physics: invalidate any prior staged draft and bump versions.
      this.telemetryVersion += 1;
      this.stagedDraft = null;
      this.stateVersion += 1;
    }

    this.currentComparison = compareCorridorOptions({
      laneId: this.activeLaneId,
      cargoProfileId: this.activeCargoProfile,
      telemetryById: this.telemetryById,
      customThermalBudgetHours: this.customThermalBudgetHours,
      vlsfoPriceUsdPerMt: this.vlsfoPriceUsdPerMt,
      hazardStressMode: this.hazardStressMode,
    });
    this._recordComparisonRationale(this.currentComparison);
    this.notify();
    return structuredClone(this.currentComparison);
  }

  /**
   * Public non-PII operational state safe for agents, UI, and cross-origin bridge reads.
   * NEVER exposes confidential sly_data values.
   */
  getState() {
    const pageUrl =
      typeof window !== "undefined" && window.location?.href
        ? window.location.href
        : "https://veriroute-desk.pages.dev/";

    return {
      service: "VeriRoute Desk",
      protocol_profile: "Open Agentic Web MVP Profile 0.3",
      page_url: pageUrl,
      state_version: this.stateVersion,
      context_revision: this.contextRevision,
      telemetry_version: this.telemetryVersion,
      tamper_lock_active: this.tamperedEnvelopeActive,
      active_shipment_id: this.activeShipmentId,
      active_lane_id: this.activeLaneId,
      active_cargo_profile: this.activeCargoProfile,
      custom_thermal_budget_hours: this.customThermalBudgetHours,
      vlsfo_price_usd_per_mt: this.vlsfoPriceUsdPerMt,
      hazard_stress_mode: this.hazardStressMode,
      shipments: [...this.shipments.values()].map((s) => ({ ...s })),
      trade_lanes: TRADE_LANE_IDS.map((id) => ({
        id,
        name: TRADE_LANES[id].name,
        vessel_class: TRADE_LANES[id].vesselClass,
        primary_option_id: TRADE_LANES[id].primary.id,
        primary_label: TRADE_LANES[id].primary.shortLabel,
        resilient_option_id: TRADE_LANES[id].resilient.id,
        resilient_label: TRADE_LANES[id].resilient.shortLabel,
        monitored_chokepoints: [
          ...new Set([
            ...TRADE_LANES[id].primary.chokepointIds,
            ...TRADE_LANES[id].resilient.chokepointIds,
          ]),
        ],
      })),
      cargo_profiles: CARGO_PROFILE_IDS.map((id) => ({
        id,
        label: CARGO_PROFILES[id].label,
        setpoint_c: CARGO_PROFILES[id].setpointC,
      })),
      current_comparison: structuredClone(this.currentComparison),
      staged_draft: this.stagedDraft ? structuredClone(this.stagedDraft) : null,
      latest_advisory: this._summarizeAdvisory(this.advisoriesByShipment.get(this.activeShipmentId) || null),
      advisories_by_shipment: Object.fromEntries(
        [...this.advisoriesByShipment.entries()].map(([sid, rec]) => [sid, this._summarizeAdvisory(rec)]),
      ),
      issued_advisory_count: this.issuedAdvisories.length,
      peer_oracle: {
        name: "SeaPulse Marine Oracle",
        page_url: `${this.peerMeta.origin}/`,
        network_url: this.peerMeta.network_url,
        peer_epoch: this.peerEpoch,
        manifest_sha256: this.peerMeta.manifest_sha256,
        last_sync_utc: this.peerMeta.last_sync_utc,
        last_sync_mode: this.peerMeta.last_sync_mode,
        last_comparison_digest: this.peerMeta.last_comparison_digest,
        last_comparison_digest_verified: this.peerMeta.last_comparison_digest_verified,
      },
      telemetry_loaded_chokepoints: Object.keys(this.telemetryById),
      sly_data_isolation: {
        policy: "deny-by-default",
        protected_fields: [...PRIVATE_SLY_KEYS],
        note: "Confidential shipper account, cargo invoice, insurance policy, contact email, and API keys stay strictly in browser-local sly_data and never cross to peer origins or public state.",
      },
    };
  }

  /**
   * Reversible write: switch active corridor comparison / shipment / cargo thermal profile / thermal budget.
   * Persists chosen cargo_profile and custom_thermal_budget_hours on the shipment so subsequent
   * stageRerouteDraft and issueRerouteAdvisory preserve identical parameters.
   */
  selectCorridorComparison(params = {}) {
    const resolved = this._resolveOperationContext(params);
    if (!resolved.ok) {
      return { ok: false, field: resolved.field, reason: resolved.reason };
    }

    if (params.vlsfo_price_usd_per_mt !== undefined && params.vlsfo_price_usd_per_mt !== null) {
      const price = Number(params.vlsfo_price_usd_per_mt);
      if (!Number.isFinite(price) || price < 200 || price > 2000) {
        return {
          ok: false,
          field: "vlsfo_price_usd_per_mt",
          reason: "vlsfo_price_usd_per_mt must be between 200 and 2000 USD/MT.",
        };
      }
      this.vlsfoPriceUsdPerMt = Math.round(price);
    }
    if (params.hazard_stress_mode !== undefined && params.hazard_stress_mode !== null) {
      if (
        params.hazard_stress_mode !== "live" &&
        params.hazard_stress_mode !== "red_sea_surge_50" &&
        params.hazard_stress_mode !== "north_atlantic_storm_surge"
      ) {
        return {
          ok: false,
          field: "hazard_stress_mode",
          reason: 'hazard_stress_mode must be "live", "red_sea_surge_50", or "north_atlantic_storm_surge".',
        };
      }
      this.hazardStressMode = params.hazard_stress_mode;
    } else if (resolved.lane_id !== this.activeLaneId && this.hazardStressMode !== "live") {
      // Never leak a lane-specific simulated stress mode across trade lanes on lane switch.
      this.hazardStressMode = "live";
    }

    resolved.shipment.cargo_profile = resolved.cargo_profile;
    resolved.shipment.custom_thermal_budget_hours = resolved.custom_thermal_budget_hours;
    this.activeShipmentId = resolved.shipment_id;
    this.activeLaneId = resolved.lane_id;
    this.activeCargoProfile = resolved.cargo_profile;
    this.customThermalBudgetHours = resolved.custom_thermal_budget_hours;
    this.stagedDraft = null;
    this.currentComparison = compareCorridorOptions({
      laneId: this.activeLaneId,
      cargoProfileId: this.activeCargoProfile,
      telemetryById: this.telemetryById,
      customThermalBudgetHours: this.customThermalBudgetHours,
      vlsfoPriceUsdPerMt: this.vlsfoPriceUsdPerMt,
      hazardStressMode: this.hazardStressMode,
    });
    this._recordComparisonRationale(this.currentComparison);
    this.contextRevision += 1;
    this.stateVersion += 1;
    this.notify();

    return {
      ok: true,
      state_version: this.stateVersion,
      active_shipment_id: this.activeShipmentId,
      active_lane_id: this.activeLaneId,
      active_cargo_profile: this.activeCargoProfile,
      custom_thermal_budget_hours: this.customThermalBudgetHours,
      vlsfo_price_usd_per_mt: this.vlsfoPriceUsdPerMt,
      hazard_stress_mode: this.hazardStressMode,
      comparison: structuredClone(this.currentComparison),
    };
  }

  /**
   * Reversible write: stage a reroute draft combining deterministic route physics with the
   * already-verified SeaPulse telemetry cache. Direct ad-hoc telemetry_snapshots injection is
   * refused fail-closed to prevent bypassing SHA-256 verification.
   */
  stageRerouteDraft(params = {}) {
    if (params && Object.hasOwn(params, "telemetry_snapshots") && params.telemetry_snapshots !== undefined) {
      return {
        ok: false,
        field: "telemetry_snapshots",
        reason:
          "unverified_telemetry_rejected: Direct telemetry_snapshots override in stageRerouteDraft is disabled. Ingest SHA-256 verified telemetry via ingestPeerTelemetry() before staging.",
      };
    }

    const resolved = this._resolveOperationContext(params);
    if (!resolved.ok) {
      return { ok: false, field: resolved.field, reason: resolved.reason };
    }

    const comparison = compareCorridorOptions({
      laneId: resolved.lane_id,
      cargoProfileId: resolved.cargo_profile,
      telemetryById: this.telemetryById,
      customThermalBudgetHours: resolved.custom_thermal_budget_hours,
      vlsfoPriceUsdPerMt: this.vlsfoPriceUsdPerMt,
      hazardStressMode: this.hazardStressMode,
    });
    if (!comparison.ok) return comparison;

    let selectedChoice = params.selected_corridor;
    if (!selectedChoice) {
      if (comparison.all_routes_unsafe) {
        return {
          ok: false,
          field: "selected_corridor",
          reason:
            "no_safe_route_available: Both Primary and Resilient corridors breach the cold-chain thermal budget. Escalate cold-chain contingency instead of staging a routine reroute.",
        };
      }
      selectedChoice = comparison.recommended_choice;
    }

    if (selectedChoice === comparison.primary.option_id) selectedChoice = "primary";
    if (selectedChoice === comparison.resilient.option_id) selectedChoice = "resilient";
    if (selectedChoice !== "primary" && selectedChoice !== "resilient") {
      return {
        ok: false,
        field: "selected_corridor",
        reason: `selected_corridor must be "primary", "resilient", "${comparison.primary.option_id}", or "${comparison.resilient.option_id}".`,
      };
    }

    const note = String(params.dispatcher_note || comparison.decision_rationale).trim().slice(0, 400);
    if (note.length < 4) {
      return {
        ok: false,
        field: "dispatcher_note",
        reason: "dispatcher_note must be at least 4 characters when provided.",
      };
    }

    // Commit state only after every validation check passes (reads strictly from verified telemetryById cache).
    resolved.shipment.cargo_profile = resolved.cargo_profile;
    resolved.shipment.custom_thermal_budget_hours = resolved.custom_thermal_budget_hours;
    this.activeShipmentId = resolved.shipment_id;
    this.activeLaneId = resolved.lane_id;
    this.activeCargoProfile = resolved.cargo_profile;
    this.customThermalBudgetHours = resolved.custom_thermal_budget_hours;
    this.currentComparison = comparison;
    this._recordComparisonRationale(this.currentComparison);

    const chosenOption = selectedChoice === "resilient" ? comparison.resilient : comparison.primary;
    this.stateVersion += 1;
    this.stagedDraft = {
      draft_id: `DRF-${Date.now().toString(36).toUpperCase()}-V${this.stateVersion}`,
      staged_at_utc: new Date().toISOString(),
      state_version: this.stateVersion,
      shipment_id: resolved.shipment_id,
      lane_id: resolved.lane_id,
      cargo_profile: resolved.cargo_profile,
      custom_thermal_budget_hours: resolved.custom_thermal_budget_hours,
      selected_corridor: selectedChoice,
      selected_option_id: chosenOption.option_id,
      selected_label: chosenOption.short_label,
      all_routes_unsafe: comparison.all_routes_unsafe,
      dispatcher_note: note,
      peer_telemetry_digests: chosenOption.chokepoint_ids.map((id) => ({
        chokepoint_id: id,
        source: this.telemetryById[id]?.source || "internal_baseline",
        observed_at_utc: this.telemetryById[id]?.observed_at_utc || null,
        snapshot_digest: this.telemetryById[id]?.snapshot_digest || null,
        digest_verified: Boolean(this.telemetryById[id]?.digest_verified),
      })),
      metrics_summary: {
        distance_nm: chosenOption.distance_nm,
        total_transit_hours: chosenOption.total_transit_hours,
        total_transit_days: chosenOption.total_transit_days,
        max_thermal_budget_hours: chosenOption.max_thermal_budget_hours,
        thermal_margin_hours: chosenOption.thermal_margin_hours,
        thermal_status: chosenOption.thermal_status,
        fuel_mt: chosenOption.fuel_mt,
        fuel_cost_usd: chosenOption.fuel_cost_usd,
        eu_ets_cost_eur: chosenOption.eu_ets_cost_eur,
        eu_ets_cost_usd: chosenOption.eu_ets_cost_usd,
        war_risk_surcharge_usd: chosenOption.war_risk_surcharge_usd,
        total_variable_cost_usd: chosenOption.total_variable_cost_usd,
        peak_hazard_score: chosenOption.peak_hazard_score,
      },
    };
    this.notify();

    return {
      ok: true,
      state_version: this.stateVersion,
      staged_draft: structuredClone(this.stagedDraft),
      comparison: structuredClone(this.currentComparison),
    };
  }

  /**
   * Pure read-only pre-check for issuing an irreversible reroute advisory.
   * Mutates nothing; called both by confirmation dialog review and by issueRerouteAdvisory().
   */
  precheckAdvisory(params = {}) {
    if (!params || typeof params !== "object") {
      return { ok: false, field: "arguments", reason: "Advisory parameters object is required." };
    }

    if (this.isTamperedEnvelopeActive()) {
      return {
        ok: false,
        field: "tamper_lock",
        reason: `tampered_envelope_lock: Unresolved 1-byte tamper detected (${this.tamperedEnvelopeReason || "ECDSA P-256 verification failed"}). Restore the verified envelope before issuing or sealing an advisory.`,
      };
    }

    const expectedVersion = Number(params.expected_version);
    if (!Number.isInteger(expectedVersion) || expectedVersion !== this.stateVersion) {
      return {
        ok: false,
        field: "expected_version",
        reason: `version_mismatch: Stale state version (received ${params.expected_version}, current state_version is ${this.stateVersion}). Re-read website_get_shipment_state and review the latest corridor metrics before issuing.`,
      };
    }

    const shipmentId = String(params.shipment_id || "").trim();
    if (!shipmentId || !this.shipments.has(shipmentId)) {
      return {
        ok: false,
        field: "shipment_id",
        reason: `Unknown shipment_id "${shipmentId}". Valid shipments: ${this.shipmentIds().join(", ")}.`,
      };
    }

    const resolved = this._resolveOperationContext({
      shipment_id: shipmentId,
      lane_id: params.lane_id,
      cargo_profile: params.cargo_profile,
      custom_thermal_budget_hours: params.custom_thermal_budget_hours,
    });
    if (!resolved.ok) {
      return { ok: false, field: resolved.field, reason: resolved.reason };
    }

    const lane = TRADE_LANES[resolved.lane_id];

    const dispatcherName = String(params.dispatcher_name || "").trim();
    if (dispatcherName.length < 2 || dispatcherName.length > 80) {
      return {
        ok: false,
        field: "dispatcher_name",
        reason: "dispatcher_name must be between 2 and 80 characters.",
      };
    }

    let chosenCorridor = String(params.chosen_corridor || "").trim();
    if (chosenCorridor === lane.primary.id) chosenCorridor = "primary";
    if (chosenCorridor === lane.resilient.id) chosenCorridor = "resilient";
    if (chosenCorridor !== "primary" && chosenCorridor !== "resilient") {
      return {
        ok: false,
        field: "chosen_corridor",
        reason: `chosen_corridor must be "primary", "resilient", "${lane.primary.id}", or "${lane.resilient.id}".`,
      };
    }

    const comparison = compareCorridorOptions({
      laneId: resolved.lane_id,
      cargoProfileId: resolved.cargo_profile,
      telemetryById: this.telemetryById,
      customThermalBudgetHours: resolved.custom_thermal_budget_hours,
      vlsfoPriceUsdPerMt: this.vlsfoPriceUsdPerMt,
      hazardStressMode: this.hazardStressMode,
    });

    // Block routine advisory issuance when BOTH corridors breach cold-chain thermal budget.
    if (comparison.all_routes_unsafe && params.escalation_override !== true) {
      return {
        ok: false,
        field: "chosen_corridor",
        reason:
          "no_safe_route_available: Both Primary and Resilient corridors breach the cold-chain thermal budget. Routine reroute advisory is blocked; escalate cold-chain contingency.",
      };
    }

    const chosenOption = chosenCorridor === "resilient" ? comparison.resilient : comparison.primary;
    const otherOption = chosenCorridor === "resilient" ? comparison.primary : comparison.resilient;

    // Fail-closed: block routine issuance whenever the CHOSEN corridor breaches cold-chain thermal safety.
    if (chosenOption.thermal_status === "EXCURSION_RISK" && params.escalation_override !== true) {
      return {
        ok: false,
        field: "chosen_corridor",
        reason: `chosen_corridor_excursion_risk: Chosen corridor "${chosenOption.short_label}" breaches the ${chosenOption.max_thermal_budget_hours}h cold-chain thermal budget (${formatSignedHours(chosenOption.thermal_margin_hours)}, EXCURSION_RISK). Routine advisory issuance is blocked; select a cold-chain-safe corridor or escalate contingency.`,
      };
    }

    const rawRationale =
      params.rationale === undefined || params.rationale === null
        ? ""
        : String(params.rationale).trim();
    const corridorDefaultRationale = buildCorridorRationale(comparison, chosenCorridor).trim().slice(0, 400);
    const rationale = rawRationale ? rawRationale : corridorDefaultRationale;
    if (rationale.length < 8 || rationale.length > 400) {
      return {
        ok: false,
        field: "rationale",
        reason: "rationale must be between 8 and 400 characters documenting the operational reason.",
      };
    }

    // Fail-closed rationale consistency guard: reject stale auto-generated rationales,
    // rationales describing the opposite corridor as chosen, or contradictory reserve-hour claims.
    if (rawRationale) {
      if (
        this._historicalRationales.has(rationale) &&
        rationale !== comparison.decision_rationale &&
        rationale !== corridorDefaultRationale
      ) {
        return {
          ok: false,
          field: "rationale",
          reason:
            "stale_rationale_mismatch: Supplied rationale matches a stale prior comparison and contradicts the current corridor state. Re-read website_get_shipment_state and refresh rationale before sealing.",
        };
      }
      if (
        chosenCorridor !== comparison.recommended_choice &&
        rationale === comparison.decision_rationale
      ) {
        return {
          ok: false,
          field: "rationale",
          reason: `corridor_rationale_mismatch: Supplied rationale describes the recommended "${otherOption.short_label}" corridor while attempting to seal "${chosenOption.short_label}". Regenerate rationale for "${chosenOption.short_label}" before sealing.`,
        };
      }
      const otherLabelEscaped = otherOption.short_label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const oppositeRoleLead =
        chosenCorridor === "primary"
          ? /^\s*Resilient\s+reroute\b/i
          : /^\s*Primary\s+corridor\b/i;
      const contradictoryLead = new RegExp(
        `^\\s*(?:(?:Recommend|Retain|Select|Adopt|Choose|Reroute\\s+(?:via|to)|Resilient\\s+reroute\\s*\\(|Primary\\s+corridor\\s*\\()[^.;]*${otherLabelEscaped}|${otherLabelEscaped}\\b)`,
        "i",
      );
      if (oppositeRoleLead.test(rationale) || contradictoryLead.test(rationale)) {
        return {
          ok: false,
          field: "rationale",
          reason: `corridor_rationale_mismatch: Supplied rationale describes "${otherOption.short_label}" as the chosen route while attempting to seal "${chosenOption.short_label}". Refresh rationale for "${chosenOption.short_label}" before sealing.`,
        };
      }
      const signedHourMatches = [...rationale.matchAll(/([+-]\d+(?:\.\d+)?)\s*h\b/gi)];
      if (signedHourMatches.length > 0) {
        let citesChosen = false;
        let citesOther = false;
        for (const m of signedHourMatches) {
          const citedHours = Number(m[1]);
          const matchesChosen = Math.abs(citedHours - chosenOption.thermal_margin_hours) <= 0.25;
          const matchesOther = Math.abs(citedHours - otherOption.thermal_margin_hours) <= 0.25;
          if (!matchesChosen && !matchesOther) {
            return {
              ok: false,
              field: "rationale",
              reason: `stale_rationale_mismatch: Supplied rationale cites thermal reserve "${m[0]}", which contradicts current ${chosenOption.short_label} (${formatSignedHours(chosenOption.thermal_margin_hours)}) and ${otherOption.short_label} (${formatSignedHours(otherOption.thermal_margin_hours)}). Refresh rationale from the current comparison.`,
            };
          }
          if (matchesChosen) citesChosen = true;
          if (matchesOther && !matchesChosen) citesOther = true;
        }
        const reservesDiffer = Math.abs(chosenOption.thermal_margin_hours - otherOption.thermal_margin_hours) > 0.25;
        if (reservesDiffer && citesOther && !citesChosen) {
          return {
            ok: false,
            field: "rationale",
            reason: `corridor_rationale_mismatch: Supplied rationale cites opposite corridor "${otherOption.short_label}" reserve (${formatSignedHours(otherOption.thermal_margin_hours)}) while attempting to seal "${chosenOption.short_label}" (${formatSignedHours(chosenOption.thermal_margin_hours)}).`,
          };
        }
      }
    }

    return {
      ok: true,
      state_version: this.stateVersion,
      normalized: {
        shipment_id: resolved.shipment_id,
        lane_id: resolved.lane_id,
        vessel_name: resolved.shipment.vessel_name,
        cargo_profile: resolved.cargo_profile,
        custom_thermal_budget_hours: resolved.custom_thermal_budget_hours,
        chosen_corridor: chosenCorridor,
        chosen_option_id: chosenOption.option_id,
        chosen_label: chosenOption.short_label,
        dispatcher_name: dispatcherName,
        rationale,
        expected_version: expectedVersion,
      },
      chosen_option: chosenOption,
      comparison,
    };
  }

  async _getSigningBundle() {
    if (!this._keyBundlePromise) {
      this._keyBundlePromise = generateAdvisoryKeyPair();
    }
    return this._keyBundlePromise;
  }

  /**
   * Returns a read-only clone of this browser session's ECDSA P-256 public JWK and key ID
   * so UI receipt verification always pins the trusted issuer key.
   */
  async getTrustedPublicKeyInfo() {
    const bundle = await this._getSigningBundle();
    return {
      key_id: bundle.keyId,
      public_jwk: structuredClone(bundle.publicJwk),
      thumbprint: bundle.thumbprint,
    };
  }

  async getTrustedPublicJwk() {
    const bundle = await this._getSigningBundle();
    return structuredClone(bundle.publicJwk);
  }

  /**
   * Irreversible operation with in-flight mutex, pre-commit version & cryptographic re-verification,
   * and full canonical-envelope ECDSA P-256 sealing.
   */
  async issueRerouteAdvisory(params = {}) {
    if (this._issuanceInFlight) {
      return {
        ok: false,
        field: "expected_version",
        reason:
          "issuance_in_progress: Another reroute advisory is currently being sealed. Wait for it to finish and re-read website_get_shipment_state.",
      };
    }

    this._issuanceInFlight = true;
    try {
      const check = this.precheckAdvisory(params);
      if (!check.ok) {
        return { ok: false, reason: check.reason, field: check.field };
      }

      const { normalized, chosen_option: option, comparison } = check;
      const advisorySeq = this.issuedAdvisories.length + 1;
      const advisoryId = `ADV-${normalized.shipment_id}-${String(advisorySeq).padStart(3, "0")}`;

      const telemetryBindings = option.chokepoint_ids.map((id) => ({
        chokepoint_id: id,
        source: this.telemetryById[id]?.source || "internal_baseline",
        observed_at_utc: this.telemetryById[id]?.observed_at_utc || null,
        snapshot_digest: this.telemetryById[id]?.snapshot_digest || null,
        digest_verified: Boolean(this.telemetryById[id]?.digest_verified),
        hazard_score: this.telemetryById[id]?.hazard_score ?? null,
      }));

      // Public canonical payload strictly excludes confidential sly_data fields.
      const payload = {
        advisory_id: advisoryId,
        issued_at_utc: new Date().toISOString(),
        bound_state_version: normalized.expected_version,
        shipment_id: normalized.shipment_id,
        vessel_name: normalized.vessel_name,
        lane_id: normalized.lane_id,
        lane_name: comparison.lane_name,
        cargo_profile: normalized.cargo_profile,
        max_thermal_budget_hours: normalized.custom_thermal_budget_hours,
        chosen_corridor: normalized.chosen_corridor,
        chosen_option_id: normalized.chosen_option_id,
        chosen_label: normalized.chosen_label,
        dispatcher_name: normalized.dispatcher_name,
        rationale: normalized.rationale,
        hazard_stress_mode: this.hazardStressMode,
        route_metrics: {
          distance_nm: option.distance_nm,
          effective_speed_kt: option.effective_speed_kt,
          total_transit_hours: option.total_transit_hours,
          total_transit_days: option.total_transit_days,
          max_thermal_budget_hours: option.max_thermal_budget_hours,
          thermal_margin_hours: option.thermal_margin_hours,
          thermal_status: option.thermal_status,
          fuel_mt: option.fuel_mt,
          vlsfo_price_usd_per_mt: option.vlsfo_price_usd_per_mt,
          fuel_cost_usd: option.fuel_cost_usd,
          eu_ets_cost_eur: option.eu_ets_cost_eur,
          eu_ets_cost_usd: option.eu_ets_cost_usd,
          war_risk_surcharge_usd: option.war_risk_surcharge_usd,
          total_variable_cost_usd: option.total_variable_cost_usd,
          peak_hazard_score: option.peak_hazard_score,
        },
        deltas_vs_primary: structuredClone(comparison.deltas),
        peer_oracle_origin: this.peerMeta.origin,
        peer_manifest_sha256: this.peerMeta.manifest_sha256,
        telemetry_fingerprint: this.computeTelemetryBatchFingerprint(normalized.shipment_id, comparison),
        telemetry_bindings: telemetryBindings,
        sly_data_isolation: {
          policy: "deny-by-default",
          private_fields_excluded: [...PRIVATE_SLY_KEYS],
        },
      };

      const keyBundle = await this._getSigningBundle();
      const receipt = await signAdvisoryReceipt(payload, keyBundle);
      const verification = await verifyAdvisoryReceipt(receipt, keyBundle.publicJwk);

      // Re-verify tamper lock, state_version, and independent cryptographic verification BEFORE committing state.
      if (this.isTamperedEnvelopeActive()) {
        return {
          ok: false,
          field: "tamper_lock",
          reason: `tampered_envelope_lock: Envelope tamper became active while sealing. Issuance aborted without committing.`,
        };
      }
      if (normalized.expected_version !== this.stateVersion) {
        return {
          ok: false,
          field: "expected_version",
          reason: `version_mismatch: State changed while sealing (expected v${normalized.expected_version}, current v${this.stateVersion}). Issuance aborted without committing.`,
        };
      }
      if (!verification.valid) {
        return {
          ok: false,
          field: "receipt",
          reason: `cryptographic_verification_failed: ${verification.reason}`,
        };
      }

      const record = {
        advisory_id: advisoryId,
        receipt,
        verification,
      };

      const ship = this.shipments.get(normalized.shipment_id);
      if (ship) {
        ship.cargo_profile = normalized.cargo_profile;
        ship.custom_thermal_budget_hours = normalized.custom_thermal_budget_hours;
        ship.status = `ADVISORY_ISSUED:${normalized.chosen_option_id.toUpperCase()}`;
      }

      this.activeShipmentId = normalized.shipment_id;
      this.activeLaneId = normalized.lane_id;
      this.activeCargoProfile = normalized.cargo_profile;
      this.customThermalBudgetHours = normalized.custom_thermal_budget_hours;
      this.currentComparison = comparison;
      this._recordComparisonRationale(this.currentComparison);
      this.stagedDraft = null;
      this.stateVersion += 1;
      record.issued_state_version = this.stateVersion;
      this.issuedAdvisories.unshift(record);
      this.advisoriesByShipment.set(normalized.shipment_id, record);
      this.latestAdvisory = record;
      this.notify();

      return {
        ok: true,
        advisory_id: advisoryId,
        state_version: this.stateVersion,
        receipt: structuredClone(receipt),
        verification: structuredClone(verification),
        sly_data: {
          advisory_seal_id: `${advisoryId}:${receipt.envelope_digest.slice(0, 23)}`,
        },
      };
    } finally {
      this._issuanceInFlight = false;
    }
  }
}

export class App {
  static page = new VeriRoutePage();
}
