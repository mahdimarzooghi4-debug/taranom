"""TRN-TECH-309: immutable synthetic candidate evidence for human review.

The packet binds verified offline lineage to a list of missing human evidence.
It cannot record a reviewer decision, approve a candidate, or grant operations.
"""
import json
from .registry import (_open, _mapping, _ref, _hash, _canonical,
                       RegistryRejected, read_frozen_manifest)
from .cycle import read_cycle

DDL = """
CREATE TABLE IF NOT EXISTS synthetic_candidate_review_packets(
 tenant TEXT NOT NULL, packet_ref TEXT NOT NULL, cycle_ref TEXT NOT NULL,
 request_ref TEXT NOT NULL, packet_json TEXT NOT NULL, packet_sha TEXT NOT NULL,
 status TEXT NOT NULL CHECK(status='SYNTHETIC_REVIEW_PACKET_ONLY'),
 PRIMARY KEY(tenant,packet_ref), UNIQUE(tenant,request_ref));
CREATE TRIGGER IF NOT EXISTS candidate_review_packets_no_update
 BEFORE UPDATE ON synthetic_candidate_review_packets BEGIN SELECT RAISE(ABORT,'IMMUTABLE'); END;
CREATE TRIGGER IF NOT EXISTS candidate_review_packets_no_delete
 BEFORE DELETE ON synthetic_candidate_review_packets BEGIN SELECT RAISE(ABORT,'IMMUTABLE'); END;
"""

REQUIRED_EVIDENCE = (
    ("DATA_RIGHTS_AND_CONSENT", "NOT_VERIFIED"),
    ("CLINICAL_INTENDED_USE_AND_PROTOCOL", "NOT_RECORDED"),
    ("INDEPENDENT_CLINICAL_VALIDATION", "NOT_PERFORMED"),
    ("SECURITY_AND_RUNTIME_REVIEW", "NOT_RECORDED"),
    ("AUTHORIZED_REVIEWER_IDENTITY_AND_DECISION", "NOT_RECORDED"),
)

def bootstrap(registry):
    con = _open(registry.database)
    try:
        con.executescript(DDL)
    finally:
        con.close()

def _packet(con, tenant, packet_ref, request_ref, cycle_ref):
    cycle = read_cycle(con, tenant, cycle_ref)
    manifest_sha, manifest = read_frozen_manifest(con, tenant, cycle["dataset_ref"])
    if manifest_sha != cycle["manifest_sha256"]:
        raise RegistryRejected("CANDIDATE_DATASET_LINEAGE_CHANGED")
    partitions = [source["partition"] for source in manifest["sources"]]
    return {
        "contract": "TRN-TECH-309",
        "tenant": tenant,
        "packet_ref": packet_ref,
        "request_ref": request_ref,
        "state": "SYNTHETIC_EVIDENCE_PREPARED",
        "candidate": {
            "kind": "SYNTHETIC_SHADOW_ONLY",
            "model_ref": cycle["model_ref"],
            "model_version_ref": cycle["model_version_ref"],
            "artifact_sha256": cycle["artifact_sha256"],
            "candidate_approved": False,
            "production_allowed": False,
        },
        "lineage": {
            "cycle_ref": cycle["cycle_ref"],
            "cycle_receipt_sha256": _hash(cycle),
            "dataset_ref": cycle["dataset_ref"],
            "manifest_sha256": manifest_sha,
            "training_ref": cycle["training_ref"],
            "benchmark_ref": cycle["benchmark_ref"],
            "benchmark_evidence_sha256": cycle["benchmark_evidence_sha256"],
            "baseline_mse": cycle["baseline_mse"],
            "shadow_mse": cycle["shadow_mse"],
            "baseline_mae": cycle["baseline_mae"],
            "shadow_mae": cycle["shadow_mae"],
        },
        "source_summary": {
            "source_count": len(partitions),
            "training_source_count": partitions.count("TRAINING"),
            "independent_evaluation_source_count": partitions.count("INDEPENDENT_EVALUATION"),
            "claims_status": "UNVERIFIED_SYNTHETIC_CLAIMS_ONLY",
            "rights_verified": False,
        },
        "required_human_evidence": [
            {"requirement": name, "status": status}
            for name, status in REQUIRED_EVIDENCE
        ],
        "human_review_state": "NOT_RECORDED",
        "clinical_evaluation": False,
        "candidate_approved": False,
        "production_allowed": False,
    }

def prepare(registry, raw):
    request = _mapping(raw, ("tenant", "packet_ref", "request_ref", "cycle_ref"))
    tenant = _ref(request["tenant"])
    packet_ref = _ref(request["packet_ref"])
    request_ref = _ref(request["request_ref"])
    cycle_ref = _ref(request["cycle_ref"])
    with registry.transaction() as con:
        packet = _packet(con, tenant, packet_ref, request_ref, cycle_ref)
        encoded = _canonical(packet)
        digest = _hash(packet)
        old = con.execute(
            """SELECT packet_ref, cycle_ref, packet_sha
               FROM synthetic_candidate_review_packets
               WHERE tenant=? AND request_ref=?""",
            (tenant, request_ref),
        ).fetchone()
        if old:
            if old != (packet_ref, cycle_ref, digest):
                raise RegistryRejected("CONFLICTING_CANDIDATE_PACKET_REPLAY")
            return {**packet, "packet_sha256": digest,
                    "status": "REPLAY_SYNTHETIC_REVIEW_PACKET"}
        if con.execute(
            """SELECT 1 FROM synthetic_candidate_review_packets
               WHERE tenant=? AND packet_ref=?""",
            (tenant, packet_ref),
        ).fetchone():
            raise RegistryRejected("CANDIDATE_PACKET_REF_ALREADY_USED")
        con.execute(
            """INSERT INTO synthetic_candidate_review_packets
               VALUES(?,?,?,?,?,?,?)""",
            (tenant, packet_ref, cycle_ref, request_ref, encoded, digest,
             "SYNTHETIC_REVIEW_PACKET_ONLY"),
        )
        return {**packet, "packet_sha256": digest,
                "status": "SYNTHETIC_REVIEW_PACKET_PREPARED"}

def read_packet(con, tenant, packet_ref):
    row = con.execute(
        """SELECT request_ref, cycle_ref, packet_json, packet_sha, status
           FROM synthetic_candidate_review_packets
           WHERE tenant=? AND packet_ref=?""",
        (tenant, packet_ref),
    ).fetchone()
    if not row:
        raise RegistryRejected("CANDIDATE_REVIEW_PACKET_NOT_FOUND")
    request_ref, cycle_ref, raw, digest, status = row
    try:
        packet = json.loads(raw)
        expected = _packet(con, tenant, packet_ref, request_ref, cycle_ref)
        if (raw != _canonical(packet) or packet != expected
                or digest != _hash(packet)
                or status != "SYNTHETIC_REVIEW_PACKET_ONLY"):
            raise RegistryRejected("CANDIDATE_REVIEW_PACKET_INTEGRITY_CHANGED")
    except RegistryRejected:
        raise
    except (ValueError, TypeError, RecursionError, KeyError) as exc:
        raise RegistryRejected("CANDIDATE_REVIEW_PACKET_INTEGRITY_CHANGED") from exc
    return {**packet, "packet_sha256": digest,
            "status": "SYNTHETIC_REVIEW_PACKET_ONLY"}

def inventory_in_transaction(con, tenant):
    tenant = _ref(tenant)
    return [
        read_packet(con, tenant, packet_ref)
        for (packet_ref,) in con.execute(
            """SELECT packet_ref FROM synthetic_candidate_review_packets
               WHERE tenant=? ORDER BY packet_ref""",
            (tenant,),
        )
    ]

def _prepare_request(raw):
    _mapping(raw, ("tenant", "packet_ref", "request_ref", "cycle_ref"))
