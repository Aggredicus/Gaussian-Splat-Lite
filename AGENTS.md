# Repository guidance for contributors and coding agents

Read [CONTRIBUTING.md](CONTRIBUTING.md) and [Licensing Compliance](docs/LicensingCompliance.md) before proposing changes.

- Preserve the original upstream license, notice and credit. Mark modified inherited files prominently, and preserve compatible formatting and syntax.
- Review new or changed code, dependencies, formats, assets, model weights, geographic data and examples for the intended use and distribution. A public URL, upstream inclusion or a passing build does not establish permission.
- Keep client data and authorization records private. Do not commit credentials or private imagery; do not train on client observations without permission.
- Complete the PR licensing checklist with evidence or an explanation of non-applicability. Treat pending rights entries as unresolved. Do not alter review records to make a build pass; a maintainer must review actual rights and artifact evidence.
- Preserve technical and licensing checks. Do not bypass the release-rights gate, or claim an affected format or asset was excluded without verifying the compiled distribution.
- Never publish a commercial release or affected public artifact with unresolved material rights. Report any current public distribution risk promptly and propose removal, remediation or suspension.
- Distinguish fixture tests, actual mobile or GPU acceptance and real survey validation. Do not present an estimate as certified measurement.

The [README roadmap](README.md#development-roadmap) identifies current workstreams. Keep project-specific changes focused and reviewable.
