"""Deterministic, strictly synthetic dataset construction from tracked claims.

No real eligibility determination, schedule, training trigger, or data ingestion.
The caller supplies an explicit test policy marker, selected source references
and current provenance head; there is no implicit all-source selection.
"""
import json
from .registry import (_ref,_digest,_mapping,_claims,_hash,_canonical,_open,
                       freeze_in_transaction,RegistryRejected,MAX_SOURCES)
from .provenance import states

DDL="""
CREATE TABLE IF NOT EXISTS synthetic_dataset_builds(
 tenant TEXT NOT NULL,version_ref TEXT NOT NULL,
 selection_sha TEXT NOT NULL,manifest_sha TEXT NOT NULL,
 provenance_seq INTEGER NOT NULL CHECK(provenance_seq>0),
 provenance_sha TEXT NOT NULL,receipt_json TEXT NOT NULL,receipt_sha TEXT NOT NULL,
 PRIMARY KEY(tenant,version_ref),UNIQUE(tenant,selection_sha),
 FOREIGN KEY(tenant,version_ref) REFERENCES datasets(tenant,version_ref));
CREATE TRIGGER IF NOT EXISTS synthetic_dataset_builds_no_update
 BEFORE UPDATE ON synthetic_dataset_builds BEGIN SELECT RAISE(ABORT,'IMMUTABLE'); END;
CREATE TRIGGER IF NOT EXISTS synthetic_dataset_builds_no_delete
 BEFORE DELETE ON synthetic_dataset_builds BEGIN SELECT RAISE(ABORT,'IMMUTABLE'); END;
"""

def bootstrap(registry):
    con=_open(registry.database)
    try:con.executescript(DDL)
    finally:con.close()

def verify_built_manifest(con,tenant,version,digest,manifest):
    """Check builder-issued versions on every persisted read, not only build replay."""
    row=con.execute("""SELECT selection_sha,manifest_sha,provenance_seq,
        provenance_sha,receipt_json,receipt_sha FROM synthetic_dataset_builds
        WHERE tenant=? AND version_ref=?""",(tenant,version)).fetchone()
    if not row:
        raise RegistryRejected("DATASET_BUILD_RECEIPT_MISSING")
    identity,manifest_sha,seq,head_sha,raw,receipt_sha=row
    try:
        receipt=json.loads(raw)
        _mapping(receipt,("selection","selection_sha256","version_ref",
            "manifest_sha256","provenance_seq","provenance_sha256"))
        selection=_mapping(receipt["selection"],("contract","tenant","purpose_ref",
            "category_ref","policy_ref","policy_revision","sources"))
        _ref(selection["policy_ref"])
        if type(selection["policy_revision"]) is not int or not 1<=selection["policy_revision"]<=2**63-1:
            raise RegistryRejected("DATASET_BUILD_RECEIPT_INTEGRITY_CHANGED")
        _digest(head_sha)
        anchor=con.execute("SELECT event_sha FROM synthetic_source_events WHERE tenant=? AND seq=?",
                           (tenant,seq)).fetchone()
        expected={"selection":selection,"selection_sha256":identity,"version_ref":version,
                  "manifest_sha256":digest,"provenance_seq":seq,"provenance_sha256":head_sha}
        if (selection["contract"]!="TRN-TECH-304" or selection["tenant"]!=tenant
            or selection["purpose_ref"]!=manifest["purpose_ref"] or selection["category_ref"]!=manifest["category_ref"]
            or selection["sources"]!=manifest["sources"] or _hash(selection)!=identity
            or version!="test:built-"+identity or manifest_sha!=digest or anchor!=(head_sha,)
            or receipt!=expected or raw!=_canonical(expected) or receipt_sha!=_hash(expected)):
            raise RegistryRejected("DATASET_BUILD_RECEIPT_INTEGRITY_CHANGED")
    except (ValueError,TypeError,RecursionError) as exc:
        raise RegistryRejected("DATASET_BUILD_RECEIPT_INTEGRITY_CHANGED") from exc

def build(registry,raw):
    c=_mapping(raw,("tenant","purpose_ref","category_ref","policy_ref","policy_revision",
                    "expected_provenance_seq","expected_provenance_sha256","source_refs"))
    for key in ("tenant","purpose_ref","category_ref","policy_ref"):_ref(c[key])
    for key in ("policy_revision","expected_provenance_seq"):
        if type(c[key]) is not int or not 1<=c[key]<=2**63-1:
            raise RegistryRejected("EXPLICIT_POSITIVE_REVISION_REQUIRED")
    _digest(c["expected_provenance_sha256"])
    refs=c["source_refs"]
    if type(refs) is not list or not 2<=len(refs)<=MAX_SOURCES:
        raise RegistryRejected("EXPLICIT_SOURCE_SELECTION_REQUIRED")
    refs=[_ref(ref) for ref in refs]
    if len(set(refs))!=len(refs):
        raise RegistryRejected("DUPLICATE_SELECTED_SOURCE")
    tenant=c["tenant"]
    with registry.transaction() as con:
        tracked,head=states(con,tenant)
        if head!=(c["expected_provenance_seq"],c["expected_provenance_sha256"]):
            raise RegistryRejected("DATASET_BUILD_PROVENANCE_HEAD_CHANGED")
        selected=[]
        for ref in sorted(refs):
            if ref not in tracked:raise RegistryRejected("PROVENANCE_SOURCE_CLAIM_MISSING")
            source=tracked[ref]
            if source["retired"]:raise RegistryRejected("PROVENANCE_SOURCE_RETIRED")
            if source["claim"].get("source_ref")!=ref:
                raise RegistryRejected("PROVENANCE_FROZEN_CLAIM_MISMATCH")
            selected.append(source["claim"])
        selected=_claims(selected)
        selection={"contract":"TRN-TECH-304","tenant":tenant,"purpose_ref":c["purpose_ref"],
                   "category_ref":c["category_ref"],"policy_ref":c["policy_ref"],
                   "policy_revision":c["policy_revision"],"sources":selected}
        identity=_hash(selection)
        version="test:built-"+identity
        request="test:build-"+identity
        claim={"tenant":tenant,"version_ref":version,"purpose_ref":c["purpose_ref"],
               "category_ref":c["category_ref"],"request_ref":request,"sources":selected}
        previous=con.execute("""SELECT selection_sha,manifest_sha,provenance_seq,
            provenance_sha,receipt_json,receipt_sha FROM synthetic_dataset_builds
            WHERE tenant=? AND version_ref=?""",(tenant,version)).fetchone()
        result=freeze_in_transaction(con,claim)
        digest=result["manifest_sha256"]
        if previous:
            selected_sha,stored_manifest,seq,head_sha,raw_receipt,receipt_sha=previous
            # Verify the original build's provenance anchor still belongs to
            # the validated current history. Unrelated later events do not
            # create another dataset for the same selected content.
            anchor=con.execute("""SELECT event_sha FROM synthetic_source_events
                WHERE tenant=? AND seq=?""",(tenant,seq)).fetchone()
            receipt={"selection":selection,"selection_sha256":identity,"version_ref":version,
                     "manifest_sha256":digest,"provenance_seq":seq,"provenance_sha256":head_sha}
            if (result["status"]!="REPLAY_UNVERIFIED" or selected_sha!=identity
                or stored_manifest!=digest or anchor!=(head_sha,)
                or raw_receipt!=_canonical(receipt) or receipt_sha!=_hash(receipt)):
                raise RegistryRejected("DATASET_BUILD_RECEIPT_INTEGRITY_CHANGED")
            status="REPLAY_BUILT_UNVERIFIED"
        else:
            if result["status"]!="FROZEN_UNVERIFIED":
                raise RegistryRejected("DATASET_BUILD_RECEIPT_MISSING")
            seq,head_sha=head
            receipt={"selection":selection,"selection_sha256":identity,"version_ref":version,
                     "manifest_sha256":digest,"provenance_seq":seq,"provenance_sha256":head_sha}
            receipt_sha=_hash(receipt)
            con.execute("INSERT INTO synthetic_dataset_builds VALUES(?,?,?,?,?,?,?,?)",
                (tenant,version,identity,digest,seq,head_sha,_canonical(receipt),receipt_sha))
            status="BUILT_UNVERIFIED"
        return {"status":status,"version_ref":version,"manifest_sha256":digest,
                "selection_sha256":identity,"receipt_sha256":receipt_sha,
                "build_provenance_seq":seq,"build_provenance_sha256":head_sha,
                "training_source_count":sum(x["partition"]=="TRAINING" for x in selected),
                "evaluation_source_count":sum(x["partition"]=="INDEPENDENT_EVALUATION" for x in selected),
                "legal_consent_verified":False,"real_data_eligible":False,
                "training_allowed":False,"production_allowed":False}
