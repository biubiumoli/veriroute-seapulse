/**
 * SeaPulse Marine Oracle — Page controller & shared App.page state.
 * Safe to import in Node 22+ with zero DOM side effects on import.
 */
import {
  CHOKEPOINTS,
  CHOKEPOINT_IDS,
  compareChokepointsTelemetry,
  fetchChokepointTelemetry,
  verifyTelemetryDigest,
} from "./src/marine-telemetry.js";

class SeaPulsePage {
  constructor() {
    this.snapshots = new Map();
    this.verifiedDigests = new Map();
    this.lastComparison = null;
    this.lastComparisonVerified = false;
    this.selectedId = "bab_el_mandeb";
    this.stateVersion = 1;
    this.listeners = new Set();
  }

  chokepointIds() {
    return [...CHOKEPOINT_IDS];
  }

  selectChokepoint(chokepointId) {
    if (!CHOKEPOINTS[chokepointId]) return false;
    this.selectedId = chokepointId;
    this.notify();
    return true;
  }

  subscribe(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  notify() {
    for (const listener of this.listeners) {
      try {
        listener(this.getState());
      } catch (error) {
        console.error("SeaPulse UI subscriber error:", error);
      }
    }
  }

  async _storeAndVerifySnapshot(snap) {
    if (!snap || !snap.chokepoint_id) return false;
    const verification = await verifyTelemetryDigest(snap);
    this.snapshots.set(snap.chokepoint_id, snap);
    this.verifiedDigests.set(snap.chokepoint_id, Boolean(verification.valid));
    return Boolean(verification.valid);
  }

  /**
   * Re-run WebCrypto SHA-256 digest verification over all currently stored snapshots.
   * Only snapshots whose recomputed canonical SHA-256 matches snapshot_digest count as verified.
   */
  async verifyAllStoredSnapshots() {
    let verifiedCount = 0;
    const results = {};
    for (const id of CHOKEPOINT_IDS) {
      const snap = this.snapshots.get(id);
      if (!snap) {
        this.verifiedDigests.set(id, false);
        results[id] = false;
        continue;
      }
      const check = await verifyTelemetryDigest(snap);
      const valid = Boolean(check.valid);
      this.verifiedDigests.set(id, valid);
      results[id] = valid;
      if (valid) verifiedCount += 1;
    }
    this.notify();
    return { verified_count: verifiedCount, total_loaded: this.snapshots.size, by_id: results };
  }

  getState() {
    let verifiedDigestCount = 0;
    const chokepoints = CHOKEPOINT_IDS.map((id) => {
      const station = CHOKEPOINTS[id];
      const latest = this.snapshots.get(id) || null;
      const digestVerified = Boolean(latest && this.verifiedDigests.get(id) === true);
      if (digestVerified) verifiedDigestCount += 1;
      return {
        id: station.id,
        name: station.name,
        region: station.region,
        coordinates: { lat: station.lat, lon: station.lon },
        trade_corridor: station.tradeCorridor,
        advisory_note: station.advisoryNote,
        digest_verified: digestVerified,
        latest_snapshot: latest ? structuredClone(latest) : null,
      };
    });

    const pageHref =
      typeof window !== "undefined" && window.location?.href
        ? window.location.href
        : "https://seapulse-oracle.pages.dev/";

    return {
      service: "SeaPulse Marine Oracle",
      protocol_profile: "Open Agentic Web MVP Profile 0.3",
      page_url: pageHref,
      bridge_policy: "Public read-only telemetry shared via callerOrigins ['*']",
      telemetry_sources: [
        "Open-Meteo Marine API (wave_height, wave_period, swell_wave_height)",
        "Open-Meteo Forecast API (wind_speed_10m, wind_gusts_10m, wind_direction_10m)",
      ],
      state_version: this.stateVersion,
      selected_chokepoint: this.selectedId,
      verified_digest_count: verifiedDigestCount,
      last_comparison_verified: this.lastComparisonVerified,
      chokepoints,
      last_comparison: this.lastComparison ? structuredClone(this.lastComparison) : null,
    };
  }

  async queryChokepoint(chokepointId, options = {}) {
    const result = await fetchChokepointTelemetry(chokepointId, options);
    if (!result.ok) {
      return result;
    }
    this.selectedId = chokepointId;
    await this._storeAndVerifySnapshot(result);
    this.stateVersion += 1;
    this.notify();
    return structuredClone(result);
  }

  async compareChokepoints(chokepointIds, options = {}) {
    const result = await compareChokepointsTelemetry(chokepointIds, options);
    if (!result.ok) {
      return result;
    }
    await Promise.all(result.snapshots.map((snap) => this._storeAndVerifySnapshot(snap)));
    const compVer = await verifyTelemetryDigest(result);
    this.lastComparison = result;
    this.lastComparisonVerified = Boolean(compVer.valid);
    this.stateVersion += 1;
    this.notify();
    return structuredClone(result);
  }

  async refreshAll(options = {}) {
    const results = await Promise.all(
      CHOKEPOINT_IDS.map((id) => fetchChokepointTelemetry(id, options)),
    );
    await Promise.all(
      results.filter((snap) => snap.ok).map((snap) => this._storeAndVerifySnapshot(snap)),
    );
    this.stateVersion += 1;
    this.notify();
    return results;
  }
}

export class App {
  static page = new SeaPulsePage();
}
