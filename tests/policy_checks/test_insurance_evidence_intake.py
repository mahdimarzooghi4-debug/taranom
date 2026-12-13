"""TRN-TECH-318: INS-01 metadata intake is review preparation only."""
import json
from pathlib import Path
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools" / "policy_checks"))
import check_insurance_evidence_intake as intake


def received_pack():
    fields = {
        "provider_ref": "provider:insurer-demo",
        "legal_entity_ref": "entity:insurer-legal",
        "licence_evidence_ref": "licence:current-document",
        "responsibility_matrix_ref": "evidence:responsibility-matrix-v1",
        "api_spec_ref": "api:provider-spec-v1",
        "sandbox_ref": "sandbox:provider-sandbox",
        "authentication_profile_ref": "auth:provider-auth-v1",
        "signing_profile_ref": "signing:provider-signing-v1",
        "request_schema_ref": "schema:provider-request-v1",
        "response_schema_ref": "schema:provider-response-v1",
        "correlation_rule_ref": "rule:correlation-v1",
        "idempotency_rule_ref": "rule:idempotency-v1",
        "error_catalog_ref": "rule:error-catalog-v1",
        "revocation_rule_ref": "rule:revocation-v1",
        "rate_limit_rule_ref": "rule:rate-limit-v1",
        "field_purpose_matrix_ref": "consent:field-purpose-v1",
        "consent_version": "v1",
        "retention_rule_ref": "rule:retention-v1",
        "withdrawal_rule_ref": "rule:withdrawal-v1",
        "audit_rule_ref": "rule:audit-v1",
        "breach_rule_ref": "rule:breach-v1",
        "decision_semantics_ref": "decision:provider-semantics-v1",
        "appeal_owner_ref": "owner:human-appeal-team",
        "appeal_timeline_ref": "rule:provider-appeal-window-v1",
        "reconciliation_rule_ref": "rule:financial-reconciliation-v1",
        "correction_authority_ref": "owner:accounting-correction-authority",
        "document_version": "v1",
    }
    return {"state": "RECEIVED_UNREVIEWED", **fields}


def manifest(pack):
    return {
        "schema_version": 1,
        "contract": intake.CONTRACT,
        "package_ref": "intake:insurance-ins01-2026-12",
        "provider_pack": pack,
    }


class InsuranceEvidenceIntakeTests(unittest.TestCase):
    def test_not_received_pack_reports_all_required_fields_and_denies_operations(self):
        report = intake.inspect_manifest(manifest({"state": "NOT_RECEIVED"}))
        self.assertEqual(report["status"], "INSURANCE_EVIDENCE_INCOMPLETE")
        self.assertEqual(report["missing_field_count"], len(intake.REQUIRED_FIELDS))
        self.assertFalse(any(report[key] for key in (
            "provider_licence_verified", "member_consent_verified",
            "live_insurer_connection_allowed", "insurance_decision_allowed",
            "wallet_adjustment_allowed", "payment_allowed", "national_release_allowed",
        )))

    def test_complete_metadata_is_only_ready_for_owner_review(self):
        report = intake.inspect_manifest(manifest(received_pack()))
        self.assertEqual(report["status"], "COMPLETE_FOR_OWNER_REVIEW")
        self.assertEqual(report["missing_fields"], [])
        self.assertFalse(report["provider_licence_verified"])
        self.assertFalse(report["member_consent_verified"])
        self.assertFalse(report["live_insurer_connection_allowed"])
        self.assertFalse(report["insurance_decision_allowed"])

    def test_incomplete_or_malformed_reference_does_not_echo_input(self):
        pack = received_pack()
        pack.pop("decision_semantics_ref")
        pack["api_spec_ref"] = "https://example.invalid/private-spec"
        report = intake.inspect_manifest(manifest(pack))
        self.assertEqual(report["missing_fields"], ["api_spec_ref", "decision_semantics_ref"])
        self.assertNotIn("https://example.invalid/private-spec", json.dumps(report))

    def test_secret_and_authority_fields_are_rejected(self):
        pack = received_pack()
        pack["api_key"] = "never-accept"
        with self.assertRaisesRegex(ValueError, "INVALID_PROVIDER_PACK_FIELDS"):
            intake.inspect_manifest(manifest(pack))
        pack = received_pack()
        pack["state"] = "APPROVED"
        with self.assertRaisesRegex(ValueError, "UNSUPPORTED_EVIDENCE_STATE"):
            intake.inspect_manifest(manifest(pack))

    def test_invalid_root_and_duplicate_json_keys_are_rejected(self):
        data = manifest({"state": "NOT_RECEIVED"})
        data["insurance_decision"] = "approved"
        with self.assertRaisesRegex(ValueError, "INVALID_MANIFEST_SCHEMA"):
            intake.inspect_manifest(data)
        with tempfile.TemporaryDirectory() as temporary:
            path = Path(temporary) / "manifest.json"
            path.write_text('{"schema_version":1,"schema_version":1}', encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "DUPLICATE_JSON_KEY"):
                intake.read_manifest(path)


if __name__ == "__main__":
    unittest.main()
