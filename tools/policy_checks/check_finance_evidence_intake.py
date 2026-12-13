#!/usr/bin/env python3
"""TRN-TECH-317: validate FIN-01 source metadata for owner review only.

The validator reads a bounded metadata manifest. It never reads evidence files,
calculates money, verifies legal/accounting truth, or authorizes a wallet,
payment, insurance decision, or release.
"""
from __future__ import annotations

import argparse
from datetime import date
import json
from pathlib import Path
import re
import sys

MAX_BYTES = 128 * 1024
CONTRACT = "TRN-TECH-317"
SOURCE_CODES = tuple(f"REV-{i:02d}" for i in range(1, 7))
ROOT_FIELDS = {"schema_version", "contract", "package_ref", "sources"}
SOURCE_BASE_FIELDS = {"code", "state"}
SOURCE_REQUIRED_FIELDS = {
    "owner_ref",
    "evidence_ref",
    "realization_event_ref",
    "realization_date",
    "currency",
    "unit",
    "share_rule_ref",
    "recognition_period_ref",
    "unique_event_rule_ref",
    "duplicate_rule_ref",
    "correction_rule_ref",
    "document_version",
}
REF = re.compile(r"(?:intake|owner|evidence|event|rule|contract):[A-Za-z0-9][A-Za-z0-9._:/-]{1,119}\Z")
TOKEN = re.compile(r"[A-Za-z0-9][A-Za-z0-9._:/-]{0,119}\Z")
CURRENCY = re.compile(r"[A-Z]{3,8}\Z")
VERSION = re.compile(r"[A-Za-z0-9][A-Za-z0-9._-]{0,39}\Z")
DATE = re.compile(r"[0-9]{4}-[0-9]{2}-[0-9]{2}\Z")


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


def _valid_token(value):
    return isinstance(value, str) and TOKEN.fullmatch(value) is not None


def _valid_date(value):
    if not isinstance(value, str) or DATE.fullmatch(value) is None:
        return False
    try:
        return date.fromisoformat(value).isoformat() == value
    except ValueError:
        return False


def inspect_manifest(manifest):
    """Return missing FIN-01 metadata; never return an approval or money result."""
    if not isinstance(manifest, dict) or set(manifest) != ROOT_FIELDS:
        raise ValueError("INVALID_MANIFEST_SCHEMA")
    if (not isinstance(manifest["schema_version"], int) or isinstance(manifest["schema_version"], bool)
            or manifest["schema_version"] != 1 or manifest["contract"] != CONTRACT):
        raise ValueError("UNSUPPORTED_INTAKE_CONTRACT")
    package_ref = manifest["package_ref"]
    if not _valid_ref(package_ref) or not package_ref.startswith("intake:"):
        raise ValueError("INVALID_INTAKE_REFERENCE")
    rows = manifest["sources"]
    if not isinstance(rows, list) or len(rows) > len(SOURCE_CODES):
        raise ValueError("INVALID_SOURCE_LIST")

    by_code = {}
    for row in rows:
        if not isinstance(row, dict):
            raise ValueError("INVALID_SOURCE_ROW")
        code = row.get("code")
        if not isinstance(code, str) or code not in SOURCE_CODES:
            raise ValueError("UNKNOWN_REVENUE_SOURCE")
        if code in by_code:
            raise ValueError("DUPLICATE_REVENUE_SOURCE")
        state = row.get("state")
        if not isinstance(state, str) or state not in {"NOT_RECEIVED", "RECEIVED_UNREVIEWED"}:
            raise ValueError("UNSUPPORTED_EVIDENCE_STATE")
        keys = set(row)
        allowed = SOURCE_BASE_FIELDS | (SOURCE_REQUIRED_FIELDS if state == "RECEIVED_UNREVIEWED" else set())
        if not SOURCE_BASE_FIELDS.issubset(keys) or not keys.issubset(allowed):
            raise ValueError("INVALID_SOURCE_ROW_FIELDS")
        by_code[code] = row

    output = []
    missing_total = 0
    for code in SOURCE_CODES:
        row = by_code.get(code)
        if row is None:
            missing = sorted(SOURCE_REQUIRED_FIELDS)
            state = "NOT_RECEIVED"
        elif row["state"] == "NOT_RECEIVED":
            missing = sorted(SOURCE_REQUIRED_FIELDS)
            state = "NOT_RECEIVED"
        else:
            state = "RECEIVED_UNREVIEWED"
            missing = []
            for field in sorted(SOURCE_REQUIRED_FIELDS):
                if field not in row:
                    missing.append(field)
                    continue
                value = row[field]
                if field.endswith("_ref"):
                    valid = _valid_ref(value)
                elif field == "realization_date":
                    valid = _valid_date(value)
                elif field == "currency":
                    valid = isinstance(value, str) and CURRENCY.fullmatch(value) is not None
                elif field == "document_version":
                    valid = isinstance(value, str) and VERSION.fullmatch(value) is not None
                else:
                    valid = _valid_token(value)
                if not valid:
                    missing.append(field)
        missing_total += len(missing)
        output.append({"code": code, "state": state, "missing_fields": missing})

    complete = missing_total == 0
    return {
        "contract": CONTRACT,
        "package_ref": package_ref,
        "status": "COMPLETE_FOR_OWNER_REVIEW" if complete else "FINANCE_EVIDENCE_INCOMPLETE",
        "source_count": len(SOURCE_CODES),
        "sources_complete_for_review": sum(not row["missing_fields"] for row in output),
        "missing_field_count": missing_total,
        "sources": output,
        "accounting_schedule_approved": False,
        "wallet_balance_available": False,
        "financial_execution_allowed": False,
        "insurance_decision_allowed": False,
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
        rendered = json.dumps(report, ensure_ascii=False, indent=2) + "\n"
        if args.report_json:
            args.report_json.write_text(rendered, encoding="utf-8")
        else:
            sys.stdout.write(rendered)
        return 0
    except (OSError, ValueError):
        sys.stderr.write("FIN-01 intake could not be validated; private evidence content was not read.\n")
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
