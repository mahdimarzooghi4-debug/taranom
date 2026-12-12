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
CREATE TABLE IF NOT EXISTS synthetic_candidate_review_events(
 tenant TEXT NOT NULL, packet_ref TEXT NOT NULL, seq INTEGER NOT NULL CHECK(seq>=1),
 request_ref TEXT NOT NULL, stage TEXT NOT NULL CHECK(stage IN ('JOINT_COMMITTEE','FINAL_HUMAN')),
 payload_json TEXT NOT NULL, previous_sha TEXT NOT NULL, event_sha TEXT NOT NULL,
 PRIMARY KEY(tenant,packet_ref,seq), UNIQUE(tenant,request_ref));
CREATE TRIGGER IF NOT EXISTS candidate_review_events_no_update
 BEFORE UPDATE ON synthetic_candidate_review_events BEGIN SELECT RAISE(ABORT,'IMMUTABLE'); END;
CREATE TRIGGER IF NOT EXISTS candidate_review_events_no_delete
 BEFORE DELETE ON synthetic_candidate_review_events BEGIN SELECT RAISE(ABORT,'IMMUTABLE'); END;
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
            return {**read_packet(con, tenant, packet_ref),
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
        return {**read_packet(con, tenant, packet_ref),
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
            "status": "SYNTHETIC_REVIEW_PACKET_ONLY",
            "review_evidence": review_evidence_in_transaction(con, tenant, packet_ref)}

NO_PREVIOUS_REVIEW_EVENT = "0" * 64

def _review_event(tenant, packet_ref, seq, request_ref, stage, payload, previous_sha):
    return {"contract": "TRN-TECH-310", "tenant": tenant,
            "packet_ref": packet_ref, "seq": seq, "request_ref": request_ref,
            "stage": stage, "payload": payload, "previous_sha256": previous_sha}

def _validate_review_payload(stage, raw, prior):
    if stage == "JOINT_COMMITTEE":
        payload = _mapping(raw, ("medical_actor_ref", "technical_actor_ref",
                                 "evidence_packet_ref"))
        medical = _ref(payload["medical_actor_ref"])
        technical = _ref(payload["technical_actor_ref"])
        evidence = _ref(payload["evidence_packet_ref"])
        if medical == technical:
            raise RegistryRejected("CLAIMED_REVIEW_ACTOR_CONFLICT")
        if prior:
            raise RegistryRejected("DUPLICATE_REVIEW_STAGE")
        return {"medical_actor_ref": medical, "technical_actor_ref": technical,
                "evidence_packet_ref": evidence}
    if stage == "FINAL_HUMAN":
        payload = _mapping(raw, ("final_authority_actor_ref", "evidence_packet_ref"))
        actor = _ref(payload["final_authority_actor_ref"])
        evidence = _ref(payload["evidence_packet_ref"])
        if not prior:
            raise RegistryRejected("JOINT_COMMITTEE_PACKET_REQUIRED")
        if len(prior) != 1 or prior[0]["stage"] != "JOINT_COMMITTEE":
            raise RegistryRejected("DUPLICATE_REVIEW_STAGE")
        committee = prior[0]["payload"]
        if actor in (committee["medical_actor_ref"], committee["technical_actor_ref"]):
            raise RegistryRejected("CLAIMED_REVIEW_ACTOR_CONFLICT")
        return {"final_authority_actor_ref": actor, "evidence_packet_ref": evidence}
    raise RegistryRejected("UNKNOWN_REVIEW_STAGE")

def _review_history(con, tenant, packet_ref):
    rows = con.execute(
        """SELECT seq, request_ref, stage, payload_json, previous_sha, event_sha
           FROM synthetic_candidate_review_events
           WHERE tenant=? AND packet_ref=? ORDER BY seq""",
        (tenant, packet_ref),
    ).fetchall()
    history = []
    previous = NO_PREVIOUS_REVIEW_EVENT
    for expected_seq, row in enumerate(rows, 1):
        seq, request_ref, stage, raw, previous_sha, event_sha = row
        try:
            _ref(request_ref)
            payload = json.loads(raw)
            normalized = _validate_review_payload(stage, payload, history)
            event = _review_event(tenant, packet_ref, seq, request_ref, stage,
                                  normalized, previous_sha)
            if (seq != expected_seq or previous_sha != previous
                    or raw != _canonical(normalized)
                    or event_sha != _hash(event)):
                raise RegistryRejected("CANDIDATE_REVIEW_HISTORY_CHANGED")
        except RegistryRejected:
            raise
        except (ValueError, TypeError, RecursionError, KeyError) as exc:
            raise RegistryRejected("CANDIDATE_REVIEW_HISTORY_CHANGED") from exc
        history.append({"seq": seq, "request_ref": request_ref,
                        "stage": stage, "payload": normalized,
                        "event_sha256": event_sha})
        previous = event_sha
    return history

def review_evidence_in_transaction(con, tenant, packet_ref):
    tenant = _ref(tenant)
    packet_ref = _ref(packet_ref)
    history = _review_history(con, tenant, packet_ref)
    state = ("NO_UNVERIFIED_REVIEW_EVIDENCE" if not history else
             "UNVERIFIED_JOINT_PACKET_RECORDED" if len(history) == 1 else
             "UNVERIFIED_FINAL_HUMAN_PACKET_RECORDED")
    return {"tenant": tenant, "packet_ref": packet_ref,
            "stage_count": len(history), "state": state, "events": history,
            "joint_committee_verified": False, "final_human_approval": False,
            "candidate_approved": False, "production_allowed": False}

def record_review_evidence(registry, raw):
    request = _mapping(raw, ("tenant", "packet_ref", "request_ref",
                             "expected_revision", "stage", "payload"))
    tenant = _ref(request["tenant"])
    packet_ref = _ref(request["packet_ref"])
    request_ref = _ref(request["request_ref"])
    revision = request["expected_revision"]
    if type(revision) is not int or not 0 <= revision < 2**63 - 1:
        raise RegistryRejected("CANDIDATE_REVIEW_REVISION_REQUIRED")
    stage = request["stage"]
    if type(stage) is not str or stage not in ("JOINT_COMMITTEE", "FINAL_HUMAN"):
        raise RegistryRejected("UNKNOWN_REVIEW_STAGE")
    with registry.transaction() as con:
        packet = read_packet(con, tenant, packet_ref)
        history = _review_history(con, tenant, packet_ref)
        prior = con.execute(
            """SELECT packet_ref, stage, payload_json, seq
               FROM synthetic_candidate_review_events
               WHERE tenant=? AND request_ref=?""",
            (tenant, request_ref),
        ).fetchone()
        payload_json = _canonical(request["payload"])
        if prior:
            if prior != (packet_ref, stage, payload_json,
                         next((e["seq"] for e in history if e["request_ref"] == request_ref), -1)):
                raise RegistryRejected("CONFLICTING_REVIEW_EVIDENCE_REPLAY")
            return {"status": "REPLAY_UNVERIFIED_REVIEW_CLAIM",
                    "packet_sha256": packet["packet_sha256"],
                    "review_evidence": review_evidence_in_transaction(con, tenant, packet_ref)}
        if revision != len(history):
            raise RegistryRejected("CANDIDATE_REVIEW_REVISION_CHANGED")
        normalized = _validate_review_payload(stage, request["payload"], history)
        seq = len(history) + 1
        previous = history[-1]["event_sha256"] if history else NO_PREVIOUS_REVIEW_EVENT
        event_sha = _hash(_review_event(tenant, packet_ref, seq, request_ref,
                                        stage, normalized, previous))
        con.execute(
            """INSERT INTO synthetic_candidate_review_events
               VALUES(?,?,?,?,?,?,?,?)""",
            (tenant, packet_ref, seq, request_ref, stage, _canonical(normalized),
             previous, event_sha),
        )
        return {"status": "UNVERIFIED_CLAIM_RECORDED",
                "packet_sha256": packet["packet_sha256"],
                "review_evidence": review_evidence_in_transaction(con, tenant, packet_ref)}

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
