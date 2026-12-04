# RecallDesk — Live Federal Product Recall & Consumer Safety Open Agentic Desk

**RecallDesk** is a zero-backend **Open Agentic Website** conforming to **MVP Profile 0.3** (`cognizant-ai-labs/agentic-web`). It unifies live **FDA (Food, Drugs, Medical Devices)**, **CPSC (Consumer Products)**, and **NHTSA (Vehicle VIN Decode & Safety Recalls)** lookups directly inside the visitor's browser, isolates private household watchlists strictly on the visitor's origin, exposes public read-only recall lookups to any external agentic website via a cross-origin Action Bridge (`callerOrigins: ["*"]`), and ships a 1-line `<recall-badge>` Web Component for the Open Agentic Web community.

> **Built for:** Cognizant Open Agentic Web Challenge  
> **Live Open Agentic Website:** https://webinstudio-plugins.github.io/recalldesk/  
> **Demo Video (1:00 Live Walkthrough):** https://youtu.be/8hNii4OlUqg  
> **Devpost Submission:** https://devpost.com/software/recalldesk-k394ve  
> **Official Cognizant Registry PR:** https://github.com/cognizant-ai-labs/agentic-web/pull/147  
> **Agent Manifest:** https://webinstudio-plugins.github.io/recalldesk/agent-manifest.json  
> **Resolved Agent Network JSON:** https://webinstudio-plugins.github.io/recalldesk/recall_desk.network.json  
> **License:** MIT

---

## Why RecallDesk?

Consumer safety notices are split across three separate US federal agencies — **openFDA**, **CPSC SaferProducts**, and **NHTSA** — each with incompatible schemas and search interfaces. Families, clinicians, and developers need one unified, privacy-preserving safety desk that **both humans and peer web agents** can query directly without sending private household inventory or vehicle VINs to a third-party backend.

### Core Open Agentic Web Capabilities (MVP Profile 0.3)

1. **Zero-Backend Live Federal CORS Lookups (`public-lookups.js`)**
   - **FDA Enforcement API (`api.fda.gov`)**: Food, Drug, and Medical Device recalls with official FDA Class I / II / III classification, lot/UPC `codeInfo`, recalling firm, status, and distribution pattern.
   - **CPSC SaferProducts API (`saferproducts.gov`)**: Consumer product recall numbers, named hazards, official remedies, and affected units.
   - **NHTSA vPIC & Vehicle Recalls (`vpic.nhtsa.dot.gov`, `api.nhtsa.gov`)**: Strict 17-character VIN validation (excluding I, O, Q), vehicle decoding, and model-level safety campaign retrieval with graceful timeout resilience.
2. **2-Agent Portable Neuro SAN Network (`recall_desk.hocon` → `recall_desk.network.json`)**
   - **`recall_desk_assistant` (Front Agent)**: Runs in Cognizant's unmodified official browser `runtime/` with visitor BYOK (defaulting to Mozilla Otari `https://api.otari.ai/api/v1`, plus OpenRouter, OpenAI, Anthropic, and Gemini), CRUSE tables/charts, and 7 registered `website_*` site actions.
   - **`hazard_triage_specialist` (Specialist Agent)**: Compares multi-record live notices, preserves agency boundaries (never assigns FDA classes to CPSC notices), and extracts lot/UPC codes and remedy steps strictly from live tool results.
3. **Strict Trust Boundaries & Irreversible Confirmation**
   - **Local-Only Private State**: Household Safety Watchlist (`add_watchlist_item`, `remove_watchlist_item`) and Remedy Packets stay strictly inside the visitor's browser.
   - **Confirmed Irreversible Action (`issue_safety_packet`)**: Requires same-turn `expectedVersion` optimistic locking, read-only `checkSafetyPacket` validation, and an explicit visitor confirmation dialog before computing a **Web Crypto SHA-256** integrity digest over the downloadable JSON / Markdown Safety Remedy Packet.
   - **Live Peer Delegation (`Agent Atlas`)**: Linked to `https://agent-atlas-phi.vercel.app/agent_atlas` (verified with `check_partner.mjs`), triggering the browser runtime's visitor Consent Card before any cross-origin peer request.
4. **Public Cross-Origin Action Bridge (`bridge/bridge-actions.js`)**
   - Shares **only** the 3 public read-only federal recall lookups (`search_fda_recalls`, `search_cpsc_recalls`, `decode_vehicle_vin`) with `callerOrigins: ["*"]`. The bridge module does not even import household watchlist state.
5. **Reusable Community Building Block (`embed/recall-badge.js`)**
   - Drop a single line onto any HTML page or Open Agentic Website to show live Shadow-DOM-encapsulated recall status:

```html
<script type="module" src="https://webinstudio-plugins.github.io/recalldesk/embed/recall-badge.js"></script>
<recall-badge query="stroller" agency="cpsc"></recall-badge>
<recall-badge query="salmonella" agency="fda"></recall-badge>
```

---

## Architecture & Conformance Artifacts

```text
recalldesk/
├── index.html                    # Editorial consumer safety registry & embedded runtime slots
├── styles.css                    # Warm archival ledger UI (responsive 1440 / 1280 / 390)
├── script.js / desk-ui.js        # Shared App.page state machine, watchlist, SHA-256 packet issuer
├── public-lookups.js             # Live CORS FDA, CPSC, and NHTSA federal API client
├── site.js / site-actions.js     # Official runtime boot, 7 local actions & confirmation dialog
├── bridge/
│   ├── action-bridge.html        # Generated cross-origin peer bridge frame
│   ├── agent-manifest.json       # Generated bridge manifest
│   └── bridge-actions.js         # Isolated read-only wildcard (callerOrigins: "*") peer actions
├── embed/
│   └── recall-badge.js           # Zero-dependency <recall-badge> Web Component
├── recall_desk.hocon             # Canonical Neuro SAN HOCON source
├── recall_desk.network.json      # Generated resolved portable network JSON
├── agent-manifest.json           # Open Agentic Web MVP Profile 0.3 manifest
├── agent-mcp.json                # Static bundle MCP declaration
├── links.json                    # Network link map
├── .well-known/                  # Generated nsdeploy discovery files
├── runtime/                      # Unmodified Cognizant Open Agentic Web browser runtime
└── tests/                        # 16 automated Node conformance & runtime integration tests
```

---

## Verification & Local Run

```bash
# 1. Run all 16 automated runtime, bridge-isolation, API-mapping, and confirmation tests
node --test tests/*.test.mjs

# 2. Serve locally on any static HTTP server (no build step required)
npx serve .
```

All 6 generated discovery/bridge files are verified up-to-date against Cognizant's official `build_network.mjs --check` with **0 errors, 0 warnings**, and **0 runtime file modifications**.
