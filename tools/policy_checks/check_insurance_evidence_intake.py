#!/usr/bin/env python3
"""TRN-TECH-318: validate INS-01 evidence metadata for owner review only.

The validator reads bounded references and metadata. It never follows evidence,
contacts an insurer, verifies a licence, processes member/claim data, or permits
an insurance decision, wallet adjustment, payment, or release.
"""
from __future__ import annotations

import argparse
from datetime import date
import json
from pathlib import Path
import re
import sys

MAX_BYTES = 64 * 1024
CONTRACT = "TRN-TECH-318"
ROOT_FIELDS = {"schema_version", "contract", "package_ref", "provider_pack"}
BASE_FIELDS = {"state"}
REQUIRED_FIELDS = {
    "provider_ref", "legal_entity_ref", "licence_evidence_ref",
    "responsibility_matrix_ref", "api_spec_ref", "sandbox_ref",
    "authentication_profile_ref", "signing_profile_ref", "request_schema_ref",
    "response_schema_ref", "correlation_rule_ref", "idempotency_rule_ref",
    "error_catalog_ref", "revocation_rule_ref", "rate_limit_rule_ref",
    "field_purpose_matrix_ref", "consent_version", "retention_rule_ref",
    "withdrawal_rule_ref", "audit_rule_ref", "breach_rule_ref",
    "decision_semantics_ref", "appeal_owner_ref", "appeal_timeline_ref",
    "reconciliation_rule_ref", "correction_authority_ref", "document_version",
}
REF = re.compile(r"(?:intake|owner|evidence|provider|entity|licence|contract|api|sandbox|auth|signing|schema|rule|consent|decision):[A-Za-z0-9][A-Za-z0-9._:/-]{1,119}\\Z")
TOKEN = re.compile(r"[A-Za-z0-9][A-Za-z0-9._:/-]{0,119}\\Z")
VERSION = re.compile(r"[A-Za-z0-9][A-Za-z0-9._-]{0,39}\\Z")
DATE = re.compile(r"[0-9]{4}-[0-9]{2}-[0-9]{2}\\Z")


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


def _valid_date(value):
    if not isinstance(value, str) or DATE.fullmatch(value) is None:
        return False
    try:
        return date.fromisoformat(value).isoformat() == value
    except ValueError:
        return False


def inspect_manifest(manifest):
    """Report absent metadata only; never produce an operational readiness result."""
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
    pack = manifest["provider_pack"]
    if not isinstance(pack, dict):
        raise ValueError("INVALID_PROVIDER_PACK")
    state = pack.get("state")
    if state not in {"NOT_RECEIVED", "RECEIVED_UNREVIEWED"}:
        raise ValueError("UNSUPPORTED_EVIDENCE_STATE")
    allowed = BASE_FIELDS | (REQUIRED_FIELDS if state == "RECEIVED_UNREVIEWED" else set())
    if not BASE_FIELDS.issubset(pack) or not set(pack).issubset(allowed):
        raise ValueError("INVALID_PROVIDER_PACK_FIELDS")

    missing = []
    if state == "NOT_RECEIVED":
        missing = sorted(REQUIRED_FIELDS)
    else:
        for field in sorted(REQUIRED_FIELDS):
            if field not in pack:
                missing.append(field)
                continue
            value = pack[field]
            if field.endswith("_ref"):
                valid = _valid_ref(value)
            elif field == "document_version":
                valid = isinstance(value, str) and VERSION.fullmatch(value) is not None
            elif field == "appeal_timeline_ref":
                valid = _valid_ref(value)
            else:
                valid = isinstance(value, str) and TOKEN.fullmatch(value) is not None
            if not valid:
                missing.append(field)

    complete = not missing
    return {
        "contract": CONTRACT,
        "package_ref": package_ref,
        "status": "COMPLETE_FOR_OWNER_REVIEW" if complete else "INSURANCE_EVIDENCE_INCOMPLETE",
        "provider_state": state,
        "missing_fields": missing,
        "missing_field_count": len(missing),
        "provider_licence_verified": False,
        "member_consent_verified": False,
        "live_insurer_connection_allowed": False,
        "insurance_decision_allowed": False,
        "wallet_adjustment_allowed": False,
        "payment_allowed": False,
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
        sys.stderr.write("INS-01 intake could not be validated; private evidence content was not read.\\n")
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
