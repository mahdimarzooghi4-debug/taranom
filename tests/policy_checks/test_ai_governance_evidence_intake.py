"""TRN-TECH-319: AI governance evidence metadata is preparation only."""
import json
from pathlib import Path
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools" / "policy_checks"))
import check_ai_governance_evidence_intake as intake


def manifest(packs):
    return {
        "schema_version": 1,
        "contract": intake.CONTRACT,
        "package_ref": "intake:ai-governance-2026-12",
        "packs": packs,
    }


def complete_rows():
    rows = []
    for code, fields in intake.PACK_FIELDS.items():
        row = {"code": code, "state": "RECEIVED_UNREVIEWED"}
        for field in fields:
            if field == "consent_form_version":
                row[field] = "v1"
            else:
                prefix = "owner" if field.endswith("_owner_ref") else "evidence"
                row[field] = f"{prefix}:{code.lower()}-{field.removesuffix('_ref')}-v1"
        rows.append(row)
    return rows


class AiGovernanceEvidenceIntakeTests(unittest.TestCase):
    def test_empty_manifest_lists_all_packs_and_denies_training_and_release(self):
        report = intake.inspect_manifest(manifest([]))
        self.assertEqual(report["status"], "AI_GOVERNANCE_EVIDENCE_INCOMPLETE")
        self.assertEqual(report["pack_count"], 5)
        self.assertEqual(report["missing_field_count"], 38)
        self.assertEqual(report["packs_complete_for_review"], 0)
        self.assertFalse(any(report[key] for key in (
            "real_data_training_allowed", "candidate_review_ready",
            "joint_medical_technical_approval_recorded", "human_activation_authorized",
            "production_inference_allowed", "national_release_allowed",
        )))

    def test_complete_metadata_is_not_approval_or_activation(self):
        report = intake.inspect_manifest(manifest(complete_rows()))
        self.assertEqual(report["status"], "COMPLETE_FOR_OWNER_REVIEW")
        self.assertEqual(report["missing_field_count"], 0)
        self.assertEqual(report["packs_complete_for_review"], 5)
        self.assertFalse(report["candidate_review_ready"])
        self.assertFalse(report["joint_medical_technical_approval_recorded"])
        self.assertFalse(report["human_activation_authorized"])
        self.assertFalse(report["production_inference_allowed"])

    def test_missing_and_malformed_references_are_reported_without_echo(self):
        rows = complete_rows()
        rows[0].pop("source_provenance_ref")
        rows[0]["legal_basis_ref"] = "https://example.invalid/secret-health-source"
        report = intake.inspect_manifest(manifest(rows))
        self.assertEqual(report["packs"][0]["missing_fields"],
                         ["legal_basis_ref", "source_provenance_ref"])
        self.assertNotIn("secret-health-source", json.dumps(report))

    def test_unknown_fields_and_decision_states_fail_closed(self):
        rows = complete_rows()
        rows[0]["patient_record"] = "sensitive"
        with self.assertRaisesRegex(ValueError, "INVALID_AI_PACK_FIELDS"):
            intake.inspect_manifest(manifest(rows))
        rows = complete_rows()
        rows[0]["state"] = "APPROVED"
        with self.assertRaisesRegex(ValueError, "UNSUPPORTED_EVIDENCE_STATE"):
            intake.inspect_manifest(manifest(rows))

    def test_unhashable_pack_and_state_values_fail_closed(self):
        with self.assertRaisesRegex(ValueError, "UNKNOWN_AI_EVIDENCE_PACK"):
            intake.inspect_manifest(manifest([{"code": [], "state": "NOT_RECEIVED"}]))
        with self.assertRaisesRegex(ValueError, "UNSUPPORTED_EVIDENCE_STATE"):
            intake.inspect_manifest(manifest([{"code": "DATA", "state": []}]))

    def test_duplicate_keys_oversized_manifest_and_extra_root_field_fail_closed(self):
        data = manifest([])
        data["model_approved"] = True
        with self.assertRaisesRegex(ValueError, "INVALID_MANIFEST_SCHEMA"):
            intake.inspect_manifest(data)
        with tempfile.TemporaryDirectory() as temporary:
            path = Path(temporary) / "manifest.json"
            path.write_text('{"schema_version":1,"schema_version":1}', encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "DUPLICATE_JSON_KEY"):
                intake.read_manifest(path)
            path.write_bytes(b" " * (intake.MAX_BYTES + 1))
            with self.assertRaisesRegex(ValueError, "MANIFEST_TOO_LARGE"):
                intake.read_manifest(path)


if __name__ == "__main__":
    unittest.main()
