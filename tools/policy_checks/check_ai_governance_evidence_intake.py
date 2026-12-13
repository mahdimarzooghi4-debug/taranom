#!/usr/bin/env python3
"""TRN-TECH-319: validate AI governance evidence references for human review only.

This offline preflight reads bounded metadata only. It never reads datasets,
health data, credentials, model bytes, clinical records, or human decisions.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path
import re
import sys

MAX_BYTES = 96 * 1024
CONTRACT = "TRN-TECH-319"
ROOT_FIELDS = {"schema_version", "contract", "package_ref", "packs"}
PACK_CODES = ("DATA", "CLINICAL", "RUNTIME", "EVALUATION", "REVIEW")
PACK_FIELDS = {
    "DATA": {
        "source_owner_ref", "source_provenance_ref", "legal_basis_ref",
        "field_eligibility_ref", "consent_form_version", "consent_purpose_ref",
        "withdrawal_rule_ref", "deletion_propagation_ref", "retention_rule_ref",
    },
    "CLINICAL": {
        "intended_use_ref", "clinical_protocol_ref", "screening_boundary_ref",
        "emergency_warning_ref", "referral_escalation_ref", "incident_handling_ref",
        "accountable_clinical_owner_ref",
    },
    "RUNTIME": {
        "model_artifact_ref", "model_license_review_ref", "runtime_selection_ref",
        "internal_runtime_ref", "security_controls_ref", "monitoring_plan_ref",
        "rollback_plan_ref", "supported_version_ref",
    },
    "EVALUATION": {
        "evaluation_design_ref", "evaluation_thresholds_ref",
        "independent_validation_ref", "bias_review_ref", "safety_review_ref",
        "clinical_owner_ref", "technical_owner_ref",
    },
    "REVIEW": {
        "medical_committee_role_ref", "technical_committee_role_ref",
        "reviewer_identity_verification_ref", "conflict_of_interest_rule_ref",
        "quorum_rule_ref", "candidate_digest_binding_ref",
        "separate_activation_authority_ref",
    },
}
REF = re.compile(r"(?:intake|owner|evidence|source|legal|consent|rule|clinical|protocol|model|license|runtime|security|monitor|rollback|version|evaluation|review|committee|identity|digest|authority):[A-Za-z0-9][A-Za-z0-9._:/-]{1,119}\\Z")
TOKEN = re.compile(r"[A-Za-z0-9][A-Za-z0-9._:/-]{0,119}\\Z")


def _unique_pairs(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError("DUPLICATE_JSON_KEY")
        result[key] = value
    return result


def _reject_constant(_value):
    raise ValueError("NONFINITE_JSON")


def _valid_ref(value):
    return isinstance(value, str) and REF.fullmatch(value) is not None


def inspect_manifest(manifest):
    """Report absent metadata only; never produce an approval or activation result."""
    if not isinstance(manifest, dict) or set(manifest) != ROOT_FIELDS:
        raise ValueError("INVALID_MANIFEST_SCHEMA")
    if (not isinstance(manifest["schema_version"], int)
            or isinstance(manifest["schema_version"], bool)
            or manifest["schema_version"] != 1
            or manifest["contract"] != CONTRACT):
        raise ValueError("UNSUPPORTED_INTAKE_CONTRACT")
    package_ref = manifest["package_ref"]
    if not _valid_ref(package_ref) or not package_ref.startswith("intake:"):
        raise ValueError("INVALID_INTAKE_REFERENCE")
    rows = manifest["packs"]
    if not isinstance(rows, list) or len(rows) > len(PACK_CODES):
        raise ValueError("INVALID_PACK_LIST")

    by_code = {}
    for row in rows:
        if not isinstance(row, dict):
            raise ValueError("INVALID_PACK_ROW")
        code = row.get("code")
        if not isinstance(code, str) or code not in PACK_CODES:
            raise ValueError("UNKNOWN_AI_EVIDENCE_PACK")
        if code in by_code:
            raise ValueError("DUPLICATE_AI_EVIDENCE_PACK")
        state = row.get("state")
        if not isinstance(state, str) or state not in {"NOT_RECEIVED", "RECEIVED_UNREVIEWED"}:
            raise ValueError("UNSUPPORTED_EVIDENCE_STATE")
        allowed = {"code", "state"} | (PACK_FIELDS[code] if state == "RECEIVED_UNREVIEWED" else set())
        if not {"code", "state"}.issubset(row) or not set(row).issubset(allowed):
            raise ValueError("INVALID_AI_PACK_FIELDS")
        by_code[code] = row

    output = []
    missing_total = 0
    for code in PACK_CODES:
        row = by_code.get(code)
        state = row["state"] if row else "NOT_RECEIVED"
        required = PACK_FIELDS[code]
        missing = []
        if row is None or state == "NOT_RECEIVED":
            missing = sorted(required)
        else:
            for field in sorted(required):
                if field not in row:
                    missing.append(field)
                    continue
                value = row[field]
                if field.endswith("_ref"):
                    valid = _valid_ref(value)
                else:
                    valid = isinstance(value, str) and TOKEN.fullmatch(value) is not None
                if not valid:
                    missing.append(field)
        missing_total += len(missing)
        output.append({"code": code, "state": state, "missing_fields": missing})

    complete = missing_total == 0
    return {
        "contract": CONTRACT,
        "package_ref": package_ref,
        "status": "COMPLETE_FOR_OWNER_REVIEW" if complete else "AI_GOVERNANCE_EVIDENCE_INCOMPLETE",
        "pack_count": len(PACK_CODES),
        "packs_complete_for_review": sum(not row["missing_fields"] for row in output),
        "missing_field_count": missing_total,
        "packs": output,
        "real_data_training_allowed": False,
        "candidate_review_ready": False,
        "joint_medical_technical_approval_recorded": False,
        "human_activation_authorized": False,
        "production_inference_allowed": False,
        "national_release_allowed": False,
    }


def read_manifest(path: Path):
    with path.open("rb") as stream:
        raw = stream.read(MAX_BYTES + 1)
    if len(raw) > MAX_BYTES:
        raise ValueError("MANIFEST_TOO_LARGE")
    try:
        return json.loads(raw.decode("utf-8"), object_pairs_hook=_unique_pairs,
                          parse_constant=_reject_constant)
    except (UnicodeError, json.JSONDecodeError) as error:
        raise ValueError("INVALID_JSON") from error


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest", type=Path)
    parser.add_argument("--report-json", type=Path)
    args = parser.parse_args(argv)
    try:
        report = inspect_manifest(read_manifest(args.manifest))
        rendered = json.dumps(report, ensure_ascii=False, indent=2) + "\\n"
        if args.report_json:
            args.report_json.write_text(rendered, encoding="utf-8")
        else:
            sys.stdout.write(rendered)
        return 0
    except (OSError, ValueError):
        sys.stderr.write("AI governance intake could not be validated; private evidence content was not read.\\n")
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
