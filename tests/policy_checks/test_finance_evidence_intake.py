"""TRN-TECH-317: FIN-01 metadata intake is review preparation only."""
import json
from pathlib import Path
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools" / "policy_checks"))
import check_finance_evidence_intake as intake


def received_source(code):
    n = code[-2:]
    return {
        "code": code,
        "state": "RECEIVED_UNREVIEWED",
        "owner_ref": "owner:accounting-team-" + n,
        "evidence_ref": "evidence:rev-" + n + "-contract",
        "realization_event_ref": "event:rev-" + n + "-realization",
        "realization_date": "2026-12-01",
        "currency": "IRR",
        "unit": "rial",
        "share_rule_ref": "rule:share-rev-" + n + "-v1",
        "recognition_period_ref": "rule:period-rev-" + n + "-v1",
        "unique_event_rule_ref": "rule:unique-rev-" + n + "-v1",
        "duplicate_rule_ref": "rule:duplicate-rev-" + n + "-v1",
        "correction_rule_ref": "rule:correction-rev-" + n + "-v1",
        "document_version": "v1",
    }


def manifest(sources):
    return {
        "schema_version": 1,
        "contract": intake.CONTRACT,
        "package_ref": "intake:finance-fin01-2026-12",
        "sources": sources,
    }


class FinanceEvidenceIntakeTests(unittest.TestCase):
    def test_empty_intake_lists_all_six_sources_and_never_approves(self):
        report = intake.inspect_manifest(manifest([]))
        self.assertEqual(report["status"], "FINANCE_EVIDENCE_INCOMPLETE")
        self.assertEqual(report["source_count"], 6)
        self.assertEqual(report["sources_complete_for_review"], 0)
        self.assertEqual(report["missing_field_count"], 72)
        self.assertEqual([row["code"] for row in report["sources"]],
                         [f"REV-{i:02d}" for i in range(1, 7)])
        self.assertTrue(all(not report[key] for key in (
            "accounting_schedule_approved", "wallet_balance_available",
            "financial_execution_allowed", "insurance_decision_allowed",
            "national_release_allowed",
        )))

    def test_complete_metadata_is_only_ready_for_owner_review(self):
        rows = [received_source(f"REV-{i:02d}") for i in range(1, 7)]
        report = intake.inspect_manifest(manifest(rows))
        self.assertEqual(report["status"], "COMPLETE_FOR_OWNER_REVIEW")
        self.assertEqual(report["sources_complete_for_review"], 6)
        self.assertEqual(report["missing_field_count"], 0)
        self.assertTrue(all(row["state"] == "RECEIVED_UNREVIEWED"
                            for row in report["sources"]))
        self.assertFalse(report["accounting_schedule_approved"])
        self.assertFalse(report["financial_execution_allowed"])
        self.assertFalse(report["wallet_balance_available"])

    def test_incomplete_received_row_reports_only_missing_field_names(self):
        row = received_source("REV-01")
        row.pop("correction_rule_ref")
        report = intake.inspect_manifest(manifest([row]))
        first = report["sources"][0]
        self.assertEqual(first["state"], "RECEIVED_UNREVIEWED")
        self.assertEqual(first["missing_fields"], ["correction_rule_ref"])
        self.assertEqual(report["status"], "FINANCE_EVIDENCE_INCOMPLETE")
        self.assertNotIn("owner:accounting-team-01", json.dumps(report))

    def test_bad_reference_date_currency_or_version_stays_incomplete(self):
        row = received_source("REV-01")
        row.update({
            "evidence_ref": "https://example.invalid/signed-contract",
            "realization_date": "2026-02-30",
            "currency": "Rial",
            "document_version": "../v1",
        })
        report = intake.inspect_manifest(manifest([row]))
        self.assertEqual(report["sources"][0]["missing_fields"],
                         ["currency", "document_version", "evidence_ref", "realization_date"])

    def test_unknown_approval_or_secret_fields_are_rejected(self):
        row = received_source("REV-01")
        row["state"] = "APPROVED"
        with self.assertRaisesRegex(ValueError, "UNSUPPORTED_EVIDENCE_STATE"):
            intake.inspect_manifest(manifest([row]))
        row = received_source("REV-01")
        row["api_key"] = "secret"
        with self.assertRaisesRegex(ValueError, "INVALID_SOURCE_ROW_FIELDS"):
            intake.inspect_manifest(manifest([row]))

    def test_duplicate_sources_and_unknown_source_are_rejected(self):
        row = received_source("REV-01")
        with self.assertRaisesRegex(ValueError, "DUPLICATE_REVENUE_SOURCE"):
            intake.inspect_manifest(manifest([row, row]))
        bad = received_source("REV-99")
        with self.assertRaisesRegex(ValueError, "UNKNOWN_REVENUE_SOURCE"):
            intake.inspect_manifest(manifest([bad]))

    def test_non_object_and_non_string_states_are_rejected_without_traceback(self):
        with self.assertRaisesRegex(ValueError, "INVALID_SOURCE_ROW"):
            intake.inspect_manifest(manifest([None]))
        row = {"code": "REV-01", "state": []}
        with self.assertRaisesRegex(ValueError, "UNSUPPORTED_EVIDENCE_STATE"):
            intake.inspect_manifest(manifest([row]))

    def test_json_duplicate_keys_and_oversized_manifest_are_rejected(self):
        with tempfile.TemporaryDirectory() as temporary:
            path = Path(temporary) / "manifest.json"
            path.write_text('{"schema_version":1,"schema_version":1}', encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "DUPLICATE_JSON_KEY"):
                intake.read_manifest(path)
            path.write_bytes(b" " * (intake.MAX_BYTES + 1))
            with self.assertRaisesRegex(ValueError, "MANIFEST_TOO_LARGE"):
                intake.read_manifest(path)

    def test_unknown_root_fields_fail_closed(self):
        data = manifest([])
        data["wallet_balance"] = 100
        with self.assertRaisesRegex(ValueError, "INVALID_MANIFEST_SCHEMA"):
            intake.inspect_manifest(data)


if __name__ == "__main__":
    unittest.main()
