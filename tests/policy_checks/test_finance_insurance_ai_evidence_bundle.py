"""TRN-TECH-320: aggregate intake is metadata review only."""
import unittest
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools" / "policy_checks"))

from check_finance_insurance_ai_evidence_bundle import (
    OPERATIONAL_GATES, inspect_bundle,
)


def empty_bundle():
    return (
        {"schema_version": 1, "contract": "TRN-TECH-317",
         "package_ref": "intake:finance-ci", "sources": []},
        {"schema_version": 1, "contract": "TRN-TECH-318",
         "package_ref": "intake:insurance-ci",
         "provider_pack": {"state": "NOT_RECEIVED"}},
        {"schema_version": 1, "contract": "TRN-TECH-319",
         "package_ref": "intake:ai-ci", "packs": []},
    )


class FinanceInsuranceAiEvidenceBundleTests(unittest.TestCase):
    def test_empty_bundle_reports_lane_gaps_and_keeps_all_gates_closed(self):
        report = inspect_bundle(*empty_bundle())
        self.assertEqual(report["status"], "EVIDENCE_METADATA_INCOMPLETE")
        self.assertEqual(report["lanes"]["finance"]["missing_field_count"], 72)
        self.assertEqual(report["lanes"]["insurance"]["missing_field_count"], 27)
        self.assertEqual(report["lanes"]["ai_governance"]["missing_field_count"], 38)
        self.assertEqual(set(report["operational_gates"]), set(OPERATIONAL_GATES))
        self.assertTrue(all(not allowed for allowed in report["operational_gates"].values()))
        self.assertFalse(report["evidence_truth_verified"])
        self.assertFalse(report["human_owner_review_recorded"])

    def test_unknown_finance_contract_rejects_the_whole_bundle(self):
        finance, insurance, ai = empty_bundle()
        finance["contract"] = "TRN-TECH-000"
        with self.assertRaisesRegex(ValueError, "UNSUPPORTED_INTAKE_CONTRACT"):
            inspect_bundle(finance, insurance, ai)

    def test_aggregate_never_returns_evidence_references(self):
        finance, insurance, ai = empty_bundle()
        report = inspect_bundle(finance, insurance, ai)
        rendered = str(report)
        self.assertNotIn("intake:finance-ci", rendered)
        self.assertNotIn("intake:insurance-ci", rendered)
        self.assertNotIn("intake:ai-ci", rendered)


if __name__ == "__main__":
    unittest.main()
