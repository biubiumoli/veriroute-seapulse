/**
 * VeriRoute Desk x SeaPulse Marine Oracle — Comprehensive Node 22+ Test Suite.
 *
 * Run:
 *   node --test tests/veriroute-core.test.mjs
 */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

// SeaPulse Marine Oracle modules
import {
  CHOKEPOINTS,
  CHOKEPOINT_IDS,
  classifyBeaufortScale,
  classifyDouglasScale,
  compareChokepointsTelemetry,
  computeHazardScore,
  computeSpeedPenaltyFactor,
  fetchChokepointTelemetry,
  verifyTelemetryDigest,
} from "../seapulse-oracle/src/marine-telemetry.js";
import { App as SeaPulseApp } from "../seapulse-oracle/script.js";
import { registerActions as registerSeaPulseSiteActions } from "../seapulse-oracle/site-actions.js";
import { registerActions as registerSeaPulseBridgeActions } from "../seapulse-oracle/bridge/bridge-actions.js";

// VeriRoute Desk modules
import {
  CARGO_PROFILE_IDS,
  TRADE_LANES,
  TRADE_LANE_IDS,
  applyHazardStressOverlay,
  buildCorridorRationale,
  buildFallbackChokepointSnapshot,
  classifyBeaufortScale as vrClassifyBeaufort,
  classifyDouglasScale as vrClassifyDouglas,
  compareCorridorOptions,
  computeNavalSpeedFactor,
  evaluateCorridorOption,
  formatSignedHours,
  getStressModeForLane,
  haversineNm,
  previewCorridorWhatIf,
  routeDistanceNm,
} from "../veriroute-desk/src/route-physics.js";
import { parseMaritimeIntent } from "../veriroute-desk/src/intent-parser.js";
import {
  WORLD_COASTLINE_POLYGONS,
  WORLD_VIEWPORT,
  projectWorldPoint,
} from "../seapulse-oracle/src/world-coastlines.js";
import {
  DEFAULT_SLY_DATA,
  PRIVATE_SLY_KEYS,
  SlyDataVault,
  filterOutboundSlyData,
  redactSecretsFromTrace,
} from "../veriroute-desk/src/privacy-guard.js";
import {
  canonicalJson,
  generateAdvisoryKeyPair,
  signAdvisoryReceipt,
  verifyAdvisoryReceipt,
} from "../veriroute-desk/src/crypto-receipt.js";
import {
  COASTLINE_POLYGONS,
  isPointOnLand,
  sampleCorridorCurve,
} from "../veriroute-desk/src/chart-geometry.js";
import {
  App as VeriRouteApp,
  verifyTelemetryComparisonBatch,
  verifyTelemetrySnapshotDigest,
} from "../veriroute-desk/script.js";
import { registerActions as registerVeriRouteSiteActions } from "../veriroute-desk/site-actions.js";
import { registerActions as registerVeriRouteBridgeActions } from "../veriroute-desk/bridge/bridge-actions.js";
import {
  ALLOWED_PEER_ORIGINS,
  AssistantMount as VeriRouteAssistantMount,
  buildActiveLanePeerAuditIntent,
  buildDeterministicFallbackBatch,
  computeHeroDecisionKpis,
  discoverAndPinPeerManifest,
  executePostConsentPeerWorkflow,
  formatDraftStatusLine,
  formatManifestFingerprint,
  formatPhysicsBreakdownSummary,
  formatTelemetrySyncLabel,
  getEffectiveTelemetryMap,
  getLaneStressUiConfig,
  isLaneAudited,
  resolvePeerBridgeUrl,
  syncRelayStateForLane,
  validatePeerOrigin,
} from "../veriroute-desk/site.js";
import {
  RELAY_NODE_DEFS,
  WALKTHROUGH_BEATS,
  buildAgentOutcomeSummary,
  checkSealAllowed,
  createOneByteTamperMutation,
  createRelayState,
  transitionRelayState,
} from "../veriroute-desk/src/agency-choreography.js";

// Official Cognizant runtime validation modules (unmodified)
import { ActionRegistry } from "../veriroute-desk/runtime/actions.js";
import { AgentNetwork, validateNetwork } from "../veriroute-desk/runtime/kernel.js";
import { buildToolTable, runAgent } from "../veriroute-desk/runtime/runner.js";
import { TraceBus } from "../veriroute-desk/runtime/trace.js";

test("1. SeaPulse Douglas Sea Scale (0-9) exact boundary classification", () => {
  assert.equal(classifyDouglasScale(0).degree, 0);
  assert.equal(classifyDouglasScale(0.1).degree, 1);
  assert.equal(classifyDouglasScale(0.11).degree, 2);
  assert.equal(classifyDouglasScale(0.5).degree, 2);
  assert.equal(classifyDouglasScale(0.51).degree, 3);
  assert.equal(classifyDouglasScale(1.25).degree, 3);
  assert.equal(classifyDouglasScale(1.26).degree, 4);
  assert.equal(classifyDouglasScale(2.5).degree, 4);
  assert.equal(classifyDouglasScale(2.51).degree, 5);
  assert.equal(classifyDouglasScale(4.0).degree, 5);
  assert.equal(classifyDouglasScale(4.01).degree, 6);
  assert.equal(classifyDouglasScale(6.0).degree, 6);
  assert.equal(classifyDouglasScale(9.0).degree, 7);
  assert.equal(classifyDouglasScale(14.0).degree, 8);
  assert.equal(classifyDouglasScale(14.01).degree, 9);
  assert.throws(() => classifyDouglasScale(-0.1), RangeError);
});

test("2. SeaPulse Beaufort Wind Scale (0-12) exact boundary classification", () => {
  assert.equal(classifyBeaufortScale(0).force, 0);
  assert.equal(classifyBeaufortScale(0.9).force, 0);
  assert.equal(classifyBeaufortScale(1.0).force, 1);
  assert.equal(classifyBeaufortScale(3.9).force, 1);
  assert.equal(classifyBeaufortScale(4.0).force, 2);
  assert.equal(classifyBeaufortScale(7.0).force, 3);
  assert.equal(classifyBeaufortScale(11.0).force, 4);
  assert.equal(classifyBeaufortScale(17.0).force, 5);
  assert.equal(classifyBeaufortScale(22.0).force, 6);
  assert.equal(classifyBeaufortScale(28.0).force, 7);
  assert.equal(classifyBeaufortScale(34.0).force, 8);
  assert.equal(classifyBeaufortScale(41.0).force, 9);
  assert.equal(classifyBeaufortScale(48.0).force, 10);
  assert.equal(classifyBeaufortScale(56.0).force, 11);
  assert.equal(classifyBeaufortScale(64.0).force, 12);
  assert.throws(() => classifyBeaufortScale(-2), RangeError);
});

test("3. SeaPulse composite hazard score & speed-penalty factor monotonicity and clamping", () => {
  const calm = computeHazardScore({ waveHeightM: 0, swellHeightM: 0, windSpeedKt: 0, windGustKt: 0 });
  const moderate = computeHazardScore({ waveHeightM: 2.4, swellHeightM: 1.8, windSpeedKt: 23, windGustKt: 31 });
  const storm = computeHazardScore({ waveHeightM: 6.5, swellHeightM: 4.5, windSpeedKt: 48, windGustKt: 62 });
  const extreme = computeHazardScore({ waveHeightM: 15, swellHeightM: 10, windSpeedKt: 80, windGustKt: 110 });

  assert.equal(calm.score, 0);
  assert.equal(calm.riskBand, "Low");
  assert.ok(moderate.score > calm.score && moderate.score < storm.score);
  assert.equal(extreme.score, 100);
  assert.equal(extreme.riskBand, "Severe");

  assert.equal(computeSpeedPenaltyFactor({ waveHeightM: 0, windSpeedKt: 5 }), 1.0);
  assert.ok(computeSpeedPenaltyFactor({ waveHeightM: 3.5, windSpeedKt: 25 }) < 0.9);
  assert.equal(computeSpeedPenaltyFactor({ waveHeightM: 12, windSpeedKt: 75 }), 0.45);
});

test("4. SeaPulse catalog contains all 8 exact verified maritime chokepoints", () => {
  const expectedIds = [
    "malacca",
    "bab_el_mandeb",
    "suez_north",
    "cape_good_hope",
    "gibraltar",
    "english_channel",
    "panama_pacific",
    "north_atlantic_mid",
  ];
  assert.deepEqual(CHOKEPOINT_IDS, expectedIds);
  assert.deepEqual(
    { lat: CHOKEPOINTS.malacca.lat, lon: CHOKEPOINTS.malacca.lon },
    { lat: 1.43, lon: 102.89 },
  );
  assert.deepEqual(
    { lat: CHOKEPOINTS.cape_good_hope.lat, lon: CHOKEPOINTS.cape_good_hope.lon },
    { lat: -34.36, lon: 18.47 },
  );
  assert.deepEqual(
    { lat: CHOKEPOINTS.north_atlantic_mid.lat, lon: CHOKEPOINTS.north_atlantic_mid.lon },
    { lat: 45.5, lon: -35.0 },
  );
});

test("5. SeaPulse telemetry deterministic fallback produces valid SHA-256 digest and refuses invalid IDs", async () => {
  const snap = await fetchChokepointTelemetry("bab_el_mandeb", {
    forceFallback: true,
    nowIso: "2026-12-16T12:00:00.000Z",
  });
  assert.equal(snap.ok, true);
  assert.equal(snap.source, "deterministic-fallback");
  assert.equal(snap.fallback_fields.length, 6);
  assert.match(snap.snapshot_digest, /^sha256:[0-9a-f]{64}$/);
  assert.equal((await verifyTelemetryDigest(snap)).valid, true);

  const snap2 = await fetchChokepointTelemetry("bab_el_mandeb", {
    forceFallback: true,
    nowIso: "2026-12-16T12:00:00.000Z",
  });
  assert.equal(snap.snapshot_digest, snap2.snapshot_digest);

  const bad = await fetchChokepointTelemetry("atlantis_canal", { forceFallback: true });
  assert.equal(bad.ok, false);
  assert.equal(bad.field, "chokepoint_id");
});

test("6. SeaPulse compareChokepointsTelemetry ranks chokepoints and refuses < 2 IDs", async () => {
  const cmp = await compareChokepointsTelemetry(["malacca", "north_atlantic_mid", "cape_good_hope"], {
    forceFallback: true,
    nowIso: "2026-12-16T12:00:00.000Z",
  });
  assert.equal(cmp.ok, true);
  assert.equal(cmp.safest_chokepoint, "malacca");
  assert.equal(cmp.highest_risk_chokepoint, "north_atlantic_mid");
  assert.ok(cmp.hazard_spread > 30);
  assert.match(cmp.comparison_digest, /^sha256:[0-9a-f]{64}$/);

  const bad = await compareChokepointsTelemetry(["malacca"], { forceFallback: true });
  assert.equal(bad.ok, false);
  assert.equal(bad.field, "chokepoint_ids");
});

test("7. SeaPulse App.page, site-actions.js, and bridge/bridge-actions.js registration parity", async () => {
  const state = SeaPulseApp.page.getState();
  assert.equal(state.chokepoints.length, 8);

  const localReg = new ActionRegistry();
  const scope = { base: "http://127.0.0.1:8102", network: "seapulse_oracle" };
  registerSeaPulseSiteActions({ register: (def) => localReg.register(scope, def) });
  const localActions = localReg.catalog(scope);
  assert.deepEqual(
    localActions.map((a) => a.name).sort(),
    ["compare_chokepoints", "get_oracle_state", "query_chokepoint_telemetry"],
  );
  for (const a of localActions) {
    assert.equal(a.effect, "read");
  }

  const bridgeReg = new ActionRegistry();
  registerSeaPulseBridgeActions({ register: (def) => bridgeReg.register(scope, def) });
  const bridgeEntries = [...bridgeReg.entries.values()];
  assert.equal(bridgeEntries.length, 3);
  for (const e of bridgeEntries) {
    assert.equal(e.availability, "bridge");
    assert.deepEqual(e.callerOrigins, ["*"]);
    assert.equal(e.effect, "read");
  }
});

test("8. VeriRoute Haversine great-circle math matches realistic maritime distances", () => {
  const oneDegEquatorial = haversineNm({ lat: 0, lon: 0 }, { lat: 0, lon: 1 });
  assert.ok(Math.abs(oneDegEquatorial - 60.04) < 0.2, `Expected ~60.04 nm, got ${oneDegEquatorial}`);

  const suezNm = routeDistanceNm(TRADE_LANES.shanghai_rotterdam.primary.waypoints);
  const capeNm = routeDistanceNm(TRADE_LANES.shanghai_rotterdam.resilient.waypoints);
  assert.ok(suezNm > 9500 && suezNm < 11500, `Unexpected Suez distance: ${suezNm}`);
  assert.ok(capeNm > 12500 && capeNm < 15200, `Unexpected Cape distance: ${capeNm}`);
  assert.ok(capeNm - suezNm > 2400, `Expected Cape > Suez by >2400 nm, got ${capeNm - suezNm}`);

  const directAtlNm = routeDistanceNm(TRADE_LANES.rotterdam_new_york.primary.waypoints);
  const southAzoresNm = routeDistanceNm(TRADE_LANES.rotterdam_new_york.resilient.waypoints);
  assert.ok(directAtlNm > 3100 && directAtlNm < 3800, `Unexpected North Atlantic distance: ${directAtlNm}`);
  assert.ok(southAzoresNm > directAtlNm + 300, `Expected Southern track > Direct by >300 nm`);
});

test("9. VeriRoute naval quadratic wave/wind speed-loss, fuel, thermal reserve, and EU ETS physics", () => {
  assert.equal(computeNavalSpeedFactor(0, 8), 1.0);
  const calmFactor = computeNavalSpeedFactor(0.8, 12);
  const roughFactor = computeNavalSpeedFactor(4.5, 34);
  assert.ok(roughFactor < calmFactor && roughFactor >= 0.45);

  const lane = TRADE_LANES.rotterdam_new_york;
  const calmEval = evaluateCorridorOption({
    lane,
    corridor: lane.primary,
    cargoProfile: { thermalMultiplier: 1.0, reeferAuxMtPerDay: 8.5 },
    telemetryById: {
      english_channel: { metrics: { wave_height_m: 0.6, wind_speed_kt: 10 }, hazard_score: 12 },
      north_atlantic_mid: { metrics: { wave_height_m: 0.8, wind_speed_kt: 11 }, hazard_score: 15 },
    },
    customThermalBudgetHours: 250,
  });
  const stormEval = evaluateCorridorOption({
    lane,
    corridor: lane.primary,
    cargoProfile: { thermalMultiplier: 1.0, reeferAuxMtPerDay: 8.5 },
    telemetryById: {
      english_channel: { metrics: { wave_height_m: 3.0, wind_speed_kt: 26 }, hazard_score: 48 },
      north_atlantic_mid: { metrics: { wave_height_m: 6.2, wind_speed_kt: 48 }, hazard_score: 86 },
    },
    customThermalBudgetHours: 250,
  });

  assert.ok(stormEval.effective_speed_kt < calmEval.effective_speed_kt);
  assert.ok(stormEval.total_transit_hours > calmEval.total_transit_hours);
  assert.ok(stormEval.thermal_margin_hours < calmEval.thermal_margin_hours);
  assert.ok(stormEval.fuel_mt > calmEval.fuel_mt);
  assert.ok(stormEval.eu_ets_cost_eur > calmEval.eu_ets_cost_eur);
  assert.equal(stormEval.eu_ets_scope_pct, 50);
  assert.equal(stormEval.thermal_status, "EXCURSION_RISK");
});

test("10. VeriRoute deterministic comparator switches recommendation based on cold-chain thermal excursion", () => {
  const normalBudget = compareCorridorOptions({
    laneId: "shanghai_rotterdam",
    cargoProfileId: "biologics_2c_8c",
    customThermalBudgetHours: 860,
  });
  assert.equal(normalBudget.ok, true);
  assert.equal(normalBudget.recommended_choice, "resilient");
  assert.equal(normalBudget.resilient.thermal_status, "SAFE");

  // With tight thermal budget where Cape would exceed budget while Suez remains safe -> Primary recommended!
  const tightBudget = compareCorridorOptions({
    laneId: "shanghai_rotterdam",
    cargoProfileId: "biologics_2c_8c",
    customThermalBudgetHours: 700,
  });
  assert.equal(tightBudget.resilient.thermal_status, "EXCURSION_RISK");
  assert.equal(tightBudget.primary.thermal_status, "SAFE");
  assert.equal(tightBudget.recommended_choice, "primary");

  const stormAtlantic = compareCorridorOptions({
    laneId: "rotterdam_new_york",
    cargoProfileId: "mrna_cryo_neg70c",
    customThermalBudgetHours: 260,
  });
  assert.equal(stormAtlantic.recommended_choice, "resilient");
});

test("11. Deny-by-default sly_data privacy firewall blocks all confidential fields and rejects wildcard bypass", () => {
  const fakeKey = ["sk", "proj", "example", "placeholder", "9999"].join("-");
  const privateData = {
    ...DEFAULT_SLY_DATA,
    api_key: fakeKey,
  };

  const defaultRes = filterOutboundSlyData(privateData);
  assert.deepEqual(defaultRes.outbound, {});
  assert.equal(defaultRes.allowed_fields.length, 0);
  assert.equal(defaultRes.blocked_fields.length, PRIVATE_SLY_KEYS.length);

  // Wildcard "*" MUST NOT leak any field
  const wildcardRes = filterOutboundSlyData(privateData, ["*"]);
  assert.deepEqual(wildcardRes.outbound, {});

  // Hard-blocked api_key MUST NOT leak even if named in allowlist
  const keyAttempt = filterOutboundSlyData(privateData, ["api_key"]);
  assert.deepEqual(keyAttempt.outbound, {});
  assert.ok(keyAttempt.blocked_fields.includes("api_key"));
});

test("12. redactSecretsFromTrace scrubs keys, credentials, and raw sly_data literals recursively", () => {
  const fakeOtariToken = ["otk", "v1", "example", "placeholder", "abc12345"].join("_");
  const vault = new SlyDataVault({
    ...DEFAULT_SLY_DATA,
    api_key: fakeOtariToken,
  });
  const dirtyTrace = {
    step: "peer_call",
    shipper_account_id: DEFAULT_SLY_DATA.shipper_account_id,
    nested: {
      note: `Contact ${DEFAULT_SLY_DATA.contact_email} about ${DEFAULT_SLY_DATA.insurance_policy_ref} with Bearer xyz1234567890 and ${fakeOtariToken}`,
      cargo_invoice_usd: DEFAULT_SLY_DATA.cargo_invoice_usd,
    },
  };
  const clean = vault.redact(dirtyTrace);
  const serialized = JSON.stringify(clean);

  assert.equal(clean.shipper_account_id, "[REDACTED:sly_data]");
  assert.equal(clean.nested.cargo_invoice_usd, "[REDACTED:sly_data]");
  assert.ok(!serialized.includes(DEFAULT_SLY_DATA.shipper_account_id));
  assert.ok(!serialized.includes(DEFAULT_SLY_DATA.contact_email));
  assert.ok(!serialized.includes(DEFAULT_SLY_DATA.insurance_policy_ref));
  assert.ok(!serialized.includes(fakeOtariToken));
  assert.ok(!serialized.includes("xyz1234567890"));
});

test("13. SlyDataVault records immutable outbound firewall audit trail with 0 confidential bytes & RFC 2606 email", () => {
  const vault = new SlyDataVault();
  assert.equal(DEFAULT_SLY_DATA.contact_email, "ops@veriroute.example");
  const check = vault.preparePeerCall("https://seapulse-oracle.pages.dev", "compare_chokepoints", []);
  assert.deepEqual(check.outbound, {});
  assert.equal(check.audit_event.confidential_bytes, 0);
  assert.equal(check.audit_event.outbound_sly_bytes, 0);
  assert.equal(check.audit_event.blocked_fields.length, PRIVATE_SLY_KEYS.length);
  assert.equal(vault.getAuditTrail().length, 1);
});

test("14. Web Crypto ECDSA P-256 + SHA-256 signs receipts and rejects any single-byte mutation", async () => {
  const keyBundle = await generateAdvisoryKeyPair();
  const payload = {
    advisory_id: "ADV-VR-BIO-2027-01-001",
    shipment_id: "VR-BIO-2027-01",
    chosen_option_id: "cape_good_hope",
    fuel_mt: 2945.2,
    state_version: 3,
  };

  const receipt = await signAdvisoryReceipt(payload, keyBundle);
  assert.equal(receipt.algorithm, "ECDSA-P256-SHA256");
  assert.match(receipt.payload_digest, /^sha256:[0-9a-f]{64}$/);
  assert.ok(receipt.signature_b64u.length > 60);

  const validCheck = await verifyAdvisoryReceipt(receipt);
  assert.equal(validCheck.valid, true);
  assert.equal(validCheck.digest_valid, true);
  assert.equal(validCheck.signature_valid, true);

  // Tamper 1: mutate a single numeric field in payload
  const mutatedPayload = structuredClone(receipt);
  mutatedPayload.payload.fuel_mt = 2945.3;
  const failPayload = await verifyAdvisoryReceipt(mutatedPayload);
  assert.equal(failPayload.valid, false);
  assert.equal(failPayload.digest_valid, false);
  assert.equal(failPayload.signature_valid, false);

  // Tamper 2: mutate 1 character in signature_b64u
  const mutatedSig = structuredClone(receipt);
  const firstChar = mutatedSig.signature_b64u[0] === "A" ? "B" : "A";
  mutatedSig.signature_b64u = firstChar + mutatedSig.signature_b64u.slice(1);
  const failSig = await verifyAdvisoryReceipt(mutatedSig);
  assert.equal(failSig.valid, false);
  assert.equal(failSig.digest_valid, true);
  assert.equal(failSig.signature_valid, false);

  // Tamper 3: mutate 1 hex char in payload_digest
  const mutatedDigest = structuredClone(receipt);
  const lastHex = mutatedDigest.payload_digest.endsWith("0") ? "1" : "0";
  mutatedDigest.payload_digest = mutatedDigest.payload_digest.slice(0, -1) + lastHex;
  const failDigest = await verifyAdvisoryReceipt(mutatedDigest);
  assert.equal(failDigest.valid, false);
  assert.equal(failDigest.digest_valid, false);
});

test("15. VeriRoute App.page enforces monotonic state_version and refuses invalid inputs without mutation", async () => {
  const initial = VeriRouteApp.page.getState();
  const v0 = initial.state_version;

  // Public state MUST NOT leak any confidential sly_data value
  const stateJson = JSON.stringify(initial);
  assert.ok(!stateJson.includes(DEFAULT_SLY_DATA.shipper_account_id));
  assert.ok(!stateJson.includes(DEFAULT_SLY_DATA.insurance_policy_ref));
  assert.ok(!stateJson.includes(DEFAULT_SLY_DATA.contact_email));

  // Bad lane refusal leaves version untouched
  const badLane = VeriRouteApp.page.selectCorridorComparison({ lane_id: "mars_orbit_lane" });
  assert.equal(badLane.ok, false);
  assert.equal(badLane.field, "lane_id");
  assert.equal(VeriRouteApp.page.stateVersion, v0);

  // Valid stage increments state_version
  const staged = VeriRouteApp.page.stageRerouteDraft({
    shipment_id: "VR-BIO-2027-01",
    selected_corridor: "resilient",
    dispatcher_note: "Avoid Red Sea war risk while retaining positive cold-chain margin.",
  });
  assert.equal(staged.ok, true);
  assert.equal(VeriRouteApp.page.stateVersion, v0 + 1);

  // Stale expected_version (both older AND newer) refuses issuance without mutation
  const staleOld = await VeriRouteApp.page.issueRerouteAdvisory({
    shipment_id: "VR-BIO-2027-01",
    chosen_corridor: "resilient",
    dispatcher_name: "Capt. Elena Vance",
    rationale: "Verified Cape reroute thermal safety and risk reduction.",
    expected_version: v0,
  });
  assert.equal(staleOld.ok, false);
  assert.equal(staleOld.field, "expected_version");
  assert.equal(VeriRouteApp.page.stateVersion, v0 + 1);

  const staleFuture = await VeriRouteApp.page.issueRerouteAdvisory({
    shipment_id: "VR-BIO-2027-01",
    chosen_corridor: "resilient",
    dispatcher_name: "Capt. Elena Vance",
    rationale: "Verified Cape reroute thermal safety and risk reduction.",
    expected_version: v0 + 99,
  });
  assert.equal(staleFuture.ok, false);
  assert.equal(staleFuture.field, "expected_version");
  assert.equal(VeriRouteApp.page.stateVersion, v0 + 1);
});

test("16. VeriRoute App.page issueRerouteAdvisory seals verifiable ECDSA P-256 receipt with zero PII", async () => {
  const vBefore = VeriRouteApp.page.stateVersion;
  const sealed = await VeriRouteApp.page.issueRerouteAdvisory({
    shipment_id: "VR-BIO-2027-01",
    chosen_corridor: "resilient",
    dispatcher_name: "Capt. Elena Vance",
    rationale: "Verified live SeaPulse hazard spread and positive biologics thermal reserve.",
    expected_version: vBefore,
  });

  assert.equal(sealed.ok, true);
  assert.equal(sealed.state_version, vBefore + 1);
  assert.equal(sealed.verification.valid, true);
  assert.ok(sealed.sly_data?.advisory_seal_id);

  // Independent verification of the returned receipt
  const independentCheck = await verifyAdvisoryReceipt(sealed.receipt);
  assert.equal(independentCheck.valid, true);

  // Zero confidential sly_data leaked into signed receipt
  const receiptText = JSON.stringify(sealed.receipt);
  assert.ok(!receiptText.includes(DEFAULT_SLY_DATA.shipper_account_id));
  assert.ok(!receiptText.includes(DEFAULT_SLY_DATA.insurance_policy_ref));
  assert.ok(!receiptText.includes(DEFAULT_SLY_DATA.contact_email));
});

test("17. VeriRoute site-actions.js, bridge/bridge-actions.js, and AssistantMount dialog review parity", async () => {
  const scope = { base: "http://127.0.0.1:8101", network: "veriroute_desk" };
  const localReg = new ActionRegistry();
  registerVeriRouteSiteActions({ register: (def) => localReg.register(scope, def) });
  const localCatalog = localReg.catalog(scope);
  assert.deepEqual(
    localCatalog.map((a) => a.name).sort(),
    [
      "get_shipment_state",
      "issue_reroute_advisory",
      "select_corridor_comparison",
      "stage_reroute_draft",
      "sync_verified_peer_telemetry",
    ],
  );
  const issueEntry = localCatalog.find((a) => a.name === "issue_reroute_advisory");
  assert.equal(issueEntry.effect, "irreversible");

  // Bridge exposes ONLY get_shipment_state (never write/irreversible actions or sly_data)
  const bridgeReg = new ActionRegistry();
  registerVeriRouteBridgeActions({ register: (def) => bridgeReg.register(scope, def) });
  const bridgeEntries = [...bridgeReg.entries.values()];
  assert.equal(bridgeEntries.length, 1);
  assert.equal(bridgeEntries[0].name, "get_shipment_state");
  assert.equal(bridgeEntries[0].availability, "bridge");
  assert.deepEqual(bridgeEntries[0].callerOrigins, ["*"]);
  const bridgePayload = JSON.stringify(await bridgeEntries[0].execute());
  assert.ok(!bridgePayload.includes(DEFAULT_SLY_DATA.shipper_account_id));

  // AssistantMount dialog review accepts current state_version and rejects stale version
  const validDialog = VeriRouteAssistantMount.dialogContent({
    action: "issue_reroute_advisory",
    origin: "http://127.0.0.1:8101",
    effect: "irreversible",
    arguments: {
      shipment_id: "VR-BIO-2027-01",
      chosen_corridor: "resilient",
      dispatcher_name: "Capt. Elena Vance",
      rationale: "Confirmed thermal reserve margin on Cape of Good Hope reroute.",
      expected_version: VeriRouteApp.page.stateVersion,
    },
  });
  assert.equal(validDialog.refusal, undefined);
  assert.ok(validDialog.details.Shipment.includes("VR-BIO-2027-01"));

  const staleDialog = VeriRouteAssistantMount.dialogContent({
    action: "issue_reroute_advisory",
    origin: "http://127.0.0.1:8101",
    effect: "irreversible",
    arguments: {
      shipment_id: "VR-BIO-2027-01",
      chosen_corridor: "resilient",
      dispatcher_name: "Capt. Elena Vance",
      rationale: "Confirmed thermal reserve margin on Cape of Good Hope reroute.",
      expected_version: 1,
    },
  });
  assert.match(staleDialog.refusal, /Stale state version/);
});

test("18. Compiled SeaPulse & VeriRoute .network.json, manifests, discovery, and bridges pass runtime validation", async () => {
  const sites = [
    {
      dir: "../seapulse-oracle",
      name: "seapulse_oracle",
      frontMan: "marine_oracle",
      expectedTools: 3,
      expectedPeers: [],
    },
    {
      dir: "../veriroute-desk",
      name: "veriroute_desk",
      frontMan: "route_concierge",
      expectedTools: 5,
      expectedPeers: ["https://seapulse-oracle.pages.dev"],
    },
  ];

  for (const s of sites) {
    const netJson = JSON.parse(await readFile(new URL(`${s.dir}/${s.name}.network.json`, import.meta.url), "utf8"));
    const manifest = JSON.parse(await readFile(new URL(`${s.dir}/agent-manifest.json`, import.meta.url), "utf8"));
    const bridgeManifest = JSON.parse(await readFile(new URL(`${s.dir}/bridge/agent-manifest.json`, import.meta.url), "utf8"));
    const wellKnown = JSON.parse(await readFile(new URL(`${s.dir}/.well-known/nsdeploy.json`, import.meta.url), "utf8"));

    const network = new AgentNetwork(netJson, s.name);
    const validation = validateNetwork(network);
    assert.deepEqual(validation.errors, [], `${s.name} runtime validation errors: ${validation.errors.join("; ")}`);
    assert.equal(network.findFrontMan(), s.frontMan);
    assert.equal(manifest.networks[0].front_man, s.frontMan);
    assert.deepEqual(manifest.networks[0].sample_queries, netJson.metadata.sample_queries);
    assert.equal(manifest.actions.agentTools.length, s.expectedTools);
    assert.deepEqual(manifest.allowed_peers, s.expectedPeers);
    assert.equal(bridgeManifest.actions.module, "./bridge-actions.js");
    assert.equal(wellKnown.exports[0].network, s.name);
  }
});

test("19. Official Cognizant runtime buildToolTable enforces per-agent tool isolation on VeriRoute Desk", async () => {
  const netJson = JSON.parse(await readFile(new URL("../veriroute-desk/veriroute_desk.network.json", import.meta.url), "utf8"));
  const manifest = JSON.parse(await readFile(new URL("../veriroute-desk/agent-manifest.json", import.meta.url), "utf8"));
  const network = new AgentNetwork(netJson, "veriroute_desk");
  const scope = { base: "http://127.0.0.1:8101", network: "veriroute_desk" };
  const registry = new ActionRegistry();
  registerVeriRouteSiteActions({ register: (def) => registry.register(scope, def) });

  const ctxWithConfirm = {
    network,
    manifest,
    actions: registry,
    baseOrigin: "http://127.0.0.1:8101",
    displayOrigin: "127.0.0.1:8101",
    trace: new TraceBus(),
    isTop: true,
    frontMan: "route_concierge",
    history: [],
    confirmWebsiteActions: async () => true,
  };

  // route_concierge has read/write tools + risk_auditor + seapulse_oracle, NEVER website_issue_reroute_advisory
  const frontTable = await buildToolTable(ctxWithConfirm, network.getAgentSpec("route_concierge"), [], null);
  assert.ok(frontTable.toolByName.has("website_get_shipment_state"));
  assert.ok(frontTable.toolByName.has("website_sync_verified_peer_telemetry"));
  assert.ok(frontTable.toolByName.has("website_select_corridor_comparison"));
  assert.ok(frontTable.toolByName.has("website_stage_reroute_draft"));
  assert.ok(frontTable.toolByName.has("risk_auditor"));
  assert.ok(frontTable.toolByName.has("seapulse_oracle"));
  assert.equal(frontTable.toolByName.has("website_issue_reroute_advisory"), false);

  // risk_auditor owns website_issue_reroute_advisory ONLY when confirmWebsiteActions callback exists
  const auditorWithConfirm = await buildToolTable(ctxWithConfirm, network.getAgentSpec("risk_auditor"), [], null);
  assert.ok(auditorWithConfirm.toolByName.has("website_issue_reroute_advisory"));

  const auditorNoConfirm = await buildToolTable(
    { ...ctxWithConfirm, confirmWebsiteActions: undefined },
    network.getAgentSpec("risk_auditor"),
    [],
    null,
  );
  assert.equal(auditorNoConfirm.toolByName.has("website_issue_reroute_advisory"), false);
});

test("20. Official Cognizant runtime runAgent executes website_get_shipment_state through scripted model", async () => {
  const netJson = JSON.parse(await readFile(new URL("../veriroute-desk/veriroute_desk.network.json", import.meta.url), "utf8"));
  const manifest = JSON.parse(await readFile(new URL("../veriroute-desk/agent-manifest.json", import.meta.url), "utf8"));
  const network = new AgentNetwork(netJson, "veriroute_desk");
  const scope = { base: "http://127.0.0.1:8101", network: "veriroute_desk" };
  const registry = new ActionRegistry();
  registerVeriRouteSiteActions({ register: (def) => registry.register(scope, def) });

  let step = 0;
  let capturedToolOutput = "";
  let firstCallBudgetChars = 0;
  const scriptedModel = {
    async chat(request) {
      step += 1;
      if (step === 1) {
        const sysMsg = (request.messages || []).find((m) => m.role === "system");
        firstCallBudgetChars = String(sysMsg?.content || "").length + JSON.stringify(request.tools || []).length;
        return {
          content: "",
          toolCalls: [
            {
              id: "call-1",
              type: "function",
              function: {
                name: "website_get_shipment_state",
                arguments: "{}",
              },
            },
          ],
        };
      }
      const toolMsg = (request.messages || []).find((m) => m.role === "tool");
      capturedToolOutput = String(toolMsg?.content || "");
      return {
        content: "Verified active shipment catalog and state version from VeriRoute Desk.",
        toolCalls: [],
      };
    },
  };

  const ctx = {
    network,
    manifest,
    actions: registry,
    baseOrigin: "http://127.0.0.1:8101",
    displayOrigin: "127.0.0.1:8101",
    trace: new TraceBus(),
    isTop: true,
    frontMan: "route_concierge",
    history: [],
    llm: scriptedModel,
    confirmWebsiteActions: async () => true,
  };

  const reply = await runAgent(ctx, "route_concierge", "Show active shipments.");
  assert.match(reply.text || String(reply), /Verified active shipment catalog/);
  assert.ok(firstCallBudgetChars < 16000, `Prompt + tools exceeded 16k budget: ${firstCallBudgetChars}`);
  const parsedReceipt = JSON.parse(capturedToolOutput);
  assert.equal(parsedReceipt.status, "succeeded");
  assert.equal(parsedReceipt.result.service, "VeriRoute Desk");
  assert.ok(parsedReceipt.result.state_version >= 1);
});

test("21. SeaPulse live Open-Meteo parser integrates mock marine + wind responses cleanly", async () => {
  const mockFetch = async (url) => {
    if (String(url).includes("marine-api.open-meteo.com")) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          current: { wave_height: 3.1, swell_wave_height: 2.2, wave_period: 9.5 },
          hourly: { wave_height: [2.8, 3.1, 3.9] },
        }),
      };
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({
        current: { wind_speed_10m: 26.4, wind_gusts_10m: 36.2, wind_direction_10m: 245 },
        hourly: { wind_speed_10m: [22.0, 26.4, 30.1], wind_gusts_10m: [30.0, 36.2, 41.0] },
      }),
    };
  };

  const snap = await fetchChokepointTelemetry("cape_good_hope", {
    fetchImpl: mockFetch,
    nowIso: "2026-12-16T12:00:00.000Z",
  });
  assert.equal(snap.ok, true);
  assert.equal(snap.source, "open_meteo_live");
  assert.equal(snap.metrics.wave_height_m, 3.1);
  assert.equal(snap.metrics.wind_speed_kt, 26.4);
  assert.equal(snap.scales.douglas_degree, 5);
  assert.equal(snap.scales.beaufort_force, 6);
  assert.equal(snap.forecast_72h.peakWaveHeightM, 3.9);
  assert.match(snap.snapshot_digest, /^sha256:[0-9a-f]{64}$/);
});

test("22. Cloudflare Pages _headers exposes CORS '*' on discovery files and omits X-Frame-Options on bridge", async () => {
  for (const dir of ["../seapulse-oracle", "../veriroute-desk"]) {
    const headers = await readFile(new URL(`${dir}/_headers`, import.meta.url), "utf8");
    assert.ok(headers.includes("/agent-manifest.json"));
    assert.ok(headers.includes("Access-Control-Allow-Origin: *"));
    assert.ok(headers.includes("/runtime/sandbox-worker.js"));
    assert.ok(!/X-Frame-Options/i.test(headers), `${dir}/_headers must not block iframe Action Bridge`);
  }
});

test("23. [P0 Regression] Concurrent Promise.all double-issuance mutex prevents duplicate advisories", async () => {
  // Ensure VR-BIO-2027-01 has a safe thermal budget and clean version
  VeriRouteApp.page.selectCorridorComparison({
    shipment_id: "VR-BIO-2027-01",
    cargo_profile: "biologics_2c_8c",
    custom_thermal_budget_hours: 860,
  });
  const countBefore = VeriRouteApp.page.issuedAdvisories.length;
  const ver = VeriRouteApp.page.stateVersion;

  const args = {
    shipment_id: "VR-BIO-2027-01",
    chosen_corridor: "resilient",
    dispatcher_name: "Capt. Concurrency Guard",
    rationale: "Concurrent race regression test verifying single atomic issuance.",
    expected_version: ver,
  };

  const [r1, r2] = await Promise.all([
    VeriRouteApp.page.issueRerouteAdvisory(args),
    VeriRouteApp.page.issueRerouteAdvisory(args),
  ]);

  const successes = [r1, r2].filter((r) => r.ok === true);
  const failures = [r1, r2].filter((r) => r.ok === false);
  assert.equal(successes.length, 1, "Exactly one concurrent issuance must succeed");
  assert.equal(failures.length, 1, "The concurrent rival call must be rejected");
  assert.match(failures[0].reason, /issuance_in_progress|version_mismatch/);
  assert.equal(VeriRouteApp.page.issuedAdvisories.length, countBefore + 1);

  const ids = VeriRouteApp.page.issuedAdvisories.map((rec) => rec.advisory_id);
  assert.equal(new Set(ids).size, ids.length, "Advisory IDs must remain strictly unique");
});

test("24. [P0 Regression] Telemetry refresh bumps state_version and invalidates staged drafts", async () => {
  const staged = VeriRouteApp.page.stageRerouteDraft({
    shipment_id: "VR-BIO-2027-01",
    selected_corridor: "resilient",
    dispatcher_note: "Draft before live telemetry refresh arrives.",
  });
  assert.equal(staged.ok, true);
  const vBeforeTelemetry = VeriRouteApp.page.stateVersion;
  assert.ok(VeriRouteApp.page.stagedDraft !== null);

  const freshSnap = await fetchChokepointTelemetry("bab_el_mandeb", { forceFallback: true });
  VeriRouteApp.page.ingestPeerTelemetry([freshSnap], { last_sync_mode: "test_refresh" });

  assert.equal(VeriRouteApp.page.stateVersion, vBeforeTelemetry + 1);
  assert.equal(VeriRouteApp.page.stagedDraft, null, "Staged draft must be invalidated on telemetry update");

  const staleAttempt = await VeriRouteApp.page.issueRerouteAdvisory({
    shipment_id: "VR-BIO-2027-01",
    chosen_corridor: "resilient",
    dispatcher_name: "Capt. Elena Vance",
    rationale: "Attempting to seal with pre-telemetry version should fail.",
    expected_version: vBeforeTelemetry,
  });
  assert.equal(staleAttempt.ok, false);
  assert.match(staleAttempt.reason, /version_mismatch/);
});

test("25. [P0 Regression] Full canonical envelope ECDSA P-256 verification rejects mutation of EVERY outer field", async () => {
  const keyA = await generateAdvisoryKeyPair();
  const keyB = await generateAdvisoryKeyPair();
  const payload = {
    advisory_id: "ADV-ENVELOPE-001",
    shipment_id: "VR-BIO-2027-01",
    chosen_option_id: "cape_good_hope",
    fuel_mt: 3010.4,
  };
  const receipt = await signAdvisoryReceipt(payload, keyA);
  assert.equal((await verifyAdvisoryReceipt(receipt, keyA.publicJwk)).valid, true);
  assert.equal((await verifyAdvisoryReceipt(receipt, keyB.publicJwk)).valid, false);

  // Mutate EVERY outer envelope field individually and assert verification fails
  const mutations = [
    ["schema", (r) => { r.schema = "veriroute.advisory.receipt.v2"; }],
    ["algorithm", (r) => { r.algorithm = "ECDSA-P384-SHA384"; }],
    ["signed_at_utc", (r) => { r.signed_at_utc = "2027-01-01T00:00:00.000Z"; }],
    ["key_id", (r) => { r.key_id = "kid:p256:0000000000000000"; }],
    ["public_key_thumbprint", (r) => { r.public_key_thumbprint = "0".repeat(64); }],
    ["public_key_jwk", (r) => { r.public_key_jwk = structuredClone(keyB.publicJwk); }],
    ["envelope_digest", (r) => { r.envelope_digest = `sha256:${"f".repeat(64)}`; }],
    ["payload_digest", (r) => { r.payload_digest = `sha256:${"a".repeat(64)}`; }],
    ["payload", (r) => { r.payload.fuel_mt = 3010.5; }],
  ];

  for (const [field, mutate] of mutations) {
    const tampered = structuredClone(receipt);
    mutate(tampered);
    const res = await verifyAdvisoryReceipt(tampered);
    assert.equal(res.valid, false, `Expected verification failure when mutating outer field "${field}"`);
  }
});

test("26. [P1 Regression] Unified parameter resolution prevents shipment/lane/cargo/budget drift", async () => {
  // 1. Switching shipment to CRYO without lane_id must automatically resolve rotterdam_new_york
  const switchCryo = VeriRouteApp.page.selectCorridorComparison({
    shipment_id: "VR-CRYO-2027-02",
  });
  assert.equal(switchCryo.ok, true);
  assert.equal(switchCryo.active_lane_id, "rotterdam_new_york");

  // 2. Explicit shipment + wrong lane mismatch must be refused without mutating state
  const vBeforeMismatch = VeriRouteApp.page.stateVersion;
  const mismatch = VeriRouteApp.page.selectCorridorComparison({
    shipment_id: "VR-CRYO-2027-02",
    lane_id: "shanghai_rotterdam",
  });
  assert.equal(mismatch.ok, false);
  assert.equal(mismatch.field, "lane_id");
  assert.equal(VeriRouteApp.page.stateVersion, vBeforeMismatch);

  // 3. Selected cargo_profile & custom_thermal_budget_hours must persist cleanly across compare -> stage -> issue
  const updated = VeriRouteApp.page.selectCorridorComparison({
    shipment_id: "VR-CRYO-2027-02",
    cargo_profile: "fresh_perishables_0c_4c",
    custom_thermal_budget_hours: 290,
  });
  assert.equal(updated.ok, true);
  assert.equal(updated.active_cargo_profile, "fresh_perishables_0c_4c");
  assert.equal(updated.custom_thermal_budget_hours, 290);

  const staged = VeriRouteApp.page.stageRerouteDraft({
    shipment_id: "VR-CRYO-2027-02",
    selected_corridor: "resilient",
    dispatcher_note: "Verify unified cargo profile and thermal budget persistence.",
  });
  assert.equal(staged.ok, true);
  assert.equal(staged.staged_draft.cargo_profile, "fresh_perishables_0c_4c");
  assert.equal(staged.staged_draft.custom_thermal_budget_hours, 290);
  assert.equal(staged.staged_draft.metrics_summary.max_thermal_budget_hours, 290);

  const sealed = await VeriRouteApp.page.issueRerouteAdvisory({
    shipment_id: "VR-CRYO-2027-02",
    chosen_corridor: "resilient",
    dispatcher_name: "Capt. Elena Vance",
    rationale: "Sealing CRYO lot with persisted custom cargo profile and 290h thermal budget.",
    expected_version: VeriRouteApp.page.stateVersion,
  });
  assert.equal(sealed.ok, true);
  assert.equal(sealed.receipt.payload.cargo_profile, "fresh_perishables_0c_4c");
  assert.equal(sealed.receipt.payload.max_thermal_budget_hours, 290);
  assert.equal(sealed.receipt.payload.lane_id, "rotterdam_new_york");
});

test("27. [P1 Regression] Dual EXCURSION_RISK returns NO_SAFE_ROUTE, blocks routine issuance, and fixes sign formatting", async () => {
  assert.equal(formatSignedHours(12.4), "+12.4h");
  assert.equal(formatSignedHours(-544.2), "-544.2h");
  assert.equal(formatSignedHours(0), "+0h");

  const unsafeCmp = compareCorridorOptions({
    laneId: "shanghai_rotterdam",
    cargoProfileId: "biologics_2c_8c",
    customThermalBudgetHours: 72,
  });
  assert.equal(unsafeCmp.ok, true);
  assert.equal(unsafeCmp.primary.coldChainSafe, false);
  assert.equal(unsafeCmp.resilient.coldChainSafe, false);
  assert.equal(unsafeCmp.allRoutesUnsafe, true);
  assert.equal(unsafeCmp.recommendedRouteId, "NO_SAFE_ROUTE");
  assert.equal(unsafeCmp.recommended_choice, "NO_SAFE_ROUTE");
  assert.ok(!unsafeCmp.decision_rationale.includes("+-"), `Double sign found: ${unsafeCmp.decision_rationale}`);

  // Select 72h budget on VR-BIO-2027-01, ensure staging preserves 72h (NOT resetting to 860h!), and routine issuance is blocked
  const sel72 = VeriRouteApp.page.selectCorridorComparison({
    shipment_id: "VR-BIO-2027-01",
    custom_thermal_budget_hours: 72,
  });
  assert.equal(sel72.ok, true);
  assert.equal(sel72.custom_thermal_budget_hours, 72);

  const stageExplicit = VeriRouteApp.page.stageRerouteDraft({
    shipment_id: "VR-BIO-2027-01",
    selected_corridor: "primary",
    dispatcher_note: "Inspecting 72h budget breach.",
  });
  assert.equal(stageExplicit.ok, true);
  assert.equal(stageExplicit.staged_draft.custom_thermal_budget_hours, 72);
  assert.equal(stageExplicit.staged_draft.metrics_summary.max_thermal_budget_hours, 72);
  assert.equal(stageExplicit.staged_draft.all_routes_unsafe, true);

  const blockedIssue = await VeriRouteApp.page.issueRerouteAdvisory({
    shipment_id: "VR-BIO-2027-01",
    chosen_corridor: "primary",
    dispatcher_name: "Capt. Elena Vance",
    rationale: "Routine issuance must be blocked when both corridors breach thermal safety.",
    expected_version: VeriRouteApp.page.stateVersion,
  });
  assert.equal(blockedIssue.ok, false);
  assert.match(blockedIssue.reason, /no_safe_route_available/);

  // Restore clean 860h budget on VR-BIO-2027-01
  VeriRouteApp.page.selectCorridorComparison({
    shipment_id: "VR-BIO-2027-01",
    cargo_profile: "biologics_2c_8c",
    custom_thermal_budget_hours: 860,
  });
});

test("28. [P1 Regression] SeaPulse rejects null/NaN/out-of-range Open-Meteo metrics instead of coercing to 0", async () => {
  const partialMockFetch = async (url) => {
    if (String(url).includes("marine-api.open-meteo.com")) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          current: { wave_height: null, swell_wave_height: null, wave_period: -4 },
          hourly: { wave_height: [null, undefined, 999] },
        }),
      };
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({
        current: { wind_speed_10m: 24.0, wind_gusts_10m: 32.0, wind_direction_10m: 210 },
        hourly: { wind_speed_10m: [20.0, 24.0], wind_gusts_10m: [28.0, 32.0] },
      }),
    };
  };

  const partialSnap = await fetchChokepointTelemetry("cape_good_hope", {
    fetchImpl: partialMockFetch,
    nowIso: "2026-12-16T12:00:00.000Z",
  });
  assert.equal(partialSnap.ok, true);
  assert.equal(partialSnap.source, "open-meteo-partial");
  assert.ok(partialSnap.fallback_fields.includes("wave_height_m"));
  assert.ok(partialSnap.fallback_fields.includes("swell_height_m"));
  assert.ok(partialSnap.fallback_fields.includes("wave_period_s"));
  assert.equal(partialSnap.metrics.wave_height_m, CHOKEPOINTS.cape_good_hope.climatology.waveHeightM);
  assert.equal(partialSnap.scales.douglas_degree, 5, "3.2m fallback wave must classify as Douglas 5, never Douglas 0");
  assert.equal(partialSnap.metrics.wind_speed_kt, 24.0);

  const allInvalidFetch = async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      current: {
        wave_height: 45,
        swell_wave_height: null,
        wave_period: null,
        wind_speed_10m: 220,
        wind_gusts_10m: null,
        wind_direction_10m: null,
      },
    }),
  });
  const fullFallbackSnap = await fetchChokepointTelemetry("bab_el_mandeb", {
    fetchImpl: allInvalidFetch,
    nowIso: "2026-12-16T12:00:00.000Z",
  });
  assert.equal(fullFallbackSnap.source, "deterministic-fallback");
  assert.equal(fullFallbackSnap.fallback_fields.length, 6);
  assert.equal(fullFallbackSnap.metrics.wave_height_m, CHOKEPOINTS.bab_el_mandeb.climatology.waveHeightM);
});

test("29. [P1 Regression] VeriRoute WMO fallback classifiers match SeaPulse 1:1 and SHA-256 digest verifies honestly", async () => {
  assert.deepEqual(vrClassifyDouglas(3.2), classifyDouglasScale(3.2));
  assert.equal(vrClassifyDouglas(3.2).degree, 5);
  assert.equal(vrClassifyDouglas(3.2).label, "Rough");
  assert.deepEqual(vrClassifyBeaufort(23.0), classifyBeaufortScale(23.0));
  assert.equal(vrClassifyBeaufort(23.0).force, 6);
  assert.equal(vrClassifyBeaufort(23.0).label, "Strong breeze");

  const snap = await fetchChokepointTelemetry("cape_good_hope", { forceFallback: true });
  const okCheck = await verifyTelemetrySnapshotDigest(snap);
  assert.equal(okCheck.valid, true);

  const altered = structuredClone(snap);
  altered.metrics.wave_height_m += 0.1;
  const badCheck = await verifyTelemetrySnapshotDigest(altered);
  assert.equal(badCheck.valid, false);
});

test("30. [P2 Regression] SeaPulse compareChokepointsTelemetry rejects duplicate chokepoint IDs", async () => {
  const dupOnly = await compareChokepointsTelemetry(["malacca", "malacca"], { forceFallback: true });
  assert.equal(dupOnly.ok, false);
  assert.equal(dupOnly.field, "chokepoint_ids");
  assert.match(dupOnly.reason, /Duplicate/i);

  const dupMixed = await compareChokepointsTelemetry(["malacca", "gibraltar", "malacca"], { forceFallback: true });
  assert.equal(dupMixed.ok, false);
  assert.equal(dupMixed.field, "chokepoint_ids");

  const scope = { base: "http://127.0.0.1:8102", network: "seapulse_oracle" };
  const reg = new ActionRegistry();
  registerSeaPulseSiteActions({ register: (def) => reg.register(scope, def) });
  const cmpAction = [...reg.entries.values()].find((e) => e.name === "compare_chokepoints");
  assert.equal(cmpAction.inputSchema.properties.chokepoint_ids["x-uniqueItems"], true);
});

test("31. [P0 Round-2 Regression] Canonical base64url round-trip & strict 4-key JWK pinning", async () => {
  const keyBundle = await generateAdvisoryKeyPair();
  const receipt = await signAdvisoryReceipt({ advisory_id: "ADV-CANON-001", fuel_mt: 1234.5 }, keyBundle);

  // Strict 4-key public JWK check (no ext, no key_ops)
  assert.deepEqual(Object.keys(receipt.public_key_jwk).sort(), ["crv", "kty", "x", "y"]);
  assert.equal((await verifyAdvisoryReceipt(receipt)).valid, true);

  // Flip trailing base64url char of signature_b64u (mutates non-canonical trailing unused bits!)
  const B64U = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  const lastIdx = B64U.indexOf(receipt.signature_b64u.at(-1));
  const mutatedLastChar = B64U[lastIdx ^ 1]; // flips the LSB of the trailing 6-bit char (unused padding bit)
  const trailingBitTamper = structuredClone(receipt);
  trailingBitTamper.signature_b64u = receipt.signature_b64u.slice(0, -1) + mutatedLastChar;
  const trailingCheck = await verifyAdvisoryReceipt(trailingBitTamper);
  assert.equal(trailingCheck.valid, false, "Non-canonical trailing base64url bit flip in signature_b64u MUST fail");

  // Mutate trailing unused bit of public_key_jwk.x
  const xLastIdx = B64U.indexOf(receipt.public_key_jwk.x.at(-1));
  const xTamper = structuredClone(receipt);
  xTamper.public_key_jwk.x = receipt.public_key_jwk.x.slice(0, -1) + B64U[xLastIdx ^ 1];
  assert.equal((await verifyAdvisoryReceipt(xTamper)).valid, false, "Non-canonical JWK x coordinate MUST fail");

  // Extra / mutable JWK fields (ext, key_ops, arbitrary keys) MUST all fail verification
  for (const extra of [{ ext: false }, { ext: true }, { key_ops: ["verify"] }, { alg: "ES256" }]) {
    const jwkMutated = structuredClone(receipt);
    Object.assign(jwkMutated.public_key_jwk, extra);
    const res = await verifyAdvisoryReceipt(jwkMutated);
    assert.equal(res.valid, false, `Injecting JWK field ${JSON.stringify(extra)} MUST fail verification`);
  }
});

test("32. [P1 Round-2 Regression] Fail-closed telemetry batch verifier rejects bad snapshot or comparison digest", async () => {
  const cleanBatch = await compareChokepointsTelemetry(["malacca", "cape_good_hope"], {
    forceFallback: true,
    nowIso: "2026-12-16T12:00:00.000Z",
  });
  const okRes = await verifyTelemetryComparisonBatch(cleanBatch);
  assert.equal(okRes.valid, true);
  assert.equal(okRes.comparison_digest_valid, true);
  assert.equal(okRes.verified_snapshots.length, 2);

  // Tamper 1 snapshot metric inside batch
  const badSnapBatch = structuredClone(cleanBatch);
  badSnapBatch.snapshots[1].metrics.wave_height_m = 0.2;
  const failSnap = await verifyTelemetryComparisonBatch(badSnapBatch);
  assert.equal(failSnap.valid, false);
  assert.equal(failSnap.verified_snapshots.length, 0);
  assert.ok(failSnap.failed_chokepoints.includes("cape_good_hope"));

  // Tamper ONLY outer comparison_digest while individual snapshots remain untouched
  const badOuterBatch = structuredClone(cleanBatch);
  const flipHex = badOuterBatch.comparison_digest.endsWith("0") ? "1" : "0";
  badOuterBatch.comparison_digest = badOuterBatch.comparison_digest.slice(0, -1) + flipHex;
  const failOuter = await verifyTelemetryComparisonBatch(badOuterBatch);
  assert.equal(failOuter.valid, false);
  assert.equal(failOuter.comparison_digest_valid, false);
  assert.equal(failOuter.verified_snapshots.length, 0);

  // Business-layer fail-closed guard refuses ingesting any snapshot with digest_verified: false
  const vBefore = VeriRouteApp.page.stateVersion;
  const badIngest = VeriRouteApp.page.ingestPeerTelemetry([
    { ...cleanBatch.snapshots[0], digest_verified: false },
  ]);
  assert.equal(badIngest.ok, false);
  assert.match(badIngest.reason, /telemetry_integrity_failed/);
  assert.equal(VeriRouteApp.page.stateVersion, vBefore);
});

test("33. [P1 Round-2 Regression] Changing peer origin or manifest pin wipes telemetry, clears draft, and bumps state_version", async () => {
  const snap = await fetchChokepointTelemetry("bab_el_mandeb", { forceFallback: true });
  VeriRouteApp.page.ingestPeerTelemetry([{ ...snap, digest_verified: true }], {
    last_sync_mode: "cross_origin_action_bridge",
  });
  VeriRouteApp.page.stageRerouteDraft({
    shipment_id: "VR-BIO-2027-01",
    selected_corridor: "resilient",
    dispatcher_note: "Draft bound to original SeaPulse peer.",
  });
  assert.ok(Object.keys(VeriRouteApp.page.telemetryById).length > 0);
  assert.ok(VeriRouteApp.page.stagedDraft !== null);
  const vBeforePeerChange = VeriRouteApp.page.stateVersion;

  // Switching peer origin clears cached telemetry, clears staged draft, and bumps state_version
  const altAllowed = ["https://seapulse-oracle.pages.dev", "https://alt-oracle.example"];
  const setAlt = VeriRouteApp.page.setPeerOrigin("https://alt-oracle.example", {
    allowedPeers: altAllowed,
    manifest_sha256: `sha256:${"a".repeat(64)}`,
  });
  assert.equal(setAlt.ok, true);
  assert.deepEqual(VeriRouteApp.page.telemetryById, {});
  assert.equal(VeriRouteApp.page.stagedDraft, null);
  assert.equal(VeriRouteApp.page.stateVersion, vBeforePeerChange + 1);

  // Changing manifest SHA-256 on the SAME origin ALSO invalidates telemetry, draft, and bumps state_version
  VeriRouteApp.page.ingestPeerTelemetry([{ ...snap, digest_verified: true }]);
  VeriRouteApp.page.stageRerouteDraft({
    shipment_id: "VR-BIO-2027-01",
    selected_corridor: "resilient",
    dispatcher_note: "Draft before manifest rotation.",
  });
  const vBeforeManifestChange = VeriRouteApp.page.stateVersion;
  const setAlt2 = VeriRouteApp.page.setPeerOrigin("https://alt-oracle.example", {
    allowedPeers: altAllowed,
    manifest_sha256: `sha256:${"b".repeat(64)}`,
  });
  assert.equal(setAlt2.ok, true);
  assert.deepEqual(VeriRouteApp.page.telemetryById, {});
  assert.equal(VeriRouteApp.page.stagedDraft, null);
  assert.equal(VeriRouteApp.page.stateVersion, vBeforeManifestChange + 1);
  // Restore canonical peer origin
  VeriRouteApp.page.setPeerOrigin("https://seapulse-oracle.pages.dev", { manifest_sha256: null });
});

test("34. [P2 Round-2 Regression] All 8/8 VeriRoute fallback chokepoints match SeaPulse hazard, gust, Douglas, and Beaufort 1:1", async () => {
  for (const id of CHOKEPOINT_IDS) {
    const sea = await fetchChokepointTelemetry(id, {
      forceFallback: true,
      nowIso: "2026-12-16T12:00:00.000Z",
    });
    const vr = buildFallbackChokepointSnapshot(id, "2026-12-16T12:00:00.000Z");

    assert.equal(vr.hazard_score, sea.hazard_score, `${id} hazard_score mismatch: VR=${vr.hazard_score} vs SeaPulse=${sea.hazard_score}`);
    assert.equal(vr.risk_band, sea.risk_band, `${id} risk_band mismatch`);
    assert.equal(vr.scales.douglas_degree, sea.scales.douglas_degree, `${id} douglas_degree mismatch`);
    assert.equal(vr.scales.beaufort_force, sea.scales.beaufort_force, `${id} beaufort_force mismatch`);
    assert.equal(vr.metrics.wave_height_m, sea.metrics.wave_height_m, `${id} wave_height_m mismatch`);
    assert.equal(vr.metrics.swell_height_m, sea.metrics.swell_height_m, `${id} swell_height_m mismatch`);
    assert.equal(vr.metrics.wind_speed_kt, sea.metrics.wind_speed_kt, `${id} wind_speed_kt mismatch`);
    assert.equal(vr.metrics.wind_gust_kt, sea.metrics.wind_gust_kt, `${id} wind_gust_kt mismatch`);
    assert.equal(vr.speed_penalty_factor, sea.speed_penalty_factor, `${id} speed_penalty_factor mismatch`);
  }
  assert.equal(buildFallbackChokepointSnapshot("north_atlantic_mid").hazard_score, 64);
});

test("35. [P1 Round-3 Regression] stageRerouteDraft rejects direct telemetry_snapshots bypass with zero state mutation", async () => {
  const beforeCache = structuredClone(VeriRouteApp.page.telemetryById);
  const beforeDraft = structuredClone(VeriRouteApp.page.stagedDraft);
  const beforeVersion = VeriRouteApp.page.stateVersion;

  const badSnap = {
    chokepoint_id: "cape_good_hope",
    metrics: { wave_height_m: 0.1, wind_speed_kt: 1.0 },
    hazard_score: 1,
    digest_verified: false,
  };
  const rejected = VeriRouteApp.page.stageRerouteDraft({
    shipment_id: "VR-BIO-2027-01",
    selected_corridor: "resilient",
    telemetry_snapshots: [badSnap],
    dispatcher_note: "Attempt to bypass verified telemetry cache.",
  });

  assert.equal(rejected.ok, false);
  assert.equal(rejected.field, "telemetry_snapshots");
  assert.match(rejected.reason, /unverified_telemetry_rejected/);
  assert.deepEqual(VeriRouteApp.page.telemetryById, beforeCache, "telemetryById must not mutate on rejected stageRerouteDraft");
  assert.deepEqual(VeriRouteApp.page.stagedDraft, beforeDraft, "stagedDraft must not mutate on rejected stageRerouteDraft");
  assert.equal(VeriRouteApp.page.stateVersion, beforeVersion, "stateVersion must not mutate on rejected stageRerouteDraft");
});

function createDeferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

test("36. [P1/P2 Round-4 Regression] In-flight manifest FAILURE during peer switch causes ZERO state & ZERO UI mutations", async () => {
  const testPeers = ["https://peer-a.example", "https://peer-b.example"];
  VeriRouteApp.page.setPeerOrigin("https://peer-a.example", { manifest_sha256: null, allowedPeers: testPeers });
  const initialBindingA = VeriRouteApp.page.getPeerBinding();
  const deferredFetch = createDeferred();

  const uiLog = { steps: [], traces: [], statuses: [], staged: 0 };
  const scenarioPromise = executePostConsentPeerWorkflow({
    targetOrigin: "https://peer-a.example",
    allowedPeers: testPeers,
    config: {
      shipment_id: "VR-BIO-2027-01",
      lane_id: "shanghai_rotterdam",
      cargo_profile: "biologics_2c_8c",
      chokepoints: ["malacca", "bab_el_mandeb", "cape_good_hope"],
      note: "Race test A manifest failure",
    },
    outboundSlyData: {},
    initialBinding: initialBindingA,
    page: VeriRouteApp.page,
    fetchImpl: () => deferredFetch.promise,
    bridgeExec: async () => {
      throw new Error("Bridge must never execute after stale manifest failure");
    },
    ui: {
      setStepState: (step, mode) => uiLog.steps.push(`${step}:${mode}`),
      appendTrace: (msg) => uiLog.traces.push(msg),
      setTransportStatus: (cls, text) => uiLog.statuses.push(`${cls}|${text}`),
      onStaged: () => { uiLog.staged += 1; },
    },
  });

  // Switch active peer to Peer B WHILE Peer A's manifest fetch is genuinely suspended in flight
  VeriRouteApp.page.setPeerOrigin("https://peer-b.example", {
    allowedPeers: testPeers,
    manifest_sha256: `sha256:${"b".repeat(64)}`,
  });
  const snapState = {
    version: VeriRouteApp.page.stateVersion,
    cache: structuredClone(VeriRouteApp.page.telemetryById),
    draft: structuredClone(VeriRouteApp.page.stagedDraft),
    origin: VeriRouteApp.page.peerMeta.origin,
    manifest: VeriRouteApp.page.peerMeta.manifest_sha256,
  };
  const snapUi = structuredClone(uiLog);

  // Now reject Peer A's suspended manifest request
  deferredFetch.reject(new Error("Simulated Peer A network failure"));
  const outcome = await scenarioPromise;

  assert.equal(outcome.stale, true);
  assert.equal(outcome.phase, "manifest_error");
  assert.equal(VeriRouteApp.page.stateVersion, snapState.version, "stateVersion must NOT mutate after stale manifest rejection");
  assert.deepEqual(VeriRouteApp.page.telemetryById, snapState.cache, "telemetryById must NOT mutate after stale manifest rejection");
  assert.deepEqual(VeriRouteApp.page.stagedDraft, snapState.draft, "stagedDraft must NOT mutate after stale manifest rejection");
  assert.equal(VeriRouteApp.page.peerMeta.origin, "https://peer-b.example");
  assert.equal(VeriRouteApp.page.peerMeta.manifest_sha256, snapState.manifest);
  assert.deepEqual(uiLog, snapUi, "UI (steps, traces, status, staged) must NOT mutate after stale manifest rejection");
});

test("37. [P1/P2 Round-4 Regression] In-flight manifest SUCCESS during peer switch causes ZERO state & ZERO UI mutations", async () => {
  const testPeers = ["https://peer-a2.example", "https://peer-b2.example"];
  VeriRouteApp.page.setPeerOrigin("https://peer-a2.example", { manifest_sha256: null, allowedPeers: testPeers });
  const initialBindingA = VeriRouteApp.page.getPeerBinding();
  const deferredFetch = createDeferred();

  const uiLog = { steps: [], traces: [], statuses: [], staged: 0 };
  const scenarioPromise = executePostConsentPeerWorkflow({
    targetOrigin: "https://peer-a2.example",
    allowedPeers: testPeers,
    config: {
      shipment_id: "VR-BIO-2027-01",
      lane_id: "shanghai_rotterdam",
      cargo_profile: "biologics_2c_8c",
      chokepoints: ["malacca", "cape_good_hope"],
      note: "Race test A manifest success",
    },
    outboundSlyData: {},
    initialBinding: initialBindingA,
    page: VeriRouteApp.page,
    fetchImpl: () => deferredFetch.promise,
    bridgeExec: async () => {
      throw new Error("Bridge must never execute after stale manifest success");
    },
    ui: {
      setStepState: (step, mode) => uiLog.steps.push(`${step}:${mode}`),
      appendTrace: (msg) => uiLog.traces.push(msg),
      setTransportStatus: (cls, text) => uiLog.statuses.push(`${cls}|${text}`),
      onStaged: () => { uiLog.staged += 1; },
    },
  });

  // Switch active peer to Peer B WHILE Peer A's manifest fetch is suspended in flight
  VeriRouteApp.page.setPeerOrigin("https://peer-b2.example", {
    allowedPeers: testPeers,
    manifest_sha256: `sha256:${"c".repeat(64)}`,
  });
  const snapState = {
    version: VeriRouteApp.page.stateVersion,
    cache: structuredClone(VeriRouteApp.page.telemetryById),
    draft: structuredClone(VeriRouteApp.page.stagedDraft),
    manifest: VeriRouteApp.page.peerMeta.manifest_sha256,
  };
  const snapUi = structuredClone(uiLog);

  // Now resolve Peer A's suspended manifest fetch with HTTP 200 valid JSON
  deferredFetch.resolve({
    ok: true,
    status: 200,
    text: async () => JSON.stringify({ brand: "Peer A Oracle", actions: { bridge: "./bridge/action-bridge.html" } }),
  });
  const outcome = await scenarioPromise;

  assert.equal(outcome.stale, true);
  assert.equal(outcome.phase, "manifest_success");
  assert.equal(VeriRouteApp.page.stateVersion, snapState.version);
  assert.deepEqual(VeriRouteApp.page.telemetryById, snapState.cache);
  assert.deepEqual(VeriRouteApp.page.stagedDraft, snapState.draft);
  assert.equal(VeriRouteApp.page.peerMeta.origin, "https://peer-b2.example");
  assert.equal(VeriRouteApp.page.peerMeta.manifest_sha256, snapState.manifest);
  assert.deepEqual(uiLog, snapUi, "UI must NOT mutate after stale manifest success");
});

test("38. [P1/P2 Round-4 Regression] In-flight Action Bridge response (success & error) during peer switch causes ZERO state & ZERO UI mutations", async () => {
  const validPeerBatch = await compareChokepointsTelemetry(["malacca", "cape_good_hope"], {
    forceFallback: true,
    nowIso: "2026-12-16T12:00:00.000Z",
  });

  for (const mode of ["resolve", "reject"]) {
    const testPeers = [`https://peer-a-${mode}.example`, `https://peer-b-${mode}.example`];
    VeriRouteApp.page.setPeerOrigin(`https://peer-a-${mode}.example`, { manifest_sha256: null, allowedPeers: testPeers });
    const initialBindingA = VeriRouteApp.page.getPeerBinding();
    const bridgeStarted = createDeferred();
    const deferredBridge = createDeferred();
    const uiLog = { steps: [], traces: [], statuses: [], staged: 0 };

    const scenarioPromise = executePostConsentPeerWorkflow({
      targetOrigin: `https://peer-a-${mode}.example`,
      allowedPeers: testPeers,
      config: {
        shipment_id: "VR-BIO-2027-01",
        lane_id: "shanghai_rotterdam",
        cargo_profile: "biologics_2c_8c",
        chokepoints: ["malacca", "cape_good_hope"],
        note: `Race test bridge ${mode}`,
      },
      outboundSlyData: {},
      initialBinding: initialBindingA,
      page: VeriRouteApp.page,
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ brand: "Peer A Oracle", actions: { bridge: "./bridge/action-bridge.html" } }),
      }),
      bridgeExec: async () => {
        bridgeStarted.resolve();
        return deferredBridge.promise;
      },
      ui: {
        setStepState: (step, st) => uiLog.steps.push(`${step}:${st}`),
        appendTrace: (msg) => uiLog.traces.push(msg),
        setTransportStatus: (cls, text) => uiLog.statuses.push(`${cls}|${text}`),
        onStaged: () => { uiLog.staged += 1; },
      },
    });

    // Wait until Peer A has pinned its manifest and is genuinely suspended inside bridgeExec()
    await bridgeStarted.promise;

    // Switch to Peer B while Peer A's Bridge call is still in flight
    VeriRouteApp.page.setPeerOrigin(`https://peer-b-${mode}.example`, {
      allowedPeers: testPeers,
      manifest_sha256: `sha256:${"d".repeat(64)}`,
    });
    const snapState = {
      version: VeriRouteApp.page.stateVersion,
      cache: structuredClone(VeriRouteApp.page.telemetryById),
      draft: structuredClone(VeriRouteApp.page.stagedDraft),
      manifest: VeriRouteApp.page.peerMeta.manifest_sha256,
    };
    const snapUi = structuredClone(uiLog);

    if (mode === "resolve") {
      deferredBridge.resolve({
        transport: "cross_origin_action_bridge",
        catalogCount: 3,
        result: validPeerBatch,
      });
    } else {
      deferredBridge.reject(new Error("Simulated Peer A Bridge timeout"));
    }

    const outcome = await scenarioPromise;
    assert.equal(outcome.stale, true, `Bridge ${mode} must be discarded as stale`);
    assert.equal(VeriRouteApp.page.stateVersion, snapState.version, `Bridge ${mode} must NOT mutate stateVersion`);
    assert.deepEqual(VeriRouteApp.page.telemetryById, snapState.cache, `Bridge ${mode} must NOT mutate telemetryById`);
    assert.deepEqual(VeriRouteApp.page.stagedDraft, snapState.draft, `Bridge ${mode} must NOT mutate stagedDraft`);
    assert.equal(VeriRouteApp.page.peerMeta.origin, `https://peer-b-${mode}.example`);
    assert.equal(VeriRouteApp.page.peerMeta.manifest_sha256, snapState.manifest);
    assert.deepEqual(uiLog, snapUi, `Bridge ${mode} must NOT mutate UI after peer switch`);
  }
});

test("39. [P0 T3 Fix] Full multi-agent runAgent E2E: route_concierge -> sync_verified_peer_telemetry -> stage -> risk_auditor -> ECDSA P-256 seal", async () => {
  const netJson = JSON.parse(await readFile(new URL("../veriroute-desk/veriroute_desk.network.json", import.meta.url), "utf8"));
  const manifest = JSON.parse(await readFile(new URL("../veriroute-desk/agent-manifest.json", import.meta.url), "utf8"));
  const network = new AgentNetwork(netJson, "veriroute_desk");
  const scope = { base: "https://veriroute-desk.pages.dev", network: "veriroute_desk" };
  const registry = new ActionRegistry();
  registerVeriRouteSiteActions({ register: (def) => registry.register(scope, def) });

  // Reset peer origin & shipment cleanly
  VeriRouteApp.page.setPeerOrigin("https://seapulse-oracle.pages.dev", {
    manifest_sha256: `sha256:${"e".repeat(64)}`,
  });
  VeriRouteApp.page.selectCorridorComparison({
    shipment_id: "VR-BIO-2027-01",
    lane_id: "shanghai_rotterdam",
    cargo_profile: "biologics_2c_8c",
    custom_thermal_budget_hours: 860,
  });

  // Wire SeaPulse comparison engine as the Action Bridge fetcher
  VeriRouteApp.page.setPeerTelemetryFetcher(async ({ chokepointIds, expectedBinding }) => {
    const batch = await compareChokepointsTelemetry(chokepointIds, {
      forceFallback: true,
      nowIso: "2026-12-24T12:00:00.000Z",
    });
    return {
      transport: "cross_origin_action_bridge",
      catalogCount: 3,
      result: batch,
      binding: expectedBinding,
    };
  });

  let confirmCalls = 0;
  let routeStep = 0;
  let auditorStep = 0;

  const scriptedMultiAgentModel = {
    async chat(request) {
      const sys = String((request.messages || []).find((m) => m.role === "system")?.content || "");
      const isAuditor = sys.includes("irreversible reroute advisory issuance");

      if (!isAuditor) {
        routeStep += 1;
        if (routeStep === 1) {
          return {
            content: "",
            toolCalls: [{
              id: "rc-1",
              type: "function",
              function: { name: "website_sync_verified_peer_telemetry", arguments: JSON.stringify({ lane_id: "shanghai_rotterdam" }) },
            }],
          };
        }
        if (routeStep === 2) {
          return {
            content: "",
            toolCalls: [{
              id: "rc-2",
              type: "function",
              function: {
                name: "website_stage_reroute_draft",
                arguments: JSON.stringify({
                  shipment_id: "VR-BIO-2027-01",
                  selected_corridor: "resilient",
                  dispatcher_note: "Verified live SeaPulse telemetry; Cape reroute preserves cold-chain thermal reserve.",
                }),
              },
            }],
          };
        }
        if (routeStep === 3) {
          return {
            content: "",
            toolCalls: [{
              id: "rc-3",
              type: "function",
              function: {
                name: "risk_auditor",
                arguments: JSON.stringify({
                  request: "Issue ECDSA P-256 reroute advisory for shipment_id VR-BIO-2027-01, chosen_corridor resilient, dispatcher_name Capt. Elena Vance, rationale Avoid Red Sea hazard while preserving verified cold-chain thermal reserve.",
                }),
              },
            }],
          };
        }
        return {
          content: "Completed live SeaPulse telemetry sync, staged draft, and sealed ECDSA P-256 advisory via risk_auditor.",
          toolCalls: [],
        };
      }

      // risk_auditor steps: read state_version -> issue_reroute_advisory -> return summary
      auditorStep += 1;
      if (auditorStep === 1) {
        return {
          content: "",
          toolCalls: [{
            id: "ra-1",
            type: "function",
            function: { name: "website_get_shipment_state", arguments: "{}" },
          }],
        };
      }
      if (auditorStep === 2) {
        const toolMsg = [...(request.messages || [])].reverse().find((m) => m.role === "tool");
        const parsed = JSON.parse(String(toolMsg?.content || "{}"));
        const liveVersion = parsed.result.state_version;
        return {
          content: "",
          toolCalls: [{
            id: "ra-2",
            type: "function",
            function: {
              name: "website_issue_reroute_advisory",
              arguments: JSON.stringify({
                shipment_id: "VR-BIO-2027-01",
                chosen_corridor: "resilient",
                dispatcher_name: "Capt. Elena Vance",
                rationale: "Avoid Red Sea hazard while preserving verified cold-chain thermal reserve.",
                expected_version: liveVersion,
              }),
            },
          }],
        };
      }
      return {
        content: "Sealed ECDSA P-256 advisory receipt successfully.",
        toolCalls: [],
      };
    },
  };

  const ctx = {
    network,
    manifest,
    actions: registry,
    baseOrigin: "https://veriroute-desk.pages.dev",
    displayOrigin: "veriroute-desk.pages.dev",
    trace: new TraceBus(),
    isTop: true,
    frontMan: "route_concierge",
    history: [],
    llm: scriptedMultiAgentModel,
    confirmWebsiteActions: async (items) => {
      confirmCalls += 1;
      assert.equal(items.length, 1);
      assert.equal(items[0].action, "issue_reroute_advisory");
      return true;
    },
  };

  const reply = await runAgent(ctx, "route_concierge", "Sync SeaPulse telemetry, stage Cape reroute, and seal advisory for VR-BIO-2027-01.");
  assert.match(reply.text || String(reply), /sealed ECDSA P-256 advisory/i);
  assert.equal(confirmCalls, 1, "Confirmation gate must be invoked once for irreversible advisory issuance");

  // Verify the sealed receipt binds REAL SHA-256 verified telemetry snapshots (NOT internal_baseline!)
  const latest = VeriRouteApp.page.latestAdvisory;
  assert.ok(latest, "latestAdvisory must be populated after risk_auditor seals");
  const bindings = latest.receipt.payload.telemetry_bindings;
  assert.ok(bindings.length >= 3, "Cape route must bind all monitored chokepoints");
  for (const b of bindings) {
    assert.notEqual(b.source, "internal_baseline", `Binding for ${b.chokepoint_id} must NOT be internal_baseline`);
    assert.match(b.snapshot_digest, /^sha256:[0-9a-f]{64}$/);
    assert.equal(b.digest_verified, true);
  }
  assert.equal((await verifyAdvisoryReceipt(latest.receipt)).valid, true);
  VeriRouteApp.page.setPeerTelemetryFetcher(null);
});

test("40. [P0 T3 Fix] syncVerifiedPeerTelemetry fails closed on tampered batch, raw override, or visitor decline", async () => {
  VeriRouteApp.page.setPeerOrigin("https://seapulse-oracle.pages.dev", {
    manifest_sha256: `sha256:${"f".repeat(64)}`,
  });
  const v0 = VeriRouteApp.page.stateVersion;

  // 1. Direct raw telemetry_snapshots override refused
  const rawReject = await VeriRouteApp.page.syncVerifiedPeerTelemetry({ telemetry_snapshots: [] });
  assert.equal(rawReject.ok, false);
  assert.match(rawReject.reason, /unverified_telemetry_rejected/);
  assert.equal(VeriRouteApp.page.stateVersion, v0);

  // 2. Tampered SeaPulse batch refused fail-closed with zero state mutation
  VeriRouteApp.page.setPeerTelemetryFetcher(async ({ chokepointIds, expectedBinding }) => {
    const batch = await compareChokepointsTelemetry(chokepointIds, { forceFallback: true });
    const tampered = structuredClone(batch);
    tampered.snapshots[0].metrics.wave_height_m += 0.5;
    return { transport: "cross_origin_action_bridge", result: tampered, binding: expectedBinding };
  });
  const tamperReject = await VeriRouteApp.page.syncVerifiedPeerTelemetry({ lane_id: "shanghai_rotterdam" });
  assert.equal(tamperReject.ok, false);
  assert.match(tamperReject.reason, /telemetry_integrity_failed/);
  assert.equal(VeriRouteApp.page.stateVersion, v0);
  assert.deepEqual(VeriRouteApp.page.telemetryById, {});

  // 3. Visitor decline refused cleanly with zero state mutation and audit status="declined"
  VeriRouteApp.page.setPeerTelemetryFetcher(async () => ({ declined: true }));
  const declineRes = await VeriRouteApp.page.syncVerifiedPeerTelemetry({ lane_id: "shanghai_rotterdam" });
  assert.equal(declineRes.ok, false);
  assert.equal(declineRes.declined, true);
  assert.equal(VeriRouteApp.page.stateVersion, v0);
  assert.equal(VeriRouteApp.page.vault.getAuditTrail()[0].status, "declined");
  VeriRouteApp.page.setPeerTelemetryFetcher(null);
});

test("41. [P0 T3 Fix] Honest VLSFO USD fuel + Net Safety Premium, zero hotel template residue, zero broken BYOK preset residue", async () => {
  const cmp = compareCorridorOptions({
    laneId: "shanghai_rotterdam",
    cargoProfileId: "biologics_2c_8c",
    customThermalBudgetHours: 860,
  });
  assert.equal(cmp.primary.vlsfo_price_usd_per_mt, 620);
  assert.ok(cmp.resilient.fuel_cost_usd > cmp.primary.fuel_cost_usd);
  assert.equal(cmp.deltas.fuel_cost_delta_usd, cmp.resilient.fuel_cost_usd - cmp.primary.fuel_cost_usd);
  assert.equal(
    cmp.deltas.net_cost_delta_usd,
    cmp.resilient.total_variable_cost_usd - cmp.primary.total_variable_cost_usd,
  );
  assert.ok(cmp.deltas.net_cost_delta_usd > 0, "Cape reroute must transparently report positive Net Safety Premium");
  assert.match(cmp.decision_rationale, /Net Safety Premium/i);
  assert.match(cmp.decision_rationale, /\$620\/MT/);

  // Zero hotel template text in HOCON or compiled network JSON
  const hocon = await readFile(new URL("../veriroute-desk/veriroute_desk.hocon", import.meta.url), "utf8");
  const netJson = await readFile(new URL("../veriroute-desk/veriroute_desk.network.json", import.meta.url), "utf8");
  for (const txt of [hocon, netJson]) {
    assert.ok(!/numbers of people/i.test(txt), "Hotel template 'numbers of people' must be removed");
    assert.ok(!/books or orders/i.test(txt), "Hotel template 'books or orders' must be removed");
  }

  // Zero leaked Qwen4-35B-A3B or broken Anthropic/routerOverride preset code in VeriRoute HTML/JS
  const html = await readFile(new URL("../veriroute-desk/index.html", import.meta.url), "utf8");
  const siteJs = await readFile(new URL("../veriroute-desk/site.js", import.meta.url), "utf8");
  for (const txt of [html, siteJs]) {
    assert.ok(!/Qwen4-35B-A3B/i.test(txt), "Internal model name must not appear in site bundle");
    assert.ok(!/api\.anthropic\.com/i.test(txt), "Incompatible Anthropic URL must not appear in site bundle");
    assert.ok(!/BYOK_PRESETS|routerOverride/i.test(txt), "Broken custom BYOK override must not appear in site bundle");
  }

  // A2A agent-card.json stays 5/5 in parity with agent-manifest.json
  const card = JSON.parse(await readFile(new URL("../veriroute-desk/.well-known/agent-card.json", import.meta.url), "utf8"));
  const manifest = JSON.parse(await readFile(new URL("../veriroute-desk/agent-manifest.json", import.meta.url), "utf8"));
  const cardIds = card.skills.map((s) => s.id).sort();
  const manifestIds = [...manifest.actions.agentTools].sort();
  assert.deepEqual(cardIds, manifestIds, "agent-card.json skills must match agent-manifest.json 5/5");
});

test("42. [v2.2 Geometry] Zero land crossings across all 4 corridors (straight legs + Bezier t=0.25, 20 samples/seg)", () => {
  const crossings = [];
  for (const [laneId, lane] of Object.entries(TRADE_LANES)) {
    for (const key of ["primary", "resilient"]) {
      const wps = lane[key].waypoints;
      for (let i = 0; i < wps.length - 1; i += 1) {
        const a = wps[i];
        const b = wps[i + 1];
        const tStart = i === 0 ? 0.12 : 0;
        const tEnd = i === wps.length - 2 ? 0.88 : 1;
        for (let s = 1; s < 20; s += 1) {
          const t = tStart + (tEnd - tStart) * (s / 20);
          const lon = a.lon + (b.lon - a.lon) * t;
          const lat = a.lat + (b.lat - a.lat) * t;
          if (isPointOnLand(lon, lat, COASTLINE_POLYGONS)) {
            crossings.push(`straight:${laneId}:${key}:${a.name}->${b.name}@${t.toFixed(2)}`);
          }
        }
      }
      for (const pt of sampleCorridorCurve(wps, 20, 0.25)) {
        if (isPointOnLand(pt.lon, pt.lat, COASTLINE_POLYGONS)) {
          crossings.push(`bezier:${laneId}:${key}:${pt.from}->${pt.to}@${pt.t}`);
        }
      }
    }
  }
  assert.deepEqual(crossings, [], `Found maritime route land crossings: ${crossings.slice(0, 5).join(", ")}`);
});

test("43. [v2.2 Security] Peer origin whitelist, sameOriginAsset bridge lock, and cross-origin manifest redirect guard", async () => {
  // Reject javascript:, data:, credentialed URLs, non-loopback http:, and unlisted external origins
  for (const bad of [
    "",
    "javascript:alert(1)",
    "data:text/html,hi",
    "https://user:pass@seapulse-oracle.pages.dev",
    "http://seapulse-oracle.pages.dev",
    "https://evil.example",
  ]) {
    const res = validatePeerOrigin(bad, { allowedPeers: ALLOWED_PEER_ORIGINS, allowLoopback: false });
    assert.equal(res.ok, false, `Expected validatePeerOrigin to reject "${bad}"`);
  }

  // Allow official peer in production & loopback only when allowLoopback=true
  assert.equal(validatePeerOrigin("https://seapulse-oracle.pages.dev/foo").ok, true);
  assert.equal(validatePeerOrigin("http://127.0.0.1:8102", { allowLoopback: false }).ok, false);
  assert.equal(validatePeerOrigin("http://127.0.0.1:8102", { allowLoopback: true }).ok, true);

  // Official sameOriginAsset blocks cross-origin bridge escape
  assert.equal(
    resolvePeerBridgeUrl("https://seapulse-oracle.pages.dev", "./bridge/action-bridge.html"),
    "https://seapulse-oracle.pages.dev/bridge/action-bridge.html",
  );
  assert.throws(
    () => resolvePeerBridgeUrl("https://seapulse-oracle.pages.dev", "https://third.evil/bridge.html"),
    /publishing origin/i,
  );

  // Cross-origin manifest HTTP redirect is rejected fail-closed
  VeriRouteApp.page.setPeerOrigin("https://seapulse-oracle.pages.dev", { manifest_sha256: null });
  const binding = VeriRouteApp.page.getPeerBinding();
  await assert.rejects(
    () =>
      discoverAndPinPeerManifest("https://seapulse-oracle.pages.dev", {
        page: VeriRouteApp.page,
        expectedBinding: binding,
        fetchImpl: async () => ({
          ok: true,
          status: 200,
          url: "https://evil-redirect.example/agent-manifest.json",
          text: async () => "{}",
        }),
      }),
    /Cross-origin manifest redirect blocked/,
  );
});

test("44. [v2.2 Security] canonicalJson rejects undefined; privacy-guard scrubs AQ./gsk_/token/private_key", () => {
  assert.throws(() => canonicalJson(undefined), TypeError);
  assert.throws(() => canonicalJson({ a: 1, b: undefined }), TypeError);
  assert.throws(() => canonicalJson([1, undefined, 3]), TypeError);

  const scrubbed = redactSecretsFromTrace({
    token: "secret-tok-1234",
    api_token: "another-tok-5678",
    private_key: "pem-private-data",
    msg: "Leaked AQ.Ab8RN6L9xYz012345678 and gsk_9876543210abcdef tokens",
  });
  assert.equal(scrubbed.token, "[REDACTED:sly_data]");
  assert.equal(scrubbed.api_token, "[REDACTED:sly_data]");
  assert.equal(scrubbed.private_key, "[REDACTED:sly_data]");
  assert.ok(!scrubbed.msg.includes("AQ.Ab8RN6"));
  assert.ok(!scrubbed.msg.includes("gsk_987654"));
});

test("45. [v2.2 Security] Telemetry fetcher throw marks audit status='error', issuer JWK pin rejects foreign key, unified fingerprint format", async () => {
  VeriRouteApp.page.setPeerOrigin("https://seapulse-oracle.pages.dev", { manifest_sha256: null });
  VeriRouteApp.page.setPeerTelemetryFetcher(async () => {
    throw new Error("Simulated network timeout");
  });
  const errRes = await VeriRouteApp.page.syncVerifiedPeerTelemetry({ lane_id: "shanghai_rotterdam" });
  assert.equal(errRes.ok, false);
  assert.equal(VeriRouteApp.page.vault.getAuditTrail()[0].status, "error");
  VeriRouteApp.page.setPeerTelemetryFetcher(null);

  // Trusted session JWK rejects receipt signed by an attacker keypair
  const trustedJwk = await VeriRouteApp.page.getTrustedPublicJwk();
  const attackerKey = await generateAdvisoryKeyPair();
  const forgedReceipt = await signAdvisoryReceipt({ advisory_id: "FORGED-001" }, attackerKey);
  const verifySelf = await verifyAdvisoryReceipt(forgedReceipt);
  assert.equal(verifySelf.valid, true, "Self-signed forged receipt passes unpinned verification");
  const verifyPinned = await verifyAdvisoryReceipt(forgedReceipt, trustedJwk);
  assert.equal(verifyPinned.valid, false, "Pinned issuer JWK MUST reject foreign-key receipt");

  // Unified fingerprint matches SeaPulse format (sha256:16hex…8hex)
  const hex = "6fdaffbd63687abac90c1a3002fdebeeba27f46d337fbb450f00d8e70005efc0";
  assert.equal(formatManifestFingerprint(`sha256:${hex}`), "sha256:6fdaffbd63687aba…0005efc0");
});

test("46. [v2.2 Hygiene] Scoped _headers CSP protects main pages without blocking bridge iframes, unified #1b4d6b theme, zero '+ +€' typo", async () => {
  const vrHeaders = await readFile(new URL("../veriroute-desk/_headers", import.meta.url), "utf8");
  const spHeaders = await readFile(new URL("../seapulse-oracle/_headers", import.meta.url), "utf8");
  for (const [name, txt] of [["veriroute", vrHeaders], ["seapulse", spHeaders]]) {
    assert.match(txt, /^\/\n\s+Content-Security-Policy:.*frame-ancestors 'none'.*require-trusted-types-for 'script'/m, `${name} / must set CSP`);
    assert.match(txt, /^\/index\.html\n\s+Content-Security-Policy:/m, `${name} /index.html must set CSP`);
    const wildcardSection = txt.split(/^\/\*\s*$/m)[1] || "";
    assert.ok(!/frame-ancestors|Content-Security-Policy/i.test(wildcardSection), `${name} /* MUST NOT set frame-ancestors or CSP (protects /bridge/action-bridge.html)`);
  }

  const vrMan = JSON.parse(await readFile(new URL("../veriroute-desk/agent-manifest.json", import.meta.url), "utf8"));
  const spMan = JSON.parse(await readFile(new URL("../seapulse-oracle/agent-manifest.json", import.meta.url), "utf8"));
  assert.equal(vrMan.theme.primary, "#1b4d6b");
  assert.equal(spMan.theme.primary, "#1b4d6b");

  const cmp = compareCorridorOptions({ laneId: "shanghai_rotterdam", cargoProfileId: "biologics_2c_8c", customThermalBudgetHours: 860 });
  assert.ok(!cmp.decision_rationale.includes("+ +€"), "Rationale must not contain double '+ +€' typo");
});

test("47. [v3.0 What-If] Pure rAF previewCorridorWhatIf mutates zero stateVersion, supports VLSFO slider & +50% Red Sea Surge", () => {
  VeriRouteApp.page.selectCorridorComparison({
    shipment_id: "VR-BIO-2027-01",
    lane_id: "shanghai_rotterdam",
    cargo_profile: "biologics_2c_8c",
    custom_thermal_budget_hours: 860,
    vlsfo_price_usd_per_mt: 620,
    hazard_stress_mode: "live",
  });
  const vBefore = VeriRouteApp.page.stateVersion;
  const teleBefore = structuredClone(VeriRouteApp.page.telemetryById);

  // 20 rapid pure preview evaluations must NEVER touch App.page.stateVersion or telemetryById
  let lastPreview = null;
  for (let i = 0; i < 20; i += 1) {
    lastPreview = previewCorridorWhatIf({
      laneId: "shanghai_rotterdam",
      cargoProfileId: "biologics_2c_8c",
      telemetryById: VeriRouteApp.page.telemetryById,
      customThermalBudgetHours: 860 - i * 10,
      vlsfoPriceUsdPerMt: 620 + i * 10,
      hazardStressMode: "live",
    });
  }
  assert.equal(lastPreview.is_preview, true);
  assert.equal(VeriRouteApp.page.stateVersion, vBefore, "previewCorridorWhatIf must NEVER bump stateVersion");
  assert.deepEqual(VeriRouteApp.page.telemetryById, teleBefore, "previewCorridorWhatIf must NEVER mutate telemetryById");
  assert.equal(lastPreview.primary.vlsfo_price_usd_per_mt, 810);
  assert.equal(lastPreview.recommended_choice, "primary", "At 670h thermal budget Cape breaches while Suez remains safe");

  // Simulated +50% Red Sea surge scales war-risk & Red Sea wait/hazard without mutating stored telemetryById
  const liveCmp = compareCorridorOptions({
    laneId: "shanghai_rotterdam",
    cargoProfileId: "biologics_2c_8c",
    customThermalBudgetHours: 860,
    hazardStressMode: "live",
  });
  const surgeCmp = compareCorridorOptions({
    laneId: "shanghai_rotterdam",
    cargoProfileId: "biologics_2c_8c",
    customThermalBudgetHours: 860,
    hazardStressMode: "red_sea_surge_50",
  });
  assert.equal(surgeCmp.hazard_stress_mode, "red_sea_surge_50");
  assert.equal(surgeCmp.primary.simulated_surge_applied, true);
  assert.equal(surgeCmp.resilient.simulated_surge_applied, false);
  assert.ok(surgeCmp.primary.war_risk_surcharge_usd > liveCmp.primary.war_risk_surcharge_usd);
  assert.ok(surgeCmp.primary.peak_hazard_score > liveCmp.primary.peak_hazard_score);
  assert.match(surgeCmp.decision_rationale, /Simulated \+50% Red Sea Surge/);
});

test("48. [v3.0 Intent Router] Deterministic maritime parser handles lanes, fuel/budget extraction, surge, and out-of-scope refusal", () => {
  const refusal = parseMaritimeIntent("Can you file an EU customs legal tariff claim for this shipment?");
  assert.equal(refusal.kind, "out_of_scope");

  const suez = parseMaritimeIntent("Audit Shanghai → Rotterdam vaccines: Suez vs Cape at $780/MT and 720h budget");
  assert.equal(suez.kind, "peer_audit");
  assert.equal(suez.lane_id, "shanghai_rotterdam");
  assert.equal(suez.shipment_id, "VR-BIO-2027-01");
  assert.equal(suez.vlsfo_price_usd_per_mt, 780);
  assert.equal(suez.custom_thermal_budget_hours, 720);

  const atlantic = parseMaritimeIntent("Stress-test Rotterdam → NY North Atlantic storm");
  assert.equal(atlantic.kind, "peer_audit");
  assert.equal(atlantic.lane_id, "rotterdam_new_york");
  assert.equal(atlantic.shipment_id, "VR-CRYO-2027-02");

  const whatIf = parseMaritimeIntent("What if VLSFO rises to $840/MT with a 700h thermal budget and +50% Red Sea surge?");
  assert.equal(whatIf.vlsfo_price_usd_per_mt, 840);
  assert.equal(whatIf.custom_thermal_budget_hours, 700);
  assert.equal(whatIf.hazard_stress_mode, "red_sea_surge_50");
});

test("49. [v3.0 SeaPulse Global Map] Neutral world coastlines & 8 chokepoint projections stay cleanly inside viewport", () => {
  assert.ok(WORLD_COASTLINE_POLYGONS.length >= 14, "Expected comprehensive neutral global coastline polygons");
  for (const id of CHOKEPOINT_IDS) {
    const st = CHOKEPOINTS[id];
    const [x, y] = projectWorldPoint(st.lat, st.lon, WORLD_VIEWPORT);
    assert.ok(Number.isFinite(x) && Number.isFinite(y), `Invalid projection for ${id}`);
    assert.ok(x >= WORLD_VIEWPORT.padX && x <= WORLD_VIEWPORT.width - WORLD_VIEWPORT.padX, `${id} x=${x} out of bounds`);
    assert.ok(y >= WORLD_VIEWPORT.padY && y <= WORLD_VIEWPORT.height - WORLD_VIEWPORT.padY, `${id} y=${y} out of bounds`);
  }
  assert.equal(SeaPulseApp.page.selectChokepoint("north_atlantic_mid"), true);
  assert.equal(SeaPulseApp.page.getState().selected_chokepoint, "north_atlantic_mid");
  assert.equal(SeaPulseApp.page.selectChokepoint("invalid_station"), false);
});

test("50. [v3.0 UX & Security Hygiene] Zero <details open>, always-mounted #agent-app, zero innerHTML, honest dual-door labels", async () => {
  const vrHtml = await readFile(new URL("../veriroute-desk/index.html", import.meta.url), "utf8");
  const spHtml = await readFile(new URL("../seapulse-oracle/index.html", import.meta.url), "utf8");
  const vrJs = await readFile(new URL("../veriroute-desk/site.js", import.meta.url), "utf8");
  const spJs = await readFile(new URL("../seapulse-oracle/site.js", import.meta.url), "utf8");

  const stripComments = (s) => s.replace(/<!--[\s\S]*?-->/g, "");
  assert.ok(!/<details[^>]*\bopen\b/i.test(stripComments(vrHtml)), "VeriRoute must have ZERO <details open> on initial load");
  assert.ok(!/<details[^>]*\bopen\b/i.test(stripComments(spHtml)), "SeaPulse must have ZERO <details open> on initial load");
  assert.ok(vrHtml.includes('id="agent-app"'), "VeriRoute must mount #agent-app");
  assert.ok(!/id="panel-byok-runtime"[^>]*hidden/i.test(vrHtml), "VeriRoute must NEVER wrap #agent-app inside a hidden container");
  assert.ok(vrHtml.includes("Deterministic &middot; 0 LLM Calls"), "Zero-key bar must state deterministic 0 LLM calls honestly");
  assert.ok(vrHtml.includes("Cognizant Unmodified Official"), "BYOK runtime section must clearly label Cognizant Unmodified Official");
  assert.ok(!/\.innerHTML\s*=/i.test(vrJs), "VeriRoute site.js must avoid innerHTML for Trusted Types CSP");
  assert.ok(!/\.innerHTML\s*=/i.test(spJs), "SeaPulse site.js must avoid innerHTML for Trusted Types CSP");
  assert.ok(!vrJs.includes("LOCAL-ONLY · BLOCKED OUTBOUND"), "Vault cards must not repeat LOCAL-ONLY · BLOCKED OUTBOUND 5 times");
});

test("51. [v3.1 Relay State Machine] 4-Node Cross-Site Agent Relay transitions deterministically across consent, sync, seal, tamper & restore", () => {
  assert.equal(RELAY_NODE_DEFS.length, 4);
  assert.equal(WALKTHROUGH_BEATS.length, 4);

  let s = createRelayState();
  assert.equal(s.auditMode, "presync");
  assert.equal(s.isLocalReplay, false);
  assert.match(s.badgeText, /0 EXTERNAL CALLS/);
  assert.equal(s.nodes.concierge.status, "idle");

  s = transitionRelayState(s, { type: "START_CONSENT" });
  assert.equal(s.auditMode, "syncing");
  assert.equal(s.activeLink, "12");
  assert.equal(s.nodes.firewall.status, "active");

  s = transitionRelayState(s, { type: "RELAY_FIREWALL_STRIP", localReplay: false });
  assert.equal(s.activeLink, "23");
  assert.equal(s.nodes.firewall.status, "verified");
  assert.match(s.nodes.firewall.detail, /5 FIELDS STRIPPED.*0 B SENT/);

  s = transitionRelayState(s, { type: "RELAY_BEACON_PROGRESS", done: 4, total: 6, localReplay: false });
  assert.match(s.nodes.seapulse.detail, /4\/6 Live SHA-256/);

  s = transitionRelayState(s, { type: "RELAY_REROUTE_VERIFIED", localReplay: false, total: 6, liveCount: 6, routeLabel: "Cape of Good Hope" });
  assert.equal(s.auditMode, "audited_live");
  assert.equal(s.nodes.seapulse.status, "verified");
  assert.equal(s.nodes.seal.status, "active");

  s = transitionRelayState(s, { type: "RELAY_SEALED", advisoryId: "ADV-VR-BIO-2027-01-001", localReplay: false });
  assert.equal(s.nodes.seal.status, "verified");
  assert.match(s.nodes.seal.detail, /ADV-VR-BIO-2027-01-001/);

  s = transitionRelayState(s, { type: "RELAY_TAMPER_INTERCEPTED", localReplay: false });
  assert.equal(s.auditMode, "tampered");
  assert.equal(s.nodes.seal.status, "tampered");
  assert.match(s.badgeText, /TAMPER INTERCEPTED/);

  s = transitionRelayState(s, { type: "RELAY_TAMPER_RESTORED", localReplay: false, sealed: true });
  assert.equal(s.auditMode, "audited_live");
  assert.equal(s.nodes.seal.status, "verified");

  const refused = transitionRelayState(createRelayState(), { type: "DECLINE_OR_REFUSE", badgeText: "OUT-OF-SCOPE REFUSED · 0 CALLS" });
  assert.equal(refused.nodes.concierge.status, "blocked");
  assert.equal(refused.auditMode, "presync");
});

test("52. [v3.1 Real Physics Outcomes] Before -> After Agent Outcome Bar strictly derives verified route-physics.js numbers (zero fabrication)", () => {
  const suezCmp = compareCorridorOptions({
    laneId: "shanghai_rotterdam",
    cargoProfileId: "biologics_2c_8c",
    customThermalBudgetHours: 860,
  });
  const suezSummary = buildAgentOutcomeSummary(suezCmp, { isLocalReplay: false, verifiedCount: 6, totalCount: 6 });
  assert.equal(suezSummary.tone, "verified");
  assert.match(suezSummary.beforeText, /\$185k War Risk Unaudited/);
  assert.match(suezSummary.afterText, /Cape of Good Hope: \$185k War Risk Avoided/);
  assert.ok(suezSummary.afterText.includes(formatSignedHours(suezCmp.resilient.thermal_margin_hours)));

  const atlCmp = compareCorridorOptions({
    laneId: "rotterdam_new_york",
    cargoProfileId: "mrna_cryo_neg70c",
    customThermalBudgetHours: 252,
  });
  const atlSummary = buildAgentOutcomeSummary(atlCmp, { isLocalReplay: false, verifiedCount: 3, totalCount: 3 });
  assert.equal(atlSummary.tone, "verified");
  assert.match(atlSummary.beforeText, /North Atlantic Direct/);
  assert.match(atlSummary.afterText, /Southern Azores Track/);
  assert.ok(atlSummary.afterText.includes(`${atlCmp.primary.peak_hazard_score}→${atlCmp.resilient.peak_hazard_score}`));

  const tightCmp = compareCorridorOptions({
    laneId: "shanghai_rotterdam",
    cargoProfileId: "biologics_2c_8c",
    customThermalBudgetHours: 700,
  });
  const tightSummary = buildAgentOutcomeSummary(tightCmp, { isLocalReplay: true, verifiedCount: 6, totalCount: 6 });
  assert.equal(tightSummary.tone, "primary");
  assert.match(tightSummary.afterText, /Suez \/ Red Sea Retained/);

  const unsafeCmp = compareCorridorOptions({
    laneId: "shanghai_rotterdam",
    cargoProfileId: "biologics_2c_8c",
    customThermalBudgetHours: 72,
  });
  const unsafeSummary = buildAgentOutcomeSummary(unsafeCmp);
  assert.equal(unsafeSummary.tone, "danger");
  assert.match(unsafeSummary.afterText, /NO SAFE ROUTE/);
});

test("53. [v3.1 Zero-Network Local Walkthrough] Local replay batch executes with 0 fetch() calls and passes fail-closed SHA-256 verification", async () => {
  const origFetch = globalThis.fetch;
  let fetchCalls = 0;
  globalThis.fetch = async () => {
    fetchCalls += 1;
    throw new Error("Local walkthrough MUST NEVER call fetch()");
  };
  try {
    const lane = TRADE_LANES.shanghai_rotterdam;
    const ids = [...new Set([...lane.primary.chokepointIds, ...lane.resilient.chokepointIds])];
    const batch = await buildDeterministicFallbackBatch(ids);
    assert.equal(fetchCalls, 0, "Local walkthrough must execute with strictly 0 network calls");
    assert.equal(batch.result.snapshots.length, 6);
    const verified = await verifyTelemetryComparisonBatch(batch.result);
    assert.equal(verified.valid, true, "Local replay snapshots must carry genuine valid SHA-256 digests");
    assert.equal(verified.verified_snapshots.length, 6);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("54. [v3.1 Main-Stage Tamper & Hygiene] 1-Byte Tamper mutator breaks & restores ECDSA P-256 verification; v3.1 HTML/JS preserve anti-spoiler & zero innerHTML", async () => {
  const keyBundle = await generateAdvisoryKeyPair();
  const clean = await signAdvisoryReceipt(
    {
      advisory_id: "ADV-MAIN-STAGE-001",
      chosen_label: "Cape of Good Hope",
      route_metrics: { fuel_mt: 2952.1, fuel_cost_usd: 1830302 },
    },
    keyBundle,
  );
  assert.equal((await verifyAdvisoryReceipt(clean, keyBundle.publicJwk)).valid, true);

  const mutation = createOneByteTamperMutation(clean);
  assert.equal(mutation.originalValue, "2952.1 MT");
  assert.equal(mutation.mutatedValue, "2952.2 MT");
  assert.match(mutation.diffSummary, /2952\.1 MT → 2952\.2 MT/);

  const tamperVer = await verifyAdvisoryReceipt(mutation.tamperedReceipt, keyBundle.publicJwk);
  assert.equal(tamperVer.valid, false);
  assert.equal(tamperVer.signature_valid, false);

  // Restore original clean receipt -> verified again
  const restoreVer = await verifyAdvisoryReceipt(clean, keyBundle.publicJwk);
  assert.equal(restoreVer.valid, true);

  const vrHtml = await readFile(new URL("../veriroute-desk/index.html", import.meta.url), "utf8");
  const spHtml = await readFile(new URL("../seapulse-oracle/index.html", import.meta.url), "utf8");
  const agencyJs = await readFile(new URL("../veriroute-desk/src/agency-choreography.js", import.meta.url), "utf8");

  assert.ok(vrHtml.includes('id="agent-relay-strip"'), "VeriRoute must render 4-Node Agent Relay Strip");
  assert.ok(vrHtml.includes('id="btn-main-tamper"'), "VeriRoute must promote Test 1-Byte Tamper onto main stage");
  assert.ok(vrHtml.includes('id="btn-walkthrough-top"'), "VeriRoute must provide 1-click 15s Local Walkthrough");
  assert.ok(vrHtml.includes("Pending Cross-Site Audit"), "VeriRoute must NOT spoil Recommended Cape of Good Hope on initial load");
  assert.ok(spHtml.includes('id="oracle-listener-badge"'), "SeaPulse must display real-time cross-origin listener indicator");
  assert.ok(!/\.innerHTML\s*=/i.test(agencyJs), "agency-choreography.js must avoid innerHTML for Trusted Types CSP");
});

test("55. [v3.1 Cargo Profile Physics Regression] Switching cargo class updates real thermal cap (860->757->722h), flips Cape feasibility, and keeps site.js free of innerHTML", async () => {
  const initRes = VeriRouteApp.page.selectCorridorComparison({
    shipment_id: "VR-BIO-2027-01",
    cargo_profile: "biologics_2c_8c",
    custom_thermal_budget_hours: 860,
    hazard_stress_mode: "live",
  });
  assert.equal(initRes.ok, true);
  const base = VeriRouteApp.page.getState();
  assert.equal(base.active_cargo_profile, "biologics_2c_8c");
  assert.equal(base.custom_thermal_budget_hours, 860);
  assert.equal(base.current_comparison.resilient.thermal_status, "SAFE");
  assert.equal(base.current_comparison.recommended_choice, "resilient");

  // Switch to Cryo mRNA (-70C, 0.88x => 757h): Cape exceeds thermal cap -> flips to primary Suez
  const cryo = VeriRouteApp.page.selectCorridorComparison({
    shipment_id: base.active_shipment_id,
    cargo_profile: "mrna_cryo_neg70c",
  });
  assert.equal(cryo.ok, true);
  assert.equal(cryo.custom_thermal_budget_hours, 757);
  assert.equal(cryo.comparison.resilient.thermal_status, "EXCURSION_RISK");
  assert.ok(cryo.comparison.resilient.thermal_margin_hours < 0);
  assert.equal(cryo.comparison.recommended_choice, "primary");

  // Switch to Perishables (0C-4C, 0.84x => 722h): deeper Cape breach, lower aux burn
  const perish = VeriRouteApp.page.selectCorridorComparison({
    shipment_id: base.active_shipment_id,
    cargo_profile: "fresh_perishables_0c_4c",
  });
  assert.equal(perish.ok, true);
  assert.equal(perish.custom_thermal_budget_hours, 722);
  assert.equal(perish.comparison.resilient.thermal_status, "EXCURSION_RISK");
  assert.ok(perish.comparison.resilient.thermal_margin_hours < cryo.comparison.resilient.thermal_margin_hours);
  assert.equal(perish.comparison.recommended_choice, "primary");

  // Switch back to Biologics -> restores 860h and resilient Cape recommendation
  const back = VeriRouteApp.page.selectCorridorComparison({
    shipment_id: base.active_shipment_id,
    cargo_profile: "biologics_2c_8c",
  });
  assert.equal(back.ok, true);
  assert.equal(back.custom_thermal_budget_hours, 860);
  assert.equal(back.comparison.resilient.thermal_status, "SAFE");
  assert.equal(back.comparison.recommended_choice, "resilient");

  // Shipment 2 (Rotterdam -> New York) cargo cycling must be strictly idempotent (252 -> 286 -> 240 -> 252)
  const s2Init = VeriRouteApp.page.selectCorridorComparison({
    shipment_id: "VR-CRYO-2027-02",
    cargo_profile: "mrna_cryo_neg70c",
    custom_thermal_budget_hours: 252,
  });
  assert.equal(s2Init.ok, true);
  assert.equal(s2Init.custom_thermal_budget_hours, 252);
  const s2Bio = VeriRouteApp.page.selectCorridorComparison({
    shipment_id: "VR-CRYO-2027-02",
    cargo_profile: "biologics_2c_8c",
  });
  assert.equal(s2Bio.custom_thermal_budget_hours, 286);
  const s2Per = VeriRouteApp.page.selectCorridorComparison({
    shipment_id: "VR-CRYO-2027-02",
    cargo_profile: "fresh_perishables_0c_4c",
  });
  assert.equal(s2Per.custom_thermal_budget_hours, 240);
  const s2Back = VeriRouteApp.page.selectCorridorComparison({
    shipment_id: "VR-CRYO-2027-02",
    cargo_profile: "mrna_cryo_neg70c",
  });
  assert.equal(s2Back.custom_thermal_budget_hours, 252, "Shipment 2 Cryo mRNA must remain idempotently 252h after cycling");
  assert.equal(s2Back.comparison.resilient.coldChainSafe, true);

  // Verify Trusted Types CSP hygiene across site.js and presence of #cargo-profile-strip
  const siteJs = await readFile(new URL("../veriroute-desk/site.js", import.meta.url), "utf8");
  const vrHtml = await readFile(new URL("../veriroute-desk/index.html", import.meta.url), "utf8");
  assert.ok(!/\.innerHTML\s*=/i.test(siteJs), "site.js must avoid innerHTML for Trusted Types CSP");
  assert.ok(vrHtml.includes('id="cargo-profile-strip"'), "index.html must include #cargo-profile-strip right under cargo selector");
  assert.ok(!siteJs.includes("Shanghai → Rotterdam · Biologics"), "Shipment dropdown must not hardcode a contradictory cargo label");
});

test("56. [v3.2 VR-P1-01 + VR-R2-01 + Parser] Cargo-preserving Run Live, contextRevision stale-audit abort, negative surge & geo-priority parser", async () => {
  // Select Cryo mRNA (-70C, 757h cap), custom VLSFO $790/MT, and +50% Red Sea Surge on Asia-Europe
  const cryoSel = VeriRouteApp.page.selectCorridorComparison({
    shipment_id: "VR-BIO-2027-01",
    cargo_profile: "mrna_cryo_neg70c",
    vlsfo_price_usd_per_mt: 790,
    hazard_stress_mode: "red_sea_surge_50",
  });
  assert.equal(cryoSel.ok, true);
  const vBefore = VeriRouteApp.page.stateVersion;

  const cryoIntent = buildActiveLanePeerAuditIntent(VeriRouteApp.page);
  assert.equal(cryoIntent.kind, "peer_audit");
  assert.equal(cryoIntent.preserve_active_state, true);
  assert.equal(cryoIntent.shipment_id, "VR-BIO-2027-01");
  assert.equal(cryoIntent.lane_id, "shanghai_rotterdam");
  assert.equal(cryoIntent.cargo_profile, "mrna_cryo_neg70c");
  assert.equal(cryoIntent.custom_thermal_budget_hours, 757);
  assert.equal(cryoIntent.vlsfo_price_usd_per_mt, 790);
  assert.equal(cryoIntent.hazard_stress_mode, "red_sea_surge_50");
  assert.ok(!/vaccin|biologics/i.test(cryoIntent.query), "Intent query must NOT hardcode vaccines/Biologics");
  assert.equal(VeriRouteApp.page.stateVersion, vBefore, "Building intent must not mutate stateVersion");
  assert.equal(VeriRouteApp.page.activeCargoProfile, "mrna_cryo_neg70c");

  // Switch to Perishables (0C-4C, 722h cap) and verify Run Live preserves Perishables too
  VeriRouteApp.page.selectCorridorComparison({
    shipment_id: "VR-BIO-2027-01",
    cargo_profile: "fresh_perishables_0c_4c",
    vlsfo_price_usd_per_mt: 680,
    hazard_stress_mode: "live",
  });
  const perishIntent = buildActiveLanePeerAuditIntent(VeriRouteApp.page);
  assert.equal(perishIntent.cargo_profile, "fresh_perishables_0c_4c");
  assert.equal(perishIntent.custom_thermal_budget_hours, 722);
  assert.equal(perishIntent.vlsfo_price_usd_per_mt, 680);
  assert.equal(perishIntent.hazard_stress_mode, "live");

  // VR-R2-01: Delayed Biologics async audit MUST NOT overwrite a newer Cryo mRNA (757h) selection!
  VeriRouteApp.page.setPeerOrigin("https://seapulse-oracle.pages.dev", { manifest_sha256: null });
  VeriRouteApp.page.selectCorridorComparison({
    shipment_id: "VR-BIO-2027-01",
    cargo_profile: "biologics_2c_8c",
    custom_thermal_budget_hours: 860,
    vlsfo_price_usd_per_mt: 620,
    hazard_stress_mode: "live",
  });
  const bioBinding = VeriRouteApp.page.getPeerBinding();
  const bioContext = VeriRouteApp.page.getContextSnapshot();
  const bridgeStarted = createDeferred();
  const delayedBridge = createDeferred();
  const validBioBatch = await compareChokepointsTelemetry(
    ["malacca", "bab_el_mandeb", "suez_north", "cape_good_hope", "gibraltar", "english_channel"],
    { forceFallback: true, nowIso: "2026-12-27T18:00:00.000Z" },
  );
  let stagedCalls = 0;
  const bioWorkflowPromise = executePostConsentPeerWorkflow({
    targetOrigin: "https://seapulse-oracle.pages.dev",
    config: {
      shipment_id: "VR-BIO-2027-01",
      lane_id: "shanghai_rotterdam",
      cargo_profile: "biologics_2c_8c",
      custom_thermal_budget_hours: 860,
      chokepoints: ["malacca", "bab_el_mandeb", "suez_north", "cape_good_hope", "gibraltar", "english_channel"],
      label: "Delayed Biologics Audit",
    },
    outboundSlyData: {},
    initialBinding: bioBinding,
    expectedContext: bioContext,
    page: VeriRouteApp.page,
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ brand: "SeaPulse Marine Oracle", actions: { bridge: "./bridge/action-bridge.html" } }),
    }),
    bridgeExec: async () => {
      bridgeStarted.resolve();
      return delayedBridge.promise;
    },
    ui: { onStaged: () => { stagedCalls += 1; } },
  });
  await bridgeStarted.promise;

  // User switches cargo to Cryo mRNA (757h) WHILE Biologics audit is in flight!
  VeriRouteApp.page.selectCorridorComparison({
    shipment_id: "VR-BIO-2027-01",
    cargo_profile: "mrna_cryo_neg70c",
  });
  assert.equal(VeriRouteApp.page.activeCargoProfile, "mrna_cryo_neg70c");
  assert.equal(VeriRouteApp.page.customThermalBudgetHours, 757);
  const vAfterSwitch = VeriRouteApp.page.stateVersion;

  // Resolve the delayed Biologics bridge response -> MUST abort cleanly with context_changed_during_audit
  delayedBridge.resolve({ transport: "cross_origin_action_bridge", catalogCount: 3, result: validBioBatch });
  const bioOutcome = await bioWorkflowPromise;
  assert.equal(bioOutcome.ok, false);
  assert.equal(bioOutcome.stale, true);
  assert.equal(bioOutcome.reason, "context_changed_during_audit");
  assert.equal(stagedCalls, 0, "Stale Biologics audit must never invoke onStaged");
  assert.equal(VeriRouteApp.page.activeCargoProfile, "mrna_cryo_neg70c", "Cryo mRNA selection must remain intact");
  assert.equal(VeriRouteApp.page.customThermalBudgetHours, 757, "Cryo mRNA 757h cap must NEVER revert to 860h");
  assert.equal(VeriRouteApp.page.stateVersion, vAfterSwitch, "Stale audit must not bump stateVersion");
  assert.equal(VeriRouteApp.page.stagedDraft, null, "Stale audit must not stage an inconsistent draft");

  // VR-R2-01 also protects syncVerifiedPeerTelemetry() against mid-flight cargo change
  const syncFetchStarted = createDeferred();
  const syncFetchDeferred = createDeferred();
  VeriRouteApp.page.setPeerTelemetryFetcher(async ({ expectedBinding }) => {
    syncFetchStarted.resolve();
    const res = await syncFetchDeferred.promise;
    return { transport: "cross_origin_action_bridge", result: res, binding: expectedBinding };
  });
  const syncPromise = VeriRouteApp.page.syncVerifiedPeerTelemetry({ lane_id: "shanghai_rotterdam" });
  await syncFetchStarted.promise;
  VeriRouteApp.page.selectCorridorComparison({ shipment_id: "VR-BIO-2027-01", cargo_profile: "fresh_perishables_0c_4c" });
  syncFetchDeferred.resolve(validBioBatch);
  const syncRes = await syncPromise;
  assert.equal(syncRes.ok, false);
  assert.equal(syncRes.stale, true);
  assert.equal(syncRes.reason, "context_changed_during_audit");
  assert.equal(VeriRouteApp.page.activeCargoProfile, "fresh_perishables_0c_4c");
  VeriRouteApp.page.setPeerTelemetryFetcher(null);

  // VR-P1-01 / VR-R2-05 Intent Parser regressions: negative surge & geographic priority over cargo keywords
  for (const negPhrase of [
    "Run with no surge",
    "disable surge on Suez",
    "clear surge",
    "audit without surge",
    "turn off surge",
    "no Red Sea surge",
    "Suez without a surge",
    "disable simulated +50% Red Sea surge",
    "normal weather baseline",
  ]) {
    const parsedNeg = parseMaritimeIntent(negPhrase);
    assert.equal(
      parsedNeg.hazard_stress_mode,
      "live",
      `Negative surge phrase "${negPhrase}" MUST set hazard_stress_mode="live", got ${parsedNeg.hazard_stress_mode}`,
    );
  }
  assert.equal(
    parseMaritimeIntent("Red Sea surge").hazard_stress_mode,
    "red_sea_surge_50",
    "Positive Red Sea surge phrase MUST still enable red_sea_surge_50",
  );
  const geoPriority = parseMaritimeIntent("compare Rotterdam to NY biologics");
  assert.equal(geoPriority.shipment_id, "VR-CRYO-2027-02", "Explicit Rotterdam->NY lane must override biologics keyword");
  assert.equal(geoPriority.lane_id, "rotterdam_new_york");
  assert.equal(geoPriority.cargo_profile, "biologics_2c_8c", "Explicit biologics cargo override must be preserved on Transatlantic");
  assert.deepEqual(geoPriority.chokepoints, ["english_channel", "north_atlantic_mid", "gibraltar"]);

  // Restore baseline Biologics
  VeriRouteApp.page.selectCorridorComparison({
    shipment_id: "VR-BIO-2027-01",
    cargo_profile: "biologics_2c_8c",
    custom_thermal_budget_hours: 860,
    vlsfo_price_usd_per_mt: 620,
    hazard_stress_mode: "live",
  });
});

test("57. [v3.2 VR-P1-02 + VR-R2-02] Fail-closed sealing rejects EXCURSION_RISK, stale rationale, AND opposite-corridor rationale", async () => {
  // Step 1: Stage Biologics (Cape SAFE +70.4h, Suez SAFE +226.1h)
  VeriRouteApp.page.selectCorridorComparison({
    shipment_id: "VR-BIO-2027-01",
    cargo_profile: "biologics_2c_8c",
    custom_thermal_budget_hours: 860,
    vlsfo_price_usd_per_mt: 620,
    hazard_stress_mode: "live",
  });
  const bioComp = VeriRouteApp.page.currentComparison;
  const staleBioRationale = bioComp.decision_rationale;

  // VR-R2-02: buildCorridorRationale generates accurate corridor-specific rationale for chosen corridor
  const suezRationale = buildCorridorRationale(bioComp, "suez_red_sea");
  assert.match(suezRationale, /^Primary corridor \(Suez \/ Red Sea\)/);
  assert.ok(suezRationale.includes(formatSignedHours(bioComp.primary.thermal_margin_hours)));
  assert.ok(!suezRationale.includes(formatSignedHours(bioComp.resilient.thermal_margin_hours)));

  // VR-R2-02: Signing suez_red_sea with Cape's "Resilient reroute (Cape of Good Hope)..." rationale MUST fail closed!
  const vBioNow = VeriRouteApp.page.stateVersion;
  const oppositeLeadReject = await VeriRouteApp.page.issueRerouteAdvisory({
    shipment_id: "VR-BIO-2027-01",
    chosen_corridor: "suez_red_sea",
    dispatcher_name: "Capt. Elena Vance",
    rationale: staleBioRationale,
    expected_version: vBioNow,
  });
  assert.equal(oppositeLeadReject.ok, false);
  assert.equal(oppositeLeadReject.field, "rationale");
  assert.match(oppositeLeadReject.reason, /corridor_rationale_mismatch/);
  assert.equal(VeriRouteApp.page.stateVersion, vBioNow);

  // VR-R2-02: Signing suez_red_sea while citing opposite corridor's reserve hours (+70.4h) MUST fail closed!
  const oppositeHoursReject = await VeriRouteApp.page.issueRerouteAdvisory({
    shipment_id: "VR-BIO-2027-01",
    chosen_corridor: "suez_red_sea",
    dispatcher_name: "Capt. Elena Vance",
    rationale: `Operational dispatch with ${formatSignedHours(bioComp.resilient.thermal_margin_hours)} cold-chain reserve.`,
    expected_version: vBioNow,
  });
  assert.equal(oppositeHoursReject.ok, false);
  assert.equal(oppositeHoursReject.field, "rationale");
  assert.match(oppositeHoursReject.reason, /corridor_rationale_mismatch/);
  assert.equal(VeriRouteApp.page.stateVersion, vBioNow);

  // VR-R2-02: Signing suez_red_sea with matching Suez rationale passes precheck cleanly!
  const suezPrecheck = VeriRouteApp.page.precheckAdvisory({
    shipment_id: "VR-BIO-2027-01",
    chosen_corridor: "suez_red_sea",
    dispatcher_name: "Capt. Elena Vance",
    rationale: suezRationale,
    expected_version: vBioNow,
  });
  assert.equal(suezPrecheck.ok, true);
  assert.equal(suezPrecheck.normalized.chosen_option_id, "suez_red_sea");

  // Verify site.js wires #advisory-corridor-select change listener to buildCorridorRationale
  const siteJsSrc = await readFile(new URL("../veriroute-desk/site.js", import.meta.url), "utf8");
  assert.match(siteJsSrc, /advisoryCorridorSelect\?\.addEventListener\("change"[\s\S]*buildCorridorRationale/);

  const staged = VeriRouteApp.page.stageRerouteDraft({
    shipment_id: "VR-BIO-2027-01",
    selected_corridor: "resilient",
    dispatcher_note: staleBioRationale,
  });
  assert.equal(staged.ok, true);
  const vAtStage = VeriRouteApp.page.stateVersion;

  // Step 2: Switch to Cryo mRNA (757h cap): Cape is EXCURSION_RISK (-32.6h), Suez is SAFE!
  const cryoRes = VeriRouteApp.page.selectCorridorComparison({
    shipment_id: "VR-BIO-2027-01",
    cargo_profile: "mrna_cryo_neg70c",
  });
  assert.equal(cryoRes.ok, true);
  assert.equal(cryoRes.comparison.primary.thermal_status, "SAFE");
  assert.equal(cryoRes.comparison.resilient.thermal_status, "EXCURSION_RISK");
  assert.equal(cryoRes.comparison.all_routes_unsafe, false);
  const vCryo = VeriRouteApp.page.stateVersion;

  // 2a. Stale version from Biologics stage MUST fail closed
  const staleVer = await VeriRouteApp.page.issueRerouteAdvisory({
    shipment_id: "VR-BIO-2027-01",
    chosen_corridor: "resilient",
    dispatcher_name: "Capt. Elena Vance",
    rationale: staleBioRationale,
    expected_version: vAtStage,
  });
  assert.equal(staleVer.ok, false);
  assert.match(staleVer.reason, /version_mismatch/);

  // 2b. Current version trying to seal EXCURSION_RISK Cape (even though Suez is SAFE!) MUST fail closed
  const unsafeCorridor = await VeriRouteApp.page.issueRerouteAdvisory({
    shipment_id: "VR-BIO-2027-01",
    chosen_corridor: "resilient",
    dispatcher_name: "Capt. Elena Vance",
    rationale: "Attempting to force Cape reroute despite Cryo mRNA excursion breach.",
    expected_version: vCryo,
  });
  assert.equal(unsafeCorridor.ok, false);
  assert.equal(unsafeCorridor.field, "chosen_corridor");
  assert.match(unsafeCorridor.reason, /chosen_corridor_excursion_risk/);
  assert.equal(VeriRouteApp.page.stateVersion, vCryo, "Rejected excursion issuance must not mutate state");

  // 2c. Current version trying to seal SAFE primary Suez WITH stale Biologics (+70.4h / Recommend Cape) rationale MUST fail closed
  const staleRationaleRes = await VeriRouteApp.page.issueRerouteAdvisory({
    shipment_id: "VR-BIO-2027-01",
    chosen_corridor: "primary",
    dispatcher_name: "Capt. Elena Vance",
    rationale: staleBioRationale,
    expected_version: vCryo,
  });
  assert.equal(staleRationaleRes.ok, false);
  assert.equal(staleRationaleRes.field, "rationale");
  assert.match(staleRationaleRes.reason, /stale_rationale_mismatch/);
  assert.equal(VeriRouteApp.page.stateVersion, vCryo);

  // 2d. Omitting rationale on SAFE primary Suez binds the fresh current comparison rationale cleanly
  const freshSeal = await VeriRouteApp.page.issueRerouteAdvisory({
    shipment_id: "VR-BIO-2027-01",
    chosen_corridor: "primary",
    dispatcher_name: "Capt. Elena Vance",
    expected_version: vCryo,
  });
  assert.equal(freshSeal.ok, true);
  assert.equal(freshSeal.receipt.payload.chosen_corridor, "primary");
  assert.equal(freshSeal.receipt.payload.rationale, cryoRes.comparison.decision_rationale);
  assert.equal(freshSeal.receipt.payload.route_metrics.thermal_status, "SAFE");
});

test("58. [v3.2 VR-P1-03 + VR-R2-05] Fallback & mixed-source telemetry labeling, honest confirmation dialog basis, and .every() cross-lane audit", async () => {
  // 1. Label formatting distinguishes all-live, mixed live+fallback, and pure fallback
  assert.equal(
    formatTelemetrySyncLabel({ verified: 6, total: 6, liveCount: 0 }),
    "6/6 WMO Fallback SHA-256",
  );
  assert.equal(
    formatTelemetrySyncLabel({ verified: 6, total: 6, liveCount: 6 }),
    "6/6 SHA-256 Live",
  );
  assert.equal(
    formatTelemetrySyncLabel({ verified: 6, total: 6, liveCount: 4, fallbackCount: 2 }),
    "4/6 Live · 2/6 WMO Fallback",
  );
  assert.equal(
    formatTelemetrySyncLabel({ verified: 2, total: 3, liveCount: 2 }),
    "Partial 2/3 · Audit Needed",
  );

  // 2. Relay transitions handle both pure fallback AND mixed live+fallback honestly
  const relayFallback = transitionRelayState(createRelayState(), {
    type: "RELAY_REROUTE_VERIFIED",
    localReplay: false,
    total: 6,
    liveCount: 0,
    fallbackCount: 6,
    routeLabel: "Cape of Good Hope",
  });
  assert.match(relayFallback.badgeText, /WMO FALLBACK/);
  assert.ok(!/\bLive\b/i.test(relayFallback.badgeText), `Fallback relay badge must not say Live: ${relayFallback.badgeText}`);
  assert.match(relayFallback.nodes.seapulse.detail, /WMO Fallback SHA-256/);

  const relayMixed = transitionRelayState(createRelayState(), {
    type: "RELAY_REROUTE_VERIFIED",
    localReplay: false,
    total: 6,
    liveCount: 4,
    fallbackCount: 2,
    routeLabel: "Cape of Good Hope",
  });
  assert.match(relayMixed.badgeText, /4\/6 Live · 2\/6 WMO Fallback/);
  assert.match(relayMixed.nodes.seapulse.detail, /4\/6 Live · 2\/6 WMO Fallback/);

  // 3. executePostConsentPeerWorkflow sets honest fallback status & draft note after transport resolves
  VeriRouteApp.page.setPeerOrigin("https://seapulse-oracle.pages.dev", { manifest_sha256: null });
  VeriRouteApp.page.selectCorridorComparison({
    shipment_id: "VR-BIO-2027-01",
    cargo_profile: "biologics_2c_8c",
    custom_thermal_budget_hours: 860,
    vlsfo_price_usd_per_mt: 620,
    hazard_stress_mode: "live",
  });
  const binding = VeriRouteApp.page.getPeerBinding();
  const statusLog = [];
  const lane1Ids = [...new Set([...TRADE_LANES.shanghai_rotterdam.primary.chokepointIds, ...TRADE_LANES.shanghai_rotterdam.resilient.chokepointIds])];
  const wf = await executePostConsentPeerWorkflow({
    targetOrigin: "https://seapulse-oracle.pages.dev",
    config: {
      shipment_id: "VR-BIO-2027-01",
      lane_id: "shanghai_rotterdam",
      cargo_profile: "biologics_2c_8c",
      custom_thermal_budget_hours: 860,
      chokepoints: lane1Ids,
      label: "Shanghai → Rotterdam Audit",
      buildNote: ({ telemetrySourcePhrase }) => `Audit verified via ${telemetrySourcePhrase}.`,
    },
    outboundSlyData: {},
    initialBinding: binding,
    page: VeriRouteApp.page,
    fetchImpl: async () => {
      throw new Error("Simulated offline SeaPulse");
    },
    ui: {
      setTransportStatus: (_cls, text) => statusLog.push(text),
    },
  });
  assert.equal(wf.ok, true);
  assert.equal(wf.liveCount, 0);
  assert.equal(wf.fallbackCount, 6);
  assert.equal(wf.isFallback, true);
  assert.match(statusLog.at(-1), /6\/6 WMO Fallback SHA-256/);
  assert.ok(!/\bLive\b/i.test(statusLog.at(-1)), `Fallback status must not say Live: ${statusLog.at(-1)}`);
  assert.match(wf.staged.staged_draft.dispatcher_note, /deterministic WMO fallback telemetry/);
  assert.ok(!/live SeaPulse telemetry/i.test(wf.staged.staged_draft.dispatcher_note));

  // VR-R2-05: Confirmation dialog Hazard Basis on pure fallback MUST say "Deterministic WMO Fallback Baseline (Offline)"
  const offlineDialogDetails = VeriRouteAssistantMount.reviewDetails("issue_reroute_advisory", {
    shipment_id: "VR-BIO-2027-01",
    chosen_corridor: "resilient",
    dispatcher_name: "Capt. Elena Vance",
    rationale: VeriRouteApp.page.currentComparison.decision_rationale,
    expected_version: VeriRouteApp.page.stateVersion,
  });
  assert.equal(offlineDialogDetails["Hazard Basis"], "Deterministic WMO Fallback Baseline (Offline)");
  assert.ok(!/Live Open-Meteo/i.test(offlineDialogDetails["Hazard Basis"]));

  // VR-R2-05: Mixed-source batch (4 Live + 2 Fallback) MUST report "4/6 Live · 2/6 WMO Fallback"
  const mixedStatusLog = [];
  VeriRouteApp.page.setPeerOrigin("https://seapulse-oracle.pages.dev", { manifest_sha256: null });
  const mixedBinding = VeriRouteApp.page.getPeerBinding();
  const baseBatch = await compareChokepointsTelemetry(lane1Ids, { forceFallback: true, nowIso: "2026-12-27T18:05:00.000Z" });
  const mixedSnapshots = await Promise.all(
    baseBatch.snapshots.map(async (s, idx) => {
      const clone = structuredClone(s);
      delete clone.snapshot_digest;
      clone.source = idx < 4 ? "open_meteo_live" : "deterministic-fallback";
      const { sha256Hex } = await import("../veriroute-desk/src/crypto-receipt.js");
      return { ...clone, snapshot_digest: `sha256:${await sha256Hex(clone)}` };
    }),
  );
  const { sha256Hex: shaHex2 } = await import("../veriroute-desk/src/crypto-receipt.js");
  const mixedCompBody = { ...baseBatch, snapshots: mixedSnapshots };
  delete mixedCompBody.comparison_digest;
  const mixedBatch = { ...mixedCompBody, comparison_digest: `sha256:${await shaHex2(mixedCompBody)}` };
  const mixedWf = await executePostConsentPeerWorkflow({
    targetOrigin: "https://seapulse-oracle.pages.dev",
    config: {
      shipment_id: "VR-BIO-2027-01",
      lane_id: "shanghai_rotterdam",
      cargo_profile: "biologics_2c_8c",
      custom_thermal_budget_hours: 860,
      chokepoints: lane1Ids,
      label: "Mixed Telemetry Audit",
      buildNote: ({ telemetrySourcePhrase }) => `Audit verified via ${telemetrySourcePhrase}.`,
    },
    outboundSlyData: {},
    initialBinding: mixedBinding,
    page: VeriRouteApp.page,
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ brand: "SeaPulse Marine Oracle", actions: { bridge: "./bridge/action-bridge.html" } }),
    }),
    bridgeExec: async () => ({ transport: "cross_origin_action_bridge", catalogCount: 3, result: mixedBatch }),
    ui: { setTransportStatus: (_cls, text) => mixedStatusLog.push(text) },
  });
  assert.equal(mixedWf.ok, true);
  assert.equal(mixedWf.liveCount, 4);
  assert.equal(mixedWf.fallbackCount, 2);
  assert.equal(mixedWf.isMixed, true);
  assert.match(mixedStatusLog.at(-1), /4\/6 Live · 2\/6 WMO Fallback/);
  assert.match(mixedWf.staged.staged_draft.dispatcher_note, /4\/6 Live · 2\/6 WMO Fallback/);
  const mixedDialogDetails = VeriRouteAssistantMount.reviewDetails("issue_reroute_advisory", {
    shipment_id: "VR-BIO-2027-01",
    chosen_corridor: "resilient",
    dispatcher_name: "Capt. Elena Vance",
    rationale: VeriRouteApp.page.currentComparison.decision_rationale,
    expected_version: VeriRouteApp.page.stateVersion,
  });
  assert.equal(mixedDialogDetails["Hazard Basis"], "4/6 Live Open-Meteo · 2/6 WMO Fallback");

  // 4. Cross-lane .every() check: Asia-Europe is now audited (incl. gibraltar & english_channel),
  //    but Transatlantic (which ALSO uses gibraltar & english_channel, plus missing north_atlantic_mid) MUST NOT be marked audited!
  assert.equal(
    isLaneAudited(VeriRouteApp.page.getState(), { page: VeriRouteApp.page, visualState: { relay: { auditMode: "audited_live" }, replayLaneId: null, replayTelemetryById: {} } }),
    true,
    "Fully synced Asia-Europe lane must be audited",
  );
  VeriRouteApp.page.selectCorridorComparison({ shipment_id: "VR-CRYO-2027-02" });
  assert.equal(
    VeriRouteApp.page.telemetryById.gibraltar?.digest_verified,
    true,
    "Shared gibraltar chokepoint is present from Asia-Europe sync",
  );
  assert.equal(VeriRouteApp.page.telemetryById.north_atlantic_mid, undefined, "Mid-North Atlantic was never synced");
  assert.equal(
    isLaneAudited(VeriRouteApp.page.getState(), { page: VeriRouteApp.page, visualState: { relay: { auditMode: "presync" }, replayLaneId: null, replayTelemetryById: {} } }),
    false,
    "Transatlantic MUST NOT be falsely marked audited when north_atlantic_mid is missing",
  );
});

test("59. [v3.2 VR-P1-04 + VR-R2-04] Universal validatePeerOrigin enforcement AND telemetry batch fingerprint receipt freshness invalidation", async () => {
  VeriRouteApp.page.setPeerOrigin("https://seapulse-oracle.pages.dev", { manifest_sha256: null });
  const vBefore = VeriRouteApp.page.stateVersion;
  const epochBefore = VeriRouteApp.page.peerEpoch;
  let fetchCalled = 0;

  for (const evil of [
    "https://evil.example",
    "javascript:alert(1)",
    "http://seapulse-oracle.pages.dev",
    "https://user:pass@seapulse-oracle.pages.dev",
    "data:text/html,evil",
  ]) {
    // 1. setPeerOrigin rejects without mutating peerMeta / peerEpoch / stateVersion
    const setRes = VeriRouteApp.page.setPeerOrigin(evil);
    assert.equal(setRes.ok, false, `setPeerOrigin must reject ${evil}`);
    assert.equal(VeriRouteApp.page.peerMeta.origin, "https://seapulse-oracle.pages.dev");
    assert.equal(VeriRouteApp.page.peerEpoch, epochBefore);
    assert.equal(VeriRouteApp.page.stateVersion, vBefore);

    // 2. discoverAndPinPeerManifest rejects BEFORE calling fetchImpl
    await assert.rejects(
      () =>
        discoverAndPinPeerManifest(evil, {
          page: VeriRouteApp.page,
          fetchImpl: async () => {
            fetchCalled += 1;
            return { ok: true, status: 200, text: async () => "{}" };
          },
        }),
      /peer_origin_rejected/,
    );

    // 3. executePostConsentPeerWorkflow rejects BEFORE calling fetchImpl
    const wfRes = await executePostConsentPeerWorkflow({
      targetOrigin: evil,
      config: { shipment_id: "VR-BIO-2027-01", lane_id: "shanghai_rotterdam", chokepoints: ["malacca", "cape_good_hope"] },
      outboundSlyData: {},
      initialBinding: VeriRouteApp.page.getPeerBinding(),
      page: VeriRouteApp.page,
      fetchImpl: async () => {
        fetchCalled += 1;
        return { ok: true, status: 200, text: async () => "{}" };
      },
    });
    assert.equal(wfRes.ok, false);
    assert.equal(wfRes.phase, "peer_origin_rejected");
  }
  assert.equal(fetchCalled, 0, "Zero HTTP requests may be issued to rejected peer origins");

  // 4. Static check: runParsedIntent in site.js must never read raw uncommitted peerOriginInput.value
  const siteJs = await readFile(new URL("../veriroute-desk/site.js", import.meta.url), "utf8");
  assert.ok(
    !/const\s+targetOrigin\s*=\s*\(peerOriginInput\?\.value/.test(siteJs),
    "runParsedIntent must not blindly consume raw uncommitted #peer-origin-input",
  );

  // 5. VR-R2-04: Receipt freshness (is_current) MUST invalidate whenever telemetry batch changes under the SAME manifest!
  VeriRouteApp.page.setPeerOrigin("https://seapulse-oracle.pages.dev", { manifest_sha256: null });
  VeriRouteApp.page.selectCorridorComparison({
    shipment_id: "VR-BIO-2027-01",
    cargo_profile: "biologics_2c_8c",
    custom_thermal_budget_hours: 860,
    vlsfo_price_usd_per_mt: 620,
    hazard_stress_mode: "live",
  });
  const fp0 = VeriRouteApp.page.computeTelemetryBatchFingerprint("VR-BIO-2027-01");
  const sealAt0 = await VeriRouteApp.page.issueRerouteAdvisory({
    shipment_id: "VR-BIO-2027-01",
    chosen_corridor: "resilient",
    dispatcher_name: "Capt. Elena Vance",
    expected_version: VeriRouteApp.page.stateVersion,
  });
  assert.equal(sealAt0.ok, true);
  assert.equal(sealAt0.receipt.payload.telemetry_fingerprint, fp0);
  assert.equal(VeriRouteApp.page.getState().latest_advisory?.is_current, true);

  // Ingest 6 fallback stations under the EXACT same peer manifest_sha256 (null) -> older 0-station receipt MUST become non-current!
  const lane1Ids = [...new Set([...TRADE_LANES.shanghai_rotterdam.primary.chokepointIds, ...TRADE_LANES.shanghai_rotterdam.resilient.chokepointIds])];
  const fbBatch1 = await buildDeterministicFallbackBatch(lane1Ids);
  const verified1 = await verifyTelemetryComparisonBatch(fbBatch1.result);
  VeriRouteApp.page.ingestPeerTelemetry(verified1.verified_snapshots, {
    last_sync_mode: "local_resilience_fallback",
    last_comparison_digest: fbBatch1.result.comparison_digest,
    last_comparison_digest_verified: true,
  });
  const fp1 = VeriRouteApp.page.computeTelemetryBatchFingerprint("VR-BIO-2027-01");
  assert.notEqual(fp1, fp0, "Replacing 0 stations with 6 fallback stations must change telemetry_fingerprint");
  assert.equal(
    VeriRouteApp.page.getState().latest_advisory?.is_current,
    false,
    "VR-R2-04: Replacing 0 stations with 6 stations under same manifest MUST invalidate older receipt's is_current",
  );
  assert.equal(VeriRouteApp.page.isAdvisoryCurrent(VeriRouteApp.page.getActiveShipmentAdvisory("VR-BIO-2027-01")), false);

  // Seal against the 6-station batch -> current; then ingest a refreshed batch -> invalidated again!
  const sealAt6 = await VeriRouteApp.page.issueRerouteAdvisory({
    shipment_id: "VR-BIO-2027-01",
    chosen_corridor: "resilient",
    dispatcher_name: "Capt. Elena Vance",
    expected_version: VeriRouteApp.page.stateVersion,
  });
  assert.equal(sealAt6.ok, true);
  assert.equal(VeriRouteApp.page.getState().latest_advisory?.is_current, true);
  const fbBatch2 = await compareChokepointsTelemetry(lane1Ids, { forceFallback: true, nowIso: "2026-12-27T18:30:00.000Z" });
  const verified2 = await verifyTelemetryComparisonBatch(fbBatch2);
  VeriRouteApp.page.ingestPeerTelemetry(verified2.verified_snapshots, {
    last_sync_mode: "cross_origin_action_bridge",
    last_comparison_digest: fbBatch2.comparison_digest,
    last_comparison_digest_verified: true,
  });
  assert.equal(
    VeriRouteApp.page.getState().latest_advisory?.is_current,
    false,
    "VR-R2-04: Refreshing telemetry batch under same manifest MUST invalidate prior receipt's is_current",
  );
});

test("60. [v3.2 VR-P1-05 + VR-R2-03] Per-shipment P-256 binding AND authoritative App.page tamper lock blocking UI, runParsedIntent & site-actions.js", async () => {
  // Freshly select and seal Shipment 1 (VR-BIO-2027-01)
  VeriRouteApp.page.setTamperedEnvelopeState(false);
  VeriRouteApp.page.setPeerOrigin("https://seapulse-oracle.pages.dev", { manifest_sha256: null });
  VeriRouteApp.page.selectCorridorComparison({
    shipment_id: "VR-BIO-2027-01",
    cargo_profile: "biologics_2c_8c",
    custom_thermal_budget_hours: 860,
    vlsfo_price_usd_per_mt: 620,
    hazard_stress_mode: "live",
  });
  // Clear prior Shipment 2 advisories from earlier tests to isolate cross-shipment leak verification
  VeriRouteApp.page.advisoriesByShipment.delete("VR-CRYO-2027-02");

  const s1Seal = await VeriRouteApp.page.issueRerouteAdvisory({
    shipment_id: "VR-BIO-2027-01",
    chosen_corridor: "resilient",
    dispatcher_name: "Capt. Elena Vance",
    expected_version: VeriRouteApp.page.stateVersion,
  });
  assert.equal(s1Seal.ok, true);

  const stateS1 = VeriRouteApp.page.getState();
  assert.equal(stateS1.active_shipment_id, "VR-BIO-2027-01");
  assert.equal(stateS1.latest_advisory?.shipment_id, "VR-BIO-2027-01");
  assert.equal(stateS1.latest_advisory?.is_current, true);

  // Switch to unsealed Shipment 2 (VR-CRYO-2027-02): latest_advisory MUST be null (never Shipment 1's seal!)
  VeriRouteApp.page.selectCorridorComparison({ shipment_id: "VR-CRYO-2027-02" });
  const stateS2 = VeriRouteApp.page.getState();
  assert.equal(stateS2.active_shipment_id, "VR-CRYO-2027-02");
  assert.equal(stateS2.latest_advisory, null, "Switching to unsealed Shipment 2 must NEVER leak Shipment 1's P-256 Sealed advisory");

  // Switch back to Shipment 1 (unchanged params): Shipment 1's seal is still current
  VeriRouteApp.page.selectCorridorComparison({ shipment_id: "VR-BIO-2027-01" });
  const stateS1Back = VeriRouteApp.page.getState();
  assert.equal(stateS1Back.latest_advisory?.advisory_id, s1Seal.advisory_id);
  assert.equal(stateS1Back.latest_advisory?.is_current, true);

  // Mutate Shipment 1 cargo to Cryo mRNA: old Biologics seal is no longer current for active state
  VeriRouteApp.page.selectCorridorComparison({ shipment_id: "VR-BIO-2027-01", cargo_profile: "mrna_cryo_neg70c" });
  const stateS1Drifted = VeriRouteApp.page.getState();
  assert.equal(stateS1Drifted.latest_advisory?.is_current, false, "Changing cargo must mark prior Biologics seal non-current");

  // VR-R2-03: Authoritative tamper lock in App.page blocks precheckAdvisory, issueRerouteAdvisory, AND direct site-actions.js!
  VeriRouteApp.page.selectCorridorComparison({
    shipment_id: "VR-BIO-2027-01",
    cargo_profile: "biologics_2c_8c",
    custom_thermal_budget_hours: 860,
  });
  const vBeforeTamper = VeriRouteApp.page.stateVersion;
  VeriRouteApp.page.setTamperedEnvelopeState(true, "fuel_mt: 2952.1 MT → 2952.2 MT (+0.1 MT)");
  assert.equal(VeriRouteApp.page.isTamperedEnvelopeActive(), true);
  assert.equal(VeriRouteApp.page.getState().tamper_lock_active, true);

  const preBlocked = VeriRouteApp.page.precheckAdvisory({
    shipment_id: "VR-BIO-2027-01",
    chosen_corridor: "resilient",
    dispatcher_name: "Capt. Elena Vance",
    rationale: VeriRouteApp.page.currentComparison.decision_rationale,
    expected_version: vBeforeTamper,
  });
  assert.equal(preBlocked.ok, false);
  assert.match(preBlocked.reason, /tampered_envelope_lock/);

  const issueBlocked = await VeriRouteApp.page.issueRerouteAdvisory({
    shipment_id: "VR-BIO-2027-01",
    chosen_corridor: "resilient",
    dispatcher_name: "Capt. Elena Vance",
    rationale: VeriRouteApp.page.currentComparison.decision_rationale,
    expected_version: vBeforeTamper,
  });
  assert.equal(issueBlocked.ok, false);
  assert.match(issueBlocked.reason, /tampered_envelope_lock/);

  // Direct site-actions.js issue_reroute_advisory execute() MUST ALSO be blocked while tampered!
  const registeredActions = new Map();
  registerVeriRouteSiteActions({ register: (def) => registeredActions.set(def.name, def) });
  const directActionRes = await registeredActions.get("issue_reroute_advisory").execute({
    shipment_id: "VR-BIO-2027-01",
    chosen_corridor: "resilient",
    dispatcher_name: "Capt. Elena Vance",
    rationale: VeriRouteApp.page.currentComparison.decision_rationale,
    expected_version: vBeforeTamper,
  });
  assert.equal(directActionRes.ok, false);
  assert.match(directActionRes.reason, /tampered_envelope_lock/);
  assert.equal(VeriRouteApp.page.stateVersion, vBeforeTamper, "Tamper-blocked issuance must not mutate stateVersion");

  // Static check: runParsedIntent in site.js must NEVER clear tamper state before dispatching seal_prompt
  const siteJsTxt = await readFile(new URL("../veriroute-desk/site.js", import.meta.url), "utf8");
  const runParsedMatch = siteJsTxt.match(/async function runParsedIntent\(intent\) \{[\s\S]*?if \(intent\.kind === "seal_prompt"\)/);
  assert.ok(runParsedMatch, "runParsedIntent must handle seal_prompt");
  assert.ok(
    !/tamper\.active\s*=\s*false|setTamperedEnvelopeState\(\s*false/.test(runParsedMatch[0]),
    "VR-R2-03: runParsedIntent MUST NEVER clear tamper lock before dispatching seal_prompt",
  );

  // Explicit restore clears tamper lock cleanly
  VeriRouteApp.page.setTamperedEnvelopeState(false);
  assert.equal(VeriRouteApp.page.isTamperedEnvelopeActive(), false);
  const blocked = checkSealAllowed({ tamperActive: true });
  assert.equal(blocked.ok, false);
  assert.match(blocked.reason, /tamper_lock_active/);
  const allowed = checkSealAllowed({ tamperActive: false });
  assert.equal(allowed.ok, true);
});

test("61. [v3.2 VR-P2-02 + VR-R2-06/07/08 & Stitch UX] SeaPulse true WebCrypto SHA-256 verification, provenance 87a5054d & 205 kb/s, and Stitch UX", async () => {
  const spHtml = await readFile(new URL("../seapulse-oracle/index.html", import.meta.url), "utf8");
  const spJs = await readFile(new URL("../seapulse-oracle/site.js", import.meta.url), "utf8");
  const spTel = await readFile(new URL("../seapulse-oracle/src/marine-telemetry.js", import.meta.url), "utf8");
  const vrHtml = await readFile(new URL("../veriroute-desk/index.html", import.meta.url), "utf8");
  const vrCss = await readFile(new URL("../veriroute-desk/styles.css", import.meta.url), "utf8");
  const checklist = await readFile(new URL("../BOSS_SIGNOFF_CHECKLIST.md", import.meta.url), "utf8");
  const provenance = await readFile(new URL("../PROVENANCE.md", import.meta.url), "utf8");
  const devpost = await readFile(new URL("../DEVPOST_SUBMISSION.md", import.meta.url), "utf8");

  // VR-R2-07: SeaPulse runs genuine WebCrypto verifyTelemetryDigest(snap) and excludes tampered snapshots from SHA-256 Digest Verified count!
  await SeaPulseApp.page.refreshAll({ forceFallback: true, nowIso: "2026-12-27T18:10:00.000Z" });
  const spAllOk = SeaPulseApp.page.getState();
  assert.equal(spAllOk.verified_digest_count, 8, "All 8 fresh SeaPulse snapshots must pass WebCrypto SHA-256 verification");
  assert.ok(spAllOk.chokepoints.every((c) => c.digest_verified === true));

  // Mutate 1 stored snapshot -> re-verify -> verified_digest_count MUST drop to 7!
  const mutatedMalacca = structuredClone(SeaPulseApp.page.snapshots.get("malacca"));
  mutatedMalacca.metrics.wave_height_m = Number((mutatedMalacca.metrics.wave_height_m + 0.1).toFixed(2));
  SeaPulseApp.page.snapshots.set("malacca", mutatedMalacca);
  const recheck = await SeaPulseApp.page.verifyAllStoredSnapshots();
  assert.equal(recheck.verified_count, 7, "VR-R2-07: Tampered SeaPulse snapshot must NOT count as SHA-256 Digest Verified");
  assert.equal(recheck.by_id.malacca, false);
  assert.equal(SeaPulseApp.page.getState().verified_digest_count, 7);
  await SeaPulseApp.page.refreshAll({ forceFallback: true, nowIso: "2026-12-27T18:10:00.000Z" });
  assert.equal(SeaPulseApp.page.getState().verified_digest_count, 8);

  // Zero "SHA-256 Signed" terminology anywhere on SeaPulse
  for (const [name, txt] of [["seapulse/index.html", spHtml], ["seapulse/site.js", spJs], ["seapulse/marine-telemetry.js", spTel]]) {
    assert.ok(!/SHA-256 Signed/i.test(txt), `${name} must use 'SHA-256 Digest Verified', not 'SHA-256 Signed'`);
  }
  assert.ok(spHtml.includes("SHA-256 Digest Verified"), "SeaPulse HTML must say SHA-256 Digest Verified");
  assert.ok(spJs.includes("SHA-256 Digest Verified"), "SeaPulse site.js must say SHA-256 Digest Verified");
  assert.ok(spJs.includes("verifyTelemetryDigest"), "SeaPulse site.js must call verifyTelemetryDigest");
  assert.ok(spHtml.includes("Hazard Index (0&ndash;100)"), "SeaPulse must explain Hazard Index (0-100)");
  assert.ok(spHtml.includes("Local Compare: Suez vs Cape"), "SeaPulse button 1 must read Local Compare: Suez vs Cape");
  assert.ok(spHtml.includes("Local Compare: North Atlantic"), "SeaPulse button 2 must read Local Compare: North Atlantic");
  assert.ok(spHtml.includes('id="btn-copy-focused-digest"'), "SeaPulse must include 1-click Copy SHA-256 button");
  assert.ok(!/\.innerHTML\s*=/i.test(spJs), "SeaPulse site.js must remain free of innerHTML");

  // VeriRoute Stitch UX + v3.2 Zero-CLS & Symmetric Select Polish
  const spCss = await readFile(new URL("../seapulse-oracle/styles.css", import.meta.url), "utf8");
  const vrJs = await readFile(new URL("../veriroute-desk/site.js", import.meta.url), "utf8");
  assert.match(vrCss, /\.compact-select\s*\{[^}]*max-width:\s*292px/s, ".compact-select must be widened to 292px");
  assert.match(vrCss, /\.compact-select\s*\{[^}]*appearance:\s*none[^}]*padding:\s*0\s+32px\s+0\s+11px[^}]*background-position:\s*right\s+11px\s+center/s, ".compact-select must use symmetric 11px inline SVG chevron");
  assert.match(vrCss, /\.field-group\s+select\s*\{[^}]*appearance:\s*none[^}]*padding:\s*6px\s+32px\s+6px\s+10px[^}]*background-position:\s*right\s+11px\s+center/s, ".field-group select must use symmetric inline SVG chevron");
  assert.ok(vrHtml.includes('id="decision-status-stage"'), "VeriRoute must use unified fixed-height #decision-status-stage");
  assert.ok(vrHtml.includes('id="presync-status-callout"'), "VeriRoute must include #presync-status-callout inside #decision-status-stage");
  assert.match(vrCss, /\.decision-status-stage\s*\{[^}]*height:\s*82px/s, ".decision-status-stage must lock 82px desktop height");
  assert.match(vrCss, /\.command-strip\s*\{[^}]*position:\s*relative/s, ".command-strip must anchor floating workflow overlays");
  assert.match(vrCss, /\.workflow-stage\s*\{[^}]*position:\s*absolute/s, ".workflow-stage must float as overlay to prevent CLS");
  assert.match(spCss, /\.focused-station-bar\s*\{[^}]*min-height:\s*64px/s, "SeaPulse .focused-station-bar must lock min-height 64px");
  assert.ok(!/presyncCtaRow\.hidden\s*=\s*audited/.test(vrJs), "VeriRoute must never hide #presync-cta-row after sync (Zero-CLS 2-row CTA zone)");
  assert.ok(vrHtml.includes("0 B private data sent when auditing Site B"), "4-Hop Relay must show 1-line privacy connector hint");
  assert.ok(vrHtml.includes("btn-tertiary"), "Stage Draft must be visually demoted from primary competition");

  // VR-P0-01: BOSS_SIGNOFF_CHECKLIST strictly mandates public YouTube (< 120s), removing Vimeo / unlisted / direct upload
  assert.match(checklist, /public YouTube video/i, "Checklist must specify public YouTube video");
  assert.ok(!/Vimeo|unlisted or public|directly to Devpost/i.test(checklist), "Checklist must NOT suggest Vimeo, unlisted YouTube, or direct Devpost video upload");

  // VR-R2-06 & VR-R2-08: Runtime provenance cites agentic-web@87a5054d (39/origin, 78 total) and exact measured audio bitrate (206 kb/s)
  assert.match(provenance, /87a5054d/, "PROVENANCE.md must cite cognizant-ai-labs/agentic-web commit 87a5054d");
  assert.match(devpost, /87a5054d/, "DEVPOST_SUBMISSION.md must cite cognizant-ai-labs/agentic-web commit 87a5054d");
  assert.match(provenance, /206\s*kb\/s/, "PROVENANCE.md must report exact measured 206 kb/s audio bitrate");
  assert.ok(!/192\s*kb\/s/.test(provenance), "PROVENANCE.md must not retain unmeasured 192 kb/s claim");
});

test("62. [v3.2 Bug 1 + Combinatorial Outcome Copy] Calm Primary retention NEVER calls a positive reserve a breach across all 2 lanes x 3 cargos x 2 modes x 3 thermal budgets", () => {
  const calmAtlanticTele = {
    english_channel: {
      chokepoint_id: "english_channel",
      source: "open_meteo_live",
      metrics: { wave_height_m: 1.0, swell_height_m: 0.6, wind_speed_kt: 14.0, wind_gust_kt: 19.0 },
      hazard_score: 18,
      risk_band: "Low",
      speed_penalty_factor: computeNavalSpeedFactor(1.0, 14.0),
      digest_verified: true,
    },
    north_atlantic_mid: {
      chokepoint_id: "north_atlantic_mid",
      source: "open_meteo_live",
      metrics: { wave_height_m: 1.6, swell_height_m: 1.0, wind_speed_kt: 15.0, wind_gust_kt: 20.0 },
      hazard_score: 24,
      risk_band: "Low",
      speed_penalty_factor: computeNavalSpeedFactor(1.6, 15.0),
      digest_verified: true,
    },
    gibraltar: {
      chokepoint_id: "gibraltar",
      source: "open_meteo_live",
      metrics: { wave_height_m: 0.8, swell_height_m: 0.5, wind_speed_kt: 12.0, wind_gust_kt: 16.0 },
      hazard_score: 14,
      risk_band: "Low",
      speed_penalty_factor: computeNavalSpeedFactor(0.8, 12.0),
      digest_verified: true,
    },
  };

  // Exact Boss repro: Rotterdam -> NY on calm live H24 with both corridors thermally SAFE
  const calmAtl = compareCorridorOptions({
    laneId: "rotterdam_new_york",
    cargoProfileId: "mrna_cryo_neg70c",
    telemetryById: calmAtlanticTele,
    customThermalBudgetHours: 800,
    hazardStressMode: "live",
  });
  assert.equal(calmAtl.recommended_choice, "primary");
  assert.notEqual(calmAtl.resilient.thermal_status, "EXCURSION_RISK");
  assert.ok(calmAtl.resilient.thermal_margin_hours > 500);
  const calmSummary = buildAgentOutcomeSummary(calmAtl, { isLocalReplay: false, verifiedCount: 3, totalCount: 3 });
  assert.equal(calmSummary.tone, "primary");
  assert.ok(!/breach/i.test(calmSummary.afterText), `Calm Primary retention MUST NOT mention breach: ${calmSummary.afterText}`);
  assert.match(calmSummary.afterText, /North Atlantic Direct Retained: H24 Calm · \+[\d.]+h Reserve · Saves [\d.]+ MT Fuel · 0 B Leaked/);

  // Thermal breach retention (Cryo mRNA 757h on Shanghai -> Rotterdam where Cape genuinely breaches!) MUST still cite breach
  const cryoBreach = compareCorridorOptions({
    laneId: "shanghai_rotterdam",
    cargoProfileId: "mrna_cryo_neg70c",
    customThermalBudgetHours: 757,
    hazardStressMode: "live",
  });
  assert.equal(cryoBreach.recommended_choice, "primary");
  assert.equal(cryoBreach.resilient.thermal_status, "EXCURSION_RISK");
  const breachSummary = buildAgentOutcomeSummary(cryoBreach, { isLocalReplay: false, verifiedCount: 6, totalCount: 6 });
  assert.match(breachSummary.afterText, /Suez \/ Red Sea Retained: \+[\d.]+h Reserve \(avoids -[\d.]+h breach\) · 0 B Leaked/);

  // Exhaustive combinatorial sweep: 2 lanes x 3 cargos x 2 stress modes x 3 thermal budgets = 36 combinations
  for (const laneId of TRADE_LANE_IDS) {
    const laneStress = getStressModeForLane(laneId);
    const tele = laneId === "rotterdam_new_york" ? calmAtlanticTele : {};
    for (const cargoProfileId of CARGO_PROFILE_IDS) {
      for (const hazardStressMode of ["live", laneStress]) {
        for (const budget of [200, null, 1200]) {
          const cmp = compareCorridorOptions({
            laneId,
            cargoProfileId,
            telemetryById: tele,
            customThermalBudgetHours: budget,
            hazardStressMode,
          });
          assert.equal(cmp.ok, true);
          assert.ok(!cmp.decision_rationale.includes("+-"), `Double sign in rationale: ${cmp.decision_rationale}`);
          const sum = buildAgentOutcomeSummary(cmp, { isLocalReplay: false, verifiedCount: 3, totalCount: 3 });
          assert.ok(sum && sum.afterText.length > 10);
          assert.ok(!sum.afterText.includes("+-"), `Double sign in outcome: ${sum.afterText}`);
          // NEVER label a positive +XXh reserve as a breach!
          assert.ok(
            !/avoids\s+\+[\d.]+h\s+breach/i.test(sum.afterText),
            `Positive reserve mislabeled as breach in [${laneId}/${cargoProfileId}/${hazardStressMode}/${budget}]: ${sum.afterText}`,
          );
          if (cmp.all_routes_unsafe) {
            assert.equal(sum.tone, "danger");
            assert.match(sum.afterText, /NO SAFE ROUTE/);
          }
        }
      }
    }
  }
});

test("63. [v3.2 Bug 2 Single-Source-of-Truth Relay] Zero SIMULATED LOCAL REPLAY vs Live SHA-256 contradiction across lane switches", async () => {
  const visual = {
    relay: createRelayState(),
    lastRelayLaneId: "shanghai_rotterdam",
    lastRelayRouteLabel: null,
    lastRelaySealed: false,
    lastRelayLiveCount: -1,
    lastRelayFallbackCount: -1,
    sweepInProgress: false,
    revealedChokepoints: new Set(),
    replayLaneId: "shanghai_rotterdam",
    replayTelemetryById: {},
    replayComparison: null,
    activeVesselTrack: "resilient",
    vesselTransfer: null,
    walkthroughRunning: false,
    walkthroughCompleted: true,
  };

  // Simulate local walkthrough completed on Shanghai -> Rotterdam (0 live telemetry)
  VeriRouteApp.page.setPeerOrigin("https://seapulse-oracle.pages.dev", { manifest_sha256: null });
  VeriRouteApp.page.telemetryById = {};
  VeriRouteApp.page.selectCorridorComparison({
    shipment_id: "VR-BIO-2027-01",
    cargo_profile: "biologics_2c_8c",
    custom_thermal_budget_hours: 860,
    hazard_stress_mode: "live",
  });
  const lane1Ids = [...new Set([...TRADE_LANES.shanghai_rotterdam.primary.chokepointIds, ...TRADE_LANES.shanghai_rotterdam.resilient.chokepointIds])];
  const replayBatch = await buildDeterministicFallbackBatch(lane1Ids);
  for (const snap of replayBatch.result.snapshots) {
    visual.replayTelemetryById[snap.chokepoint_id] = { ...snap, digest_verified: true };
  }
  visual.relay = transitionRelayState(createRelayState(), {
    type: "RELAY_REROUTE_VERIFIED",
    localReplay: true,
    total: 6,
    liveCount: 0,
    fallbackCount: 6,
    routeLabel: "Cape of Good Hope",
  });
  assert.equal(getEffectiveTelemetryMap("shanghai_rotterdam", VeriRouteApp.page, visual).isLocalReplay, true);

  // Switch to unaudited Rotterdam -> NY: relay MUST reset to STANDBY (NOT stale Shanghai local replay!)
  VeriRouteApp.page.selectCorridorComparison({ shipment_id: "VR-CRYO-2027-02" });
  const atlStandbyState = VeriRouteApp.page.getState();
  syncRelayStateForLane(atlStandbyState, { page: VeriRouteApp.page, visualState: visual });
  assert.equal(visual.relay.isLocalReplay, false, "Unaudited lane must NOT inherit Shanghai local replay");
  assert.equal(visual.relay.auditMode, "presync");
  assert.ok(!/SIMULATED/i.test(visual.relay.badgeText), `Standby badge leaked replay: ${visual.relay.badgeText}`);
  assert.equal(getEffectiveTelemetryMap("rotterdam_new_york", VeriRouteApp.page, visual).isLocalReplay, false);

  // Ingest 3/3 live verified telemetry for Rotterdam -> NY (calm H24 -> North Atlantic Direct)
  const { sha256Hex } = await import("../veriroute-desk/src/crypto-receipt.js");
  const liveSnaps = await Promise.all(
    [
      { chokepoint_id: "english_channel", wave: 1.0, swell: 0.6, wind: 14, gust: 19, hazard: 18 },
      { chokepoint_id: "north_atlantic_mid", wave: 1.6, swell: 1.0, wind: 15, gust: 20, hazard: 24 },
      { chokepoint_id: "gibraltar", wave: 0.8, swell: 0.5, wind: 12, gust: 16, hazard: 14 },
    ].map(async (s) => {
      const body = {
        chokepoint_id: s.chokepoint_id,
        source: "open_meteo_live",
        observed_at_utc: "2026-12-28T16:30:00.000Z",
        metrics: { wave_height_m: s.wave, swell_height_m: s.swell, wave_period_s: 7.0, wind_speed_kt: s.wind, wind_gust_kt: s.gust, wind_direction_deg: 240 },
        hazard_score: s.hazard,
        risk_band: "Low",
        speed_penalty_factor: computeNavalSpeedFactor(s.wave, s.wind),
      };
      return { ...body, snapshot_digest: `sha256:${await sha256Hex(body)}`, digest_verified: true };
    }),
  );
  // Even if visual.relay was somehow stale in localReplay mode, syncRelayStateForLane MUST override to Live!
  visual.relay.isLocalReplay = true;
  visual.relay.auditMode = "audited_local_replay";
  visual.relay.badgeText = "SIMULATED LOCAL REPLAY · 0 NETWORK CALLS";

  VeriRouteApp.page.ingestPeerTelemetry(liveSnaps, { last_sync_mode: "cross_origin_action_bridge" });
  const atlLiveState = VeriRouteApp.page.getState();
  syncRelayStateForLane(atlLiveState, { page: VeriRouteApp.page, visualState: visual });
  assert.equal(getEffectiveTelemetryMap("rotterdam_new_york", VeriRouteApp.page, visual).isLocalReplay, false);
  assert.equal(visual.relay.isLocalReplay, false, "Live 3/3 lane MUST NEVER keep isLocalReplay=true");
  assert.equal(visual.relay.auditMode, "audited_live");
  assert.match(visual.relay.badgeText, /LIVE SITE B VERIFIED · 3\/3 SHA-256/);
  assert.match(visual.relay.nodes.seal.detail, /North Atlantic Direct/);

  // Toggle Sim N. Atlantic Storm while live-verified -> relay updates route label to Southern Azores Track while keeping Live SHA-256!
  VeriRouteApp.page.selectCorridorComparison({
    shipment_id: "VR-CRYO-2027-02",
    hazard_stress_mode: "north_atlantic_storm_surge",
  });
  syncRelayStateForLane(VeriRouteApp.page.getState(), { page: VeriRouteApp.page, visualState: visual });
  assert.equal(visual.relay.isLocalReplay, false);
  assert.match(visual.relay.badgeText, /LIVE SITE B VERIFIED · 3\/3 SHA-256/);
  assert.match(visual.relay.nodes.seal.detail, /Southern Azores Track/);
});

test("64. [v3.2 Bug 3 Adaptive Per-Lane Storm Stress] Sim N. Atlantic Storm flips calm Atlantic to Southern Azores Track without leaking Red Sea stress", () => {
  const calmAtlanticTele = {
    english_channel: {
      chokepoint_id: "english_channel",
      source: "open_meteo_live",
      metrics: { wave_height_m: 1.0, swell_height_m: 0.6, wind_speed_kt: 14.0, wind_gust_kt: 19.0 },
      hazard_score: 18,
      risk_band: "Low",
      speed_penalty_factor: computeNavalSpeedFactor(1.0, 14.0),
      digest_verified: true,
    },
    north_atlantic_mid: {
      chokepoint_id: "north_atlantic_mid",
      source: "open_meteo_live",
      metrics: { wave_height_m: 1.6, swell_height_m: 1.0, wind_speed_kt: 15.0, wind_gust_kt: 20.0 },
      hazard_score: 24,
      risk_band: "Low",
      speed_penalty_factor: computeNavalSpeedFactor(1.6, 15.0),
      digest_verified: true,
    },
    gibraltar: {
      chokepoint_id: "gibraltar",
      source: "open_meteo_live",
      metrics: { wave_height_m: 0.8, swell_height_m: 0.5, wind_speed_kt: 12.0, wind_gust_kt: 16.0 },
      hazard_score: 14,
      risk_band: "Low",
      speed_penalty_factor: computeNavalSpeedFactor(0.8, 12.0),
      digest_verified: true,
    },
  };

  // Overlay check: red_sea_surge_50 NEVER touches north_atlantic_mid; north_atlantic_storm_surge ONLY touches north_atlantic_mid
  const redSeaOnAtl = applyHazardStressOverlay("north_atlantic_mid", calmAtlanticTele.north_atlantic_mid, "red_sea_surge_50");
  assert.equal(redSeaOnAtl.hazard_score, 24);
  assert.equal(Boolean(redSeaOnAtl.simulated_surge), false);

  const stormOnAtl = applyHazardStressOverlay("north_atlantic_mid", calmAtlanticTele.north_atlantic_mid, "north_atlantic_storm_surge");
  assert.equal(stormOnAtl.simulated_surge, true);
  assert.ok(stormOnAtl.metrics.wave_height_m >= 6.2, `Expected wave >= 6.2m, got ${stormOnAtl.metrics.wave_height_m}`);
  assert.ok(stormOnAtl.metrics.wind_speed_kt >= 44.0, `Expected wind >= 44kt, got ${stormOnAtl.metrics.wind_speed_kt}`);
  assert.ok(stormOnAtl.hazard_score >= 62, `Expected hazard >= 62, got ${stormOnAtl.hazard_score}`);

  const stormOnGib = applyHazardStressOverlay("gibraltar", calmAtlanticTele.gibraltar, "north_atlantic_storm_surge");
  assert.equal(stormOnGib.hazard_score, 14, "North Atlantic storm must NOT mutate Gibraltar");

  // All 3 cargo profiles on Rotterdam -> NY: Live H24 retains Primary; Sim N. Atlantic Storm flips to green Southern Azores Track!
  for (const cargo of CARGO_PROFILE_IDS) {
    const liveCmp = compareCorridorOptions({
      laneId: "rotterdam_new_york",
      cargoProfileId: cargo,
      telemetryById: calmAtlanticTele,
      hazardStressMode: "live",
    });
    assert.equal(liveCmp.recommended_choice, "primary", `Calm Live H24 ${cargo} must retain Primary`);

    const stormCmp = compareCorridorOptions({
      laneId: "rotterdam_new_york",
      cargoProfileId: cargo,
      telemetryById: calmAtlanticTele,
      hazardStressMode: "north_atlantic_storm_surge",
    });
    assert.equal(stormCmp.hazard_stress_mode, "north_atlantic_storm_surge");
    assert.equal(stormCmp.primary.simulated_surge_applied, true);
    assert.equal(stormCmp.resilient.simulated_surge_applied, false);
    assert.equal(stormCmp.recommended_choice, "resilient", `Storm ${cargo} must reroute to Southern Azores Track`);
    assert.equal(stormCmp.recommended_label, "Southern Azores Track");
    assert.match(stormCmp.decision_rationale, /\[Simulated N\. Atlantic Storm\]/);
    assert.ok(!/Red Sea Surge/i.test(stormCmp.decision_rationale), "Transatlantic rationale must NEVER cite Red Sea Surge");

    const corrRat = buildCorridorRationale(stormCmp, "southern_azores_track");
    assert.match(corrRat, /\[Simulated N\. Atlantic Storm\]/);
  }

  // Switching lanes without passing hazard_stress_mode resets lane-specific stress mode cleanly to "live"
  VeriRouteApp.page.selectCorridorComparison({
    shipment_id: "VR-BIO-2027-01",
    hazard_stress_mode: "red_sea_surge_50",
  });
  assert.equal(VeriRouteApp.page.hazardStressMode, "red_sea_surge_50");
  VeriRouteApp.page.selectCorridorComparison({ shipment_id: "VR-CRYO-2027-02" });
  assert.equal(VeriRouteApp.page.hazardStressMode, "live", "Switching to Transatlantic must reset red_sea_surge_50 to live");

  VeriRouteApp.page.selectCorridorComparison({
    shipment_id: "VR-CRYO-2027-02",
    hazard_stress_mode: "north_atlantic_storm_surge",
  });
  assert.equal(VeriRouteApp.page.hazardStressMode, "north_atlantic_storm_surge");
  const stormDialog = VeriRouteAssistantMount.reviewDetails("issue_reroute_advisory", {
    shipment_id: "VR-CRYO-2027-02",
    chosen_corridor: "resilient",
    dispatcher_name: "Capt. Elena Vance",
    rationale: VeriRouteApp.page.currentComparison.decision_rationale,
    expected_version: VeriRouteApp.page.stateVersion,
  });
  assert.equal(stormDialog["Hazard Basis"], "Simulated N. Atlantic Storm (What-If)");

  VeriRouteApp.page.selectCorridorComparison({ shipment_id: "VR-BIO-2027-01" });
  assert.equal(VeriRouteApp.page.hazardStressMode, "live", "Switching back to Asia-Europe must reset north_atlantic_storm_surge to live");

  // Intent parser routes Atlantic simulated storm cleanly while keeping default scenario chip honest live
  assert.equal(parseMaritimeIntent("Simulate North Atlantic storm on Rotterdam to NY").hazard_stress_mode, "north_atlantic_storm_surge");
  assert.equal(parseMaritimeIntent("disable simulated N. Atlantic storm").hazard_stress_mode, "live");
  assert.equal(parseMaritimeIntent("Stress-test Rotterdam → NY North Atlantic storm").hazard_stress_mode, null);
});

test("65. [v3.2 Bug 4 + Zero-CLS Feedback + SeaPulse Drawer Polish] Dynamic breakdown summary, adaptive lane stress UI config, sr-only feedback, and SeaPulse drawer pill/URL polish", async () => {
  assert.equal(
    formatPhysicsBreakdownSummary("shanghai_rotterdam"),
    "Full Cost & Physics Breakdown (Suez vs Cape / Thermal Bars & CO₂)",
  );
  assert.equal(
    formatPhysicsBreakdownSummary("rotterdam_new_york"),
    "Full Cost & Physics Breakdown (Direct vs Azores / Thermal Bars & CO₂)",
  );

  const redSeaCfg = getLaneStressUiConfig("shanghai_rotterdam");
  assert.equal(redSeaCfg.stressMode, "red_sea_surge_50");
  assert.equal(redSeaCfg.buttonLabel, "Sim +50% Red Sea Surge");
  assert.equal(redSeaCfg.badgeText, "SIM +50% RED SEA");

  const atlCfg = getLaneStressUiConfig("rotterdam_new_york");
  assert.equal(atlCfg.stressMode, "north_atlantic_storm_surge");
  assert.equal(atlCfg.buttonLabel, "Sim N. Atlantic Storm");
  assert.equal(atlCfg.badgeText, "SIM N. ATLANTIC STORM");

  const vrHtml = await readFile(new URL("../veriroute-desk/index.html", import.meta.url), "utf8");
  const vrJs = await readFile(new URL("../veriroute-desk/site.js", import.meta.url), "utf8");
  const spHtml = await readFile(new URL("../seapulse-oracle/index.html", import.meta.url), "utf8");
  const spJs = await readFile(new URL("../seapulse-oracle/site.js", import.meta.url), "utf8");
  const spCss = await readFile(new URL("../seapulse-oracle/styles.css", import.meta.url), "utf8");

  assert.ok(vrHtml.includes('id="full-physics-summary"'), "VeriRoute must assign id=#full-physics-summary");
  assert.ok(vrHtml.includes('id="advisory-form-feedback" class="sr-only"'), "VeriRoute #advisory-form-feedback must be sr-only for 0.0px CLS");
  assert.ok(!/\.innerHTML\s*=/i.test(vrJs), "VeriRoute site.js must preserve 0 innerHTML");
  assert.ok(spHtml.includes('id="inspector-summary-pill"'), "SeaPulse drawer summary pill must have id=#inspector-summary-pill");
  assert.ok(spJs.includes("Action Bridge · CORS * ▴"), "SeaPulse drawer summary pill must flip ▾ -> ▴ when expanded");
  assert.ok(spCss.includes("#oracle-network-url { white-space: nowrap;"), "SeaPulse NETWORK URL must not wrap mid-hostname on desktop");
  assert.ok(!/\.innerHTML\s*=/i.test(spJs), "SeaPulse site.js must preserve 0 innerHTML");
});

test("66. [v3.2 Hostile-QA Fixes #2 & #4] Primary KPI signs (+$ savings, -days faster) and Sealed status line parity after Restore", () => {
  const calmAtlanticTele = {
    english_channel: {
      chokepoint_id: "english_channel",
      source: "open_meteo_live",
      metrics: { wave_height_m: 1.0, swell_height_m: 0.6, wind_speed_kt: 14.0, wind_gust_kt: 19.0 },
      hazard_score: 18,
      risk_band: "Low",
      speed_penalty_factor: computeNavalSpeedFactor(1.0, 14.0),
      digest_verified: true,
    },
    north_atlantic_mid: {
      chokepoint_id: "north_atlantic_mid",
      source: "open_meteo_live",
      metrics: { wave_height_m: 1.6, swell_height_m: 1.0, wind_speed_kt: 15.0, wind_gust_kt: 20.0 },
      hazard_score: 24,
      risk_band: "Low",
      speed_penalty_factor: computeNavalSpeedFactor(1.6, 15.0),
      digest_verified: true,
    },
    gibraltar: {
      chokepoint_id: "gibraltar",
      source: "open_meteo_live",
      metrics: { wave_height_m: 0.8, swell_height_m: 0.5, wind_speed_kt: 12.0, wind_gust_kt: 16.0 },
      hazard_score: 14,
      risk_band: "Low",
      speed_penalty_factor: computeNavalSpeedFactor(0.8, 12.0),
      digest_verified: true,
    },
  };

  // Primary retained on calm Atlantic: positive +$ savings, negative -days (faster!), primary vs resilient order
  const calmAtl = compareCorridorOptions({
    laneId: "rotterdam_new_york",
    cargoProfileId: "mrna_cryo_neg70c",
    telemetryById: calmAtlanticTele,
    hazardStressMode: "live",
  });
  assert.equal(calmAtl.recommended_choice, "primary");
  const primaryKpis = computeHeroDecisionKpis(calmAtl);
  assert.equal(primaryKpis.costLabel, "Primary Cost Savings");
  assert.match(primaryKpis.costVal, /^\+\$[\d,]+$/, `Primary savings must be positive +$, got ${primaryKpis.costVal}`);
  assert.match(primaryKpis.transitVal, /^-[\d.]+ days$/, `Primary faster transit must be negative -days, got ${primaryKpis.transitVal}`);
  assert.equal(primaryKpis.transitSub, `${calmAtl.primary.total_transit_days}d vs ${calmAtl.resilient.total_transit_days}d`);

  // Resilient recommended on Suez vs Cape: Net Safety Premium +$ and positive +days unchanged
  const suezCape = compareCorridorOptions({
    laneId: "shanghai_rotterdam",
    cargoProfileId: "biologics_2c_8c",
    customThermalBudgetHours: 860,
    hazardStressMode: "live",
  });
  assert.equal(suezCape.recommended_choice, "resilient");
  const resilientKpis = computeHeroDecisionKpis(suezCape);
  assert.equal(resilientKpis.costLabel, "Net Safety Premium");
  assert.match(resilientKpis.costVal, /^\+\$[\d,]+$/);
  assert.match(resilientKpis.transitVal, /^\+[\d.]+ days$/);
  assert.equal(resilientKpis.transitSub, `${suezCape.resilient.total_transit_days}d vs ${suezCape.primary.total_transit_days}d`);

  // Fix #4: Sealed status line reports exact Sealed ADV-... & bound state version (never "verified and ready to seal")
  const sealedLine = formatDraftStatusLine({
    state: { state_version: 19, active_shipment_id: "VR-BIO-2027-01", current_comparison: suezCape, staged_draft: null },
    isTamperedHere: false,
    isCurrentSealed: true,
    activeAdvSummary: { advisory_id: "ADV-VR-BIO-2027-01-001", bound_state_version: 18 },
    auditedNow: true,
    inlineErrorMessage: "",
  });
  assert.equal(sealedLine, "Sealed ADV-VR-BIO-2027-01-001 · ECDSA P-256 Verified (bound v18)");
  assert.ok(!/ready to seal/i.test(sealedLine));
});

test("67. [v3.2 Hostile-QA Fixes #1, #3 & #5] Refusal Dismiss + Escape, stale error clearing, nowrap select, and crisp sealed/breakdown copy", async () => {
  const vrHtml = await readFile(new URL("../veriroute-desk/index.html", import.meta.url), "utf8");
  const vrCss = await readFile(new URL("../veriroute-desk/styles.css", import.meta.url), "utf8");
  const vrJs = await readFile(new URL("../veriroute-desk/site.js", import.meta.url), "utf8");

  assert.ok(vrHtml.includes('id="btn-dismiss-refusal"'), "Refusal banner must include Dismiss button");
  assert.ok(vrHtml.includes('id="refusal-banner-text"'), "Refusal banner must wrap text separately from Dismiss button");
  assert.ok(vrJs.includes('event.key !== "Escape"'), "site.js must support Escape dismissal of floating banners");
  assert.ok(vrJs.includes("showRefusalBanner("), "site.js must preserve Dismiss button when showing refusal messages");
  assert.match(vrJs, /if \(intent\.kind !== "seal_prompt" && intent\.kind !== "out_of_scope"\)\s*\{\s*setAdvisoryFeedback\(""\);/s, "runParsedIntent must clear stale feedback on scenario switch");
  assert.match(vrCss, /\.compact-select\s*\{[^}]*-moz-appearance:\s*none[^}]*max-width:\s*292px[^}]*white-space:\s*nowrap/s, ".compact-select must prevent wrapping and include -moz-appearance: none");
  assert.ok(vrJs.includes("SEALED ${activeRec.advisory_id} · P-256 VERIFIED"), "Sealed inline banner must stay concise without clipping");
  assert.ok(!/\.innerHTML\s*=/i.test(vrJs), "VeriRoute site.js must maintain 0 innerHTML");
});
