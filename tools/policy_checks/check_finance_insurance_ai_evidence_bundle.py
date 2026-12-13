#!/usr/bin/env python3
"""TRN-TECH-320: summarize FIN/INS/AI evidence metadata for owner review only.

Reads three bounded metadata manifests through their existing validators. Does
not echo evidence references, authenticate documents, or authorize operations.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path
import sys

from check_finance_evidence_intake import inspect_manifest as inspect_finance, read_manifest as read_finance
from check_insurance_evidence_intake import inspect_manifest as inspect_insurance, read_manifest as read_insurance
from check_ai_governance_evidence_intake import inspect_manifest as inspect_ai, read_manifest as read_ai

CONTRACT = "TRN-TECH-320"
OPERATIONAL_GATES = (
    "accounting_schedule_approved",
    "wallet_balance_available",
    "financial_execution_allowed",
    "provider_licence_verified",
    "member_consent_verified",
    "live_insurer_connection_allowed",
    "insurance_decision_allowed",
    "wallet_adjustment_allowed",
    "payment_allowed",
    "real_data_training_allowed",
    "candidate_review_ready",
    "joint_medical_technical_approval_recorded",
    "human_activation_authorized",
    "production_inference_allowed",
    "national_release_allowed",
)


def inspect_bundle(finance_manifest, insurance_manifest, ai_manifest):
    finance = inspect_finance(finance_manifest)
    insurance = inspect_insurance(insurance_manifest)
    ai = inspect_ai(ai_manifest)
    lanes = {
        "finance": {
            "status": finance["status"],
            "missing_field_count": finance["missing_field_count"],
            "sources_complete_for_review": finance["sources_complete_for_review"],
            "source_count": finance["source_count"],
        },
        "insurance": {
            "status": insurance["status"],
            "missing_field_count": insurance["missing_field_count"],
            "provider_state": insurance["provider_state"],
        },
        "ai_governance": {
            "status": ai["status"],
            "missing_field_count": ai["missing_field_count"],
            "packs_complete_for_review": ai["packs_complete_for_review"],
            "pack_count": ai["pack_count"],
        },
    }
    complete = all(value["missing_field_count"] == 0 for value in lanes.values())
    return {
        "contract": CONTRACT,
        "status": "COMPLETE_FOR_OWNER_REVIEW_ONLY" if complete else "EVIDENCE_METADATA_INCOMPLETE",
        "lanes": lanes,
        "operational_gates": {key: False for key in OPERATIONAL_GATES},
        "evidence_truth_verified": False,
        "human_owner_review_recorded": False,
    }


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--finance", required=True, type=Path)
    parser.add_argument("--insurance", required=True, type=Path)
    parser.add_argument("--ai-governance", required=True, type=Path)
    parser.add_argument("--report-json", type=Path)
    args = parser.parse_args(argv)
    try:
        report = inspect_bundle(
            read_finance(args.finance),
            read_insurance(args.insurance),
            read_ai(args.ai_governance),
        )
        rendered = json.dumps(report, ensure_ascii=False, indent=2) + "\\n"
        if args.report_json:
            args.report_json.write_text(rendered, encoding="utf-8")
        else:
            sys.stdout.write(rendered)
        return 0
    except (OSError, ValueError):
        sys.stderr.write("Evidence bundle could not be validated; private evidence content was not read.\\n")
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
