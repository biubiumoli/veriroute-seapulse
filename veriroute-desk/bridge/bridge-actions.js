// Cross-origin Action Bridge for VeriRoute Desk.
// Shares ONLY public non-PII corridor/shipment catalog (get_shipment_state) with callerOrigins: ["*"].
// Confidential sly_data fields (shipper_account_id, cargo_invoice_usd, insurance_policy_ref,
// contact_email, api_key) are NEVER loaded or exposed in this bridge.
import {
  CARGO_PROFILES,
  CARGO_PROFILE_IDS,
  TRADE_LANES,
  TRADE_LANE_IDS,
  compareCorridorOptions,
} from "../src/route-physics.js";
import { PRIVATE_SLY_KEYS } from "../src/privacy-guard.js";

class VeriRouteBridgeActions {
  static EVERY_SITE = ["*"];

  static registerActions(actions) {
    actions.register(VeriRouteBridgeActions.getShipmentStateAction());
  }

  static getShipmentStateAction() {
    return {
      name: "get_shipment_state",
      description:
        "Read VeriRoute Desk's public non-PII maritime corridor catalog, baseline cold-chain route comparisons, and SeaPulse Marine Oracle reference link. Never exposes confidential shipper sly_data. Changes nothing.",
      effect: "read",
      availability: "bridge",
      callerOrigins: VeriRouteBridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
      execute: () => ({
        service: "VeriRoute Desk",
        protocol_profile: "Open Agentic Web MVP Profile 0.3",
        page_url: new URL("../", import.meta.url).href,
        trade_lanes: TRADE_LANE_IDS.map((id) => ({
          id,
          name: TRADE_LANES[id].name,
          vessel_class: TRADE_LANES[id].vesselClass,
          baseline_comparison: compareCorridorOptions({
            laneId: id,
            cargoProfileId: id === "shanghai_rotterdam" ? "biologics_2c_8c" : "mrna_cryo_neg70c",
          }),
        })),
        cargo_profiles: CARGO_PROFILE_IDS.map((id) => ({
          id,
          label: CARGO_PROFILES[id].label,
          setpoint_c: CARGO_PROFILES[id].setpointC,
        })),
        peer_oracle: {
          name: "SeaPulse Marine Oracle",
          page_url: "https://seapulse-oracle.pages.dev/",
          network_url: "https://seapulse-oracle.pages.dev/seapulse_oracle",
        },
        sly_data_isolation: {
          policy: "deny-by-default",
          private_fields_excluded: [...PRIVATE_SLY_KEYS],
        },
      }),
    };
  }
}

export const registerActions = VeriRouteBridgeActions.registerActions;
