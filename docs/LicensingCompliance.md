# Licensing, attribution and data-use compliance

**Policy version:** 1.0 — December 13, 2026  
**Scope:** Permaculture Terrain Explorer (independent Gaussian Splat Lite fork), Digital Twin Studio, first-person Explorer, examples, local tools, dependencies, data, captures, project exports and published artifacts.

This is a contributor and release policy, not a replacement for any license or legal advice. The original [Apache 2.0 license](../LICENSE), [NOTICE](../NOTICE), [third-party notices](../THIRD_PARTY_LICENSES.md), asset-specific permissions and provider terms control. The project permits commercial use of the Apache-licensed software subject to its conditions; this does not establish that all bundled components, data or existing distributions are cleared. The stricter review and release safeguards below are project policy, not additional terms imposed on recipients of Apache-licensed code.

## 1. Mandatory source and distribution obligations

For redistribution under Apache 2.0 section 4:

- Supply the full Apache license with source and compiled distributions.
- Put prominent change notices in each modified upstream file. Preserve existing file headers; use a comment suitable for the file type, e.g. `Modified by contributors to the Aggredicus fork: [brief description].` For formats without comments, investigate a compliant method and obtain review before distributing; do not insert invalid syntax or assume a Git log alone suffices.
- Retain applicable upstream copyright, patent, trademark and attribution notices in distributed source. Preserve the applicable NOTICE attributions in a readable form accompanying the distributed work.
- Do not imply endorsement by William Liu, upstream contributors, or third-party licensors. Apache 2.0 does not grant general trademark rights or unrestricted patent clearance.
- Retain the complete applicable license texts and notices of bundled dependencies (including code copied into source, generated JavaScript, WASM, native binaries, codecs and assets). Apply each license's own conditions; an SPDX identifier alone may not meet notice or source obligations.

Project packaging standard: include LICENSE, NOTICE and THIRD_PARTY_LICENSES.md plus any additional required third-party license texts in the actual site artifact, release archive and package as applicable. Provide a discoverable Licenses & Data Sources interface in the viewer, Studio and Explorer. Inspect the compiled artifact, not merely the repository. Preserve upstream author credit and distinguish fork contributions. For historical modified files, compare against the upstream fork base and review the complete delta.

## 2. Dependency and format review

Before adding, upgrading or bundling a dependency, record its exact version/commit, origin, license expression and full text, copyright, transitive components, distribution scope, obligations and review evidence. Include JavaScript, Rust, C/WASM toolchain runtime portions, native and Python dependencies and model weights where distributed. Distinguish build-only tools from shipped components. Review separately for internal use, public demo distribution, customer delivery and paid hosted deployment.

Existing third-party notices cover SparkJS, PlayCanvas/SuperSplat, selected Rust dependencies, libwebp and Emscripten/musl, among others. They are a baseline, not proof of complete coverage. Audit the actual dependency lockfiles and built artifacts, including Three.js and fflate, and capture a versioned software bill of materials (SBOM) for each release.

### LCC2: restricted format — open compliance issue

LCC2 support is inherited from upstream. Its [XGRIDS white paper](https://github.com/xgrids/LCC2Whitepaper), section 5, contains separate conditional terms, not an Apache or MIT grant. Review the exact version applicable to the implementation. The terms include visible attribution with the provider's prescribed wording, notices for modifications, providing the white paper to recipients, redistribution authorization/ownership notices, written competitive-AI training restrictions, open publication obligations for specified derivatives, prohibited uses, termination and other legal conditions.

Project policy: hold LCC2-enabled commercial distribution and use pending documented legal/maintainer review; also promptly review existing public distribution and remediate or suspend affected functionality if obligations cannot be met. Do not add LCC2 assets to learning, benchmarking or reconstruction pipelines while clearance is unresolved. If retaining the format, implement all applicable conditions, including visible attribution, recipient terms and any required publication; do not rely on a README acknowledgment alone. Otherwise remove it from the relevant distributed build and verify that runtime code, exports, CLI, documentation and bundled samples no longer expose the restricted implementation. Merely hiding a UI option is not evidence of removal. Do not unilaterally publish private client data to satisfy a format condition: obtain appropriate clearance or use an alternative.

## 3. Data and asset acceptance

Software licensing does not grant rights to imagery, terrain, models, textures, fonts, icons, training examples, screenshots or client data. Public availability or a raw GitHub URL is not proof of redistribution permission.

For each external asset or dataset, record:
- Asset ID, source URL, creator/rights holder, version or acquisition date, retrieval date and checksum where feasible.
- Applicable license/terms URL and version; evidence of permission for intended use, modification, storage, display, redistribution and training (assess each separately).
- Required credit/notice, restrictions, geographic coverage, and for spatial measurements the CRS, vertical datum, units and accuracy metadata.
- Review status (pending, approved for specified uses, or restricted), reviewer, review date, and permitted publication destinations. Keep private authorization records outside public Git.

| Source | Policy |
| --- | --- |
| USGS 3DEP | National Map 3DEP products are public domain; verify the specific product and preserve source metadata and credit. |
| USDA NAIP | Prefer verified public-domain imagery; preserve provider attribution and confirm the specific delivery terms. |
| Mapzen/AWS Terrain Tiles | Mixed source-specific conditions; retain applicable source credits, review geographic source and terms, and carry attribution into derived outputs as required. |
| Other LiDAR portals / open imagery | Check each dataset, not just its catalog or hosting provider. |
| Original drone/ground photography | Obtain all necessary capture, processing and publication permissions; preserve rights and privacy separately from geometric accuracy. |
| Proprietary street imagery / Google Maps | Project policy excludes extraction, reconstruction, texture creation and training from proprietary imagery absent specific permission and compatible terms. Ordinary reference links are not a grant of data rights. |
| Inherited sample models and previews | Verify creator, license and redistribution rights for examples/JunkShop-SH3.sog, its associated previews and other inherited assets. Pending means not cleared. Replace, remove or suspend public delivery if rights cannot be established. |
| Synthetic fixtures | Document generation and provenance; verify any inputs have compatible rights. Label synthetic measurements as synthetic. |

No new unverified external asset may be merged into public distribution. For existing unverified assets, record the gap and prioritize remediation; this policy does not itself remove or license them. Preserve license metadata in project manifests, exported layers and derived assets as applicable. Never use client observations for cross-project learning without permission covering that purpose.

## 4. Commercial use, hosting and client protection

The Apache-licensed renderer can be used in paid landscape design services and derivative products subject to its license and separate component/data terms. Keep development and noncommercial public demonstration separate from commercial transaction or SaaS hosting. Use an appropriate local or commercial hosting service for production client workflows; review its terms and security. GitHub Pages is not the production commercial SaaS host.

Keep real client addresses, captures, property models, credentials and access tokens out of public Git/Pages unless explicit, informed publication authorization and applicable rights exist. Use restricted storage, retention/deletion rules, permissioned asset references and agreements covering capture, processing, delivery and optional learning. Do not embed long-lived write credentials in browser code.

Business capture and professional services require a separate operational review: comply with applicable FAA drone requirements (including Part 107 where applicable), Michigan professional surveying rules and other applicable laws. Treat estimated drainage, earthworks and terrain outputs as planning aids; do not offer regulated surveying or engineering services or certify measurements without appropriate qualifications and review.

## 5. Pull request and release protocol

The contributor proposing a change supplies the evidence; the maintainer reviews and records acceptance. Obtain qualified legal advice when terms are unclear, nonstandard or incompatible. Automated scans are aids, not legal clearance.

For every PR, complete the licensing section in the PR template, or explain why each item is not applicable. Do not approve new unresolved license, asset or privacy risks. Existing gaps must not be represented as resolved; escalate and remediate before affected redistribution. No maintainer waiver can override a third-party license or applicable law.

For every candidate public or commercial release, record the commit, artifact hashes, dependency inventory/SBOM, exact licenses/notices, asset rights inventory, format-specific review, hosting/data handling, automated results, manual attribution inspection and reviewer disposition. Keep sensitive contracts private; record non-sensitive references to evidence. Commercial release approval requires a documented rights review, appropriate client agreements and hosting, and verified technical acceptance. If there is an unresolved material issue, withhold the affected release or exclude the affected component/data and verify exclusion. Review new provider terms, lockfile changes and upstream merges before promotion. If a rights issue is discovered after release, stop affected distribution as appropriate, preserve evidence, investigate, and publish a corrective release or remove the material. Git history may retain old material; history remediation is a separate authorized action.

### Candidate release automation

The Pages candidate workflow now checks modification notices against the original fork base, packages exact source license/notice documents, records installed JavaScript package notices and dependency inventories, generates an npm CycloneDX SBOM plus Rust dependency metadata, and verifies candidate artifact hashes and credits links. It retains review inventories as CI evidence without uploading the application binary while rights review is open. The structural rights gate reads `licenses/release-rights.json`; any missing, pending or undocumented disposition blocks main-branch Pages publication. It is not a legal adjudicator and does not establish that a claimed exclusion actually removed all code or assets. Maintainers must review evidence against the actual artifact and invalidate affected decisions when code, dependencies, data or terms change. Separate npm/native distribution gates and required branch rules remain to be implemented. An existing deployment is not automatically withdrawn by the new workflow; promptly review and remove or suspend affected public content as appropriate.

These changes require a successful candidate build and browser check before reporting implementation as verified. The upstream comparison covers modified existing files at the pinned baseline; new additions, renamed/binary files and other source obligations still require review.

### Remaining automation backlog

- Complete the shipped-component inventory and audit the actual bundled JavaScript/WASM/native artifacts against the generated npm/Rust dependency evidence.
- Extend existing candidate Pages packaging and browser checks to npm/native distributions and complete manual attribution/format review.
- Flag unreviewed dependencies, modified upstream files without notices, unregistered assets, restricted formats and missing provenance for human review.
- Require the appropriate compliance and technical checks before release; configure repository rules where available. Do not use automated approval as a substitute for legal review.

## 6. Initial audit and remediation register

Baseline: main commit `af0265e014d6c94bd74fd5c8076af1077227c2d8`, inspected December 13, 2026. This is an initial source review, not a complete distribution audit.

| Item | Current status | Required action |
| --- | --- | --- |
| Root LICENSE, NOTICE, third-party document | Present in source; candidate packaging added | Verify candidate build and completeness. |
| Modified upstream files | Candidate marks all 10 modified inherited paths in the reviewed fork delta | Verify CI and review future changes. |
| Compiled website and package | Not cleared; candidate credits and packaging implemented | Verify actual compiled output and complete rights review. |
| Bundled dependencies | Incomplete audit | Review all shipped components and generate SBOM. |
| LCC2 | Restricted / unresolved | Review existing public distribution promptly; comply or exclude. Hold affected commercial release. |
| Inherited demo and preview rights | Unverified | Confirm or replace/remove; do not treat upstream inclusion as clearance. |
| Geographic data credits and exports | Partial | Verify source-specific obligations, carry attribution/provenance to exports. |
| Commercial hosting and client agreements | Pending | Establish approved hosting, privacy and operational policies before customer deployment. |
| CI licensing checks and release evidence | Candidate Pages checks implemented; CI acceptance pending | Finish shipped-component review, npm/native gates and required repository rules. |

## Primary references

- [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0.html), especially sections 2–6 and 9.
- [Apache guidance on LICENSE and NOTICE](https://infra.apache.org/licensing-howto.html).
- [XGRIDS LCC2 White Paper](https://github.com/xgrids/LCC2Whitepaper), sections 5–6.
- [GitHub Pages product terms](https://docs.github.com/en/site-policy/github-terms/github-terms-for-additional-products-and-features) and [Pages limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits).
- [USGS 3DEP LiDAR data](https://data.usgs.gov/datacatalog/data/USGS%3Ab7e353d2-325f-4fc6-8d95-01254705638a), [1 m DEM](https://data.usgs.gov/datacatalog/data/USGS%3A77ae0551-c61e-4979-aedd-d797abdcde0e) and [data citation](https://www.usgs.gov/centers/eros/data-citation/).
- [NAIP data terms](https://registry.opendata.aws/naip/), [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) and [source attribution](https://github.com/tilezen/joerd/blob/master/docs/attribution.md).
- [Google Maps Platform terms](https://cloud.google.com/maps-platform/terms).
- [FAA Part 107](https://www.faa.gov/uas/commercial_operators) and [Michigan professional surveyors](https://www.michigan.gov/en/lara/bureau-list/bpl/occ/prof/surveyors).

Review the applicable current terms at the time of use and retain the relevant version in the compliance evidence.
