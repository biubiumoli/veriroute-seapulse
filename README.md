# VeriRoute Desk × SeaPulse Marine Oracle (`v3.2`)

Two live, interoperable static **Open Agentic Websites** built on the **Cognizant Open Agentic Web MVP Profile 0.3** specification for maritime cold-chain disruption triage.

## Live Production Origins (Cloudflare Pages, HTTPS + CORS `*`)

- **Origin 1 — VeriRoute Desk (Operations Workbench)**: https://veriroute-desk.pages.dev
  - Network Discovery: https://veriroute-desk.pages.dev/veriroute_desk
  - Action Bridge: https://veriroute-desk.pages.dev/bridge/action-bridge.html
- **Origin 2 — SeaPulse Marine Oracle (Reusable Telemetry Peer)**: https://seapulse-oracle.pages.dev
  - Network Discovery: https://seapulse-oracle.pages.dev/seapulse_oracle
  - Action Bridge: https://seapulse-oracle.pages.dev/bridge/action-bridge.html

## Highlights

- **Unmodified Official Runtime (`78 / 78` files, `0 bytes diff`)**: Both origins ship Cognizant's untouched `agentify-website` starter runtime (`cognizant-ai-labs/agentic-web@87a5054d`, 39 files per origin).
- **Zero-CLS Dual-Origin Choreography**: Anti-spoiler pre-sync state (`0` pre-consent cross-origin calls), 4-Node Live Agent Relay, 15s zero-network local walkthrough, animated SVG cargo vessel rerouting (`0` land crossings across all 4 routes), adaptive per-lane storm stress (`Sim +50% Red Sea Surge` & `Sim N. Atlantic Storm`), and `0.0 px` layout stability across all 11 named states and 36 combinatorial states.
- **Cryptographic & Privacy Boundaries**: Deny-by-default `sly_data` firewall (`0 B` confidential fields leaked), SHA-256 telemetry digests verified via Web Crypto, ECDSA P-256 advisory sealing with optimistic `expected_version` locking, and main-stage 1-byte tamper interception & lock.

## Verify Locally (Node 22+)

```bash
# Run full 67-test unit, cartography, agency, privacy & crypto suite
node --test tests/veriroute-core.test.mjs

# Validate both HOCON -> compiled .network.json bundles with official Cognizant builder
node scripts/build_network.mjs --check veriroute-desk/veriroute_desk.hocon --manifest veriroute-desk/agent-manifest.json --runtime veriroute-desk/runtime
node scripts/build_network.mjs --check seapulse-oracle/seapulse_oracle.hocon --manifest seapulse-oracle/agent-manifest.json --runtime seapulse-oracle/runtime
```

## Documentation

- [DEVPOST_SUBMISSION.md](./DEVPOST_SUBMISSION.md) — Full architecture & challenge submission narrative
- [PROVENANCE.md](./PROVENANCE.md) — Runtime integrity, SHA-256 file inventory & upstream attribution
- [DISCLOSURE.md](./DISCLOSURE.md) — AI-assisted engineering & live API transparency disclosure
