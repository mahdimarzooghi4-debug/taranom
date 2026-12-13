"""TRN-TECH-305: atomic synthetic-only AI cycle coordinator.

Runs an explicitly submitted fixture request through Dataset Builder, shadow
training and held-out diagnostic comparison in ONE SQLite transaction. No
scheduler, real-data eligibility policy, clinical evaluation or deployment.
"""
import json
from .registry import (_open,_mapping,_ref,_digest,_hash,_canonical,RegistryRejected,
                       read_frozen_manifest)
from .dataset_builder import build_in_transaction
from .training import (fit_in_transaction,compare_in_transaction,
                       read_shadow_run,read_benchmark,sample_rows)

DDL="""
CREATE TABLE IF NOT EXISTS synthetic_training_cycles(
 tenant TEXT NOT NULL,cycle_ref TEXT NOT NULL,request_ref TEXT NOT NULL,
 request_json TEXT NOT NULL,request_sha TEXT NOT NULL,
 result_json TEXT NOT NULL,result_sha TEXT NOT NULL,
 status TEXT NOT NULL CHECK(status='SYNTHETIC_CYCLE_COMPLETED'),
 PRIMARY KEY(tenant,cycle_ref),UNIQUE(tenant,request_ref));
CREATE TRIGGER IF NOT EXISTS synthetic_training_cycles_no_update
 BEFORE UPDATE ON synthetic_training_cycles BEGIN SELECT RAISE(ABORT,'IMMUTABLE'); END;
CREATE TRIGGER IF NOT EXISTS synthetic_training_cycles_no_delete
 BEFORE DELETE ON synthetic_training_cycles BEGIN SELECT RAISE(ABORT,'IMMUTABLE'); END;
"""

def bootstrap(registry):
    con=_open(registry.database)
    try:con.executescript(DDL)
    finally:con.close()

def _identity(raw):
    _mapping(raw,("tenant","cycle_ref","request_ref","dataset_build","training","benchmark"))
    identity=dict(raw)
    build=_mapping(identity["dataset_build"],("tenant","purpose_ref","category_ref","policy_ref","policy_revision","expected_provenance_seq","expected_provenance_sha256","source_refs"))
    build=dict(build)
    build.pop("expected_provenance_seq")
    build.pop("expected_provenance_sha256")
    identity["dataset_build"]=build
    return identity

def _receipt(tenant,cycle_ref,request_sha,built,training,benchmark,artifact_sha,packet):
    return {"contract":"TRN-TECH-305","tenant":tenant,"cycle_ref":cycle_ref,
        "request_sha256":request_sha,"dataset_ref":built["version_ref"],
        "manifest_sha256":built["manifest_sha256"],
        "dataset_build_receipt_sha256":built["receipt_sha256"],
        "training_ref":training["training_ref"],"model_ref":training["model_ref"],
        "model_version_ref":training["version_ref"],"artifact_sha256":artifact_sha,
        "benchmark_ref":benchmark["benchmark_ref"],"benchmark_evidence_sha256":_hash(packet),
        "baseline_mse":benchmark["baseline_mse"],"shadow_mse":benchmark["shadow_mse"],
        "baseline_mae":benchmark["baseline_mae"],"shadow_mae":benchmark["shadow_mae"],
        "synthetic_shadow_candidate_created":True,"candidate_approved":False,
        "winner_selected":False,"clinical_evaluation":False,"production_allowed":False}

def read_cycle(con,tenant,cycle_ref):
    tenant=_ref(tenant);cycle_ref=_ref(cycle_ref)
    row=con.execute("""SELECT request_ref,request_json,request_sha,result_json,result_sha,status
        FROM synthetic_training_cycles WHERE tenant=? AND cycle_ref=?""",
        (tenant,cycle_ref)).fetchone()
    if not row:raise RegistryRejected("SYNTHETIC_CYCLE_NOT_FOUND")
    request_ref,raw_request,request_sha,raw_result,result_sha,status=row
    _ref(request_ref)
    try:
        request=json.loads(raw_request);result=json.loads(raw_result)
        _mapping(request,("tenant","cycle_ref","request_ref","dataset_build","training","benchmark"))
        _mapping(result,("contract","tenant","cycle_ref","request_sha256","dataset_ref",
            "manifest_sha256","dataset_build_receipt_sha256","training_ref","model_ref",
            "model_version_ref","artifact_sha256","benchmark_ref","benchmark_evidence_sha256",
            "baseline_mse","shadow_mse","baseline_mae","shadow_mae",
            "synthetic_shadow_candidate_created","candidate_approved","winner_selected",
            "clinical_evaluation","production_allowed"))
        if (raw_request!=_canonical(request) or raw_result!=_canonical(result)
            or status!="SYNTHETIC_CYCLE_COMPLETED" or request["request_ref"]!=request_ref
            or request["tenant"]!=tenant
            or request["cycle_ref"]!=cycle_ref or _hash(_identity(request))!=request_sha
            or result_sha!=_hash(result) or result["request_sha256"]!=request_sha
            or result["contract"]!="TRN-TECH-305" or result["tenant"]!=tenant
            or result["cycle_ref"]!=cycle_ref):
            raise RegistryRejected("SYNTHETIC_CYCLE_INTEGRITY_CHANGED")
        manifest_sha,manifest=read_frozen_manifest(con,tenant,result["dataset_ref"])
        build_request=_mapping(request["dataset_build"],("tenant","purpose_ref","category_ref","policy_ref","policy_revision","expected_provenance_seq","expected_provenance_sha256","source_refs"))
        _ref(build_request["policy_ref"])
        _digest(build_request["expected_provenance_sha256"])
        if (type(build_request["expected_provenance_seq"]) is not int or build_request["expected_provenance_seq"]<1
            or type(build_request["policy_revision"]) is not int or build_request["policy_revision"]<1):
            raise RegistryRejected("SYNTHETIC_CYCLE_INPUT_INTEGRITY_CHANGED")
        selection={"contract":"TRN-TECH-304","tenant":tenant,"purpose_ref":build_request["purpose_ref"],
            "category_ref":build_request["category_ref"],"policy_ref":build_request["policy_ref"],
            "policy_revision":build_request["policy_revision"],"sources":manifest["sources"]}
        if (build_request["tenant"]!=tenant or result["dataset_ref"]!="test:built-"+_hash(selection)
            or type(build_request["source_refs"]) is not list
            or sorted(build_request["source_refs"])!=sorted(x["source_ref"] for x in manifest["sources"])
            or manifest["purpose_ref"]!=build_request["purpose_ref"]
            or manifest["category_ref"]!=build_request["category_ref"]
            or manifest_sha!=result["manifest_sha256"]):
            raise RegistryRejected("SYNTHETIC_CYCLE_DATASET_SELECTION_CHANGED")
        build_receipt=con.execute("""SELECT receipt_sha FROM synthetic_dataset_builds
            WHERE tenant=? AND version_ref=?""",(tenant,result["dataset_ref"])).fetchone()
        if not build_receipt or build_receipt[0]!=result["dataset_build_receipt_sha256"]:
            raise RegistryRejected("SYNTHETIC_CYCLE_BUILD_RECEIPT_CHANGED")
        artifact,shadow_manifest,artifact_sha=read_shadow_run(con,tenant,result["training_ref"])
        benchmark,packet=read_benchmark(con,tenant,result["benchmark_ref"])
        training_request=_mapping(request["training"],("tenant","training_ref","model_ref","version_ref","request_ref","samples"))
        benchmark_request=_mapping(request["benchmark"],("tenant","benchmark_ref","request_ref","samples"))
        training_rows,training_input_sha=sample_rows(training_request["samples"])
        benchmark_rows,benchmark_input_sha=sample_rows(benchmark_request["samples"])
        training_row=con.execute("""SELECT request_ref,input_sha FROM shadow_training_runs
            WHERE tenant=? AND training_ref=?""",(tenant,result["training_ref"])).fetchone()
        benchmark_row=con.execute("""SELECT request_ref,input_sha FROM shadow_benchmarks
            WHERE tenant=? AND benchmark_ref=?""",(tenant,result["benchmark_ref"])).fetchone()
        if (training_request["tenant"]!=tenant or training_request["training_ref"]!=result["training_ref"]
            or training_request["model_ref"]!=result["model_ref"] or training_request["version_ref"]!=result["model_version_ref"]
            or not training_row or training_row!=(training_request["request_ref"],training_input_sha)
            or benchmark_request["tenant"]!=tenant or benchmark_request["benchmark_ref"]!=result["benchmark_ref"]
            or not benchmark_row or benchmark_row!=(benchmark_request["request_ref"],benchmark_input_sha)
            or packet["request_ref"]!=benchmark_request["request_ref"]
            or artifact["training_samples_sha256"]!=training_input_sha
            or packet["samples"]!=[{"source_ref":r[0],"feature":str(r[1]),"observed":str(r[2])} for r in benchmark_rows]
            or artifact["dataset_ref"]!=result["dataset_ref"] or shadow_manifest!=manifest or artifact_sha!=result["artifact_sha256"]
            or artifact["model_ref"]!=result["model_ref"]
            or artifact["version_ref"]!=result["model_version_ref"]
            or benchmark["training_ref"]!=result["training_ref"]
            or benchmark["benchmark_ref"]!=result["benchmark_ref"]
            or _hash(packet)!=result["benchmark_evidence_sha256"]
            or any(benchmark[k]!=result[k] for k in ("baseline_mse","shadow_mse","baseline_mae","shadow_mae"))
            or result["synthetic_shadow_candidate_created"] is not True
            or result["candidate_approved"] is not False or result["winner_selected"] is not False
            or result["clinical_evaluation"] is not False or result["production_allowed"] is not False):
            raise RegistryRejected("SYNTHETIC_CYCLE_LINEAGE_CHANGED")
        return result
    except RegistryRejected:
        raise
    except (ValueError,TypeError,RecursionError,KeyError) as exc:
        raise RegistryRejected("SYNTHETIC_CYCLE_INTEGRITY_CHANGED") from exc

def run_cycle_in_transaction(registry,con,raw):
    c=_mapping(raw,("tenant","cycle_ref","request_ref","dataset_build","training","benchmark"))
    for key in ("tenant","cycle_ref","request_ref"):_ref(c[key])
    tenant=c["tenant"]
    build=c["dataset_build"]
    training=c["training"]
    benchmark=c["benchmark"]
    _mapping(training,("tenant","training_ref","model_ref","version_ref","request_ref","samples"))
    _mapping(benchmark,("tenant","benchmark_ref","request_ref","samples"))
    for nested in (build,training,benchmark):
        if type(nested) is not dict or nested.get("tenant")!=tenant:
            raise RegistryRejected("CYCLE_TENANT_SCOPE_MISMATCH")
    _ref(training["training_ref"]);_ref(training["model_ref"]);_ref(training["version_ref"]);_ref(training["request_ref"])
    _ref(benchmark["benchmark_ref"]);_ref(benchmark["request_ref"])
    identity=_identity(c)
    request_sha=_hash(identity)
    built=build_in_transaction(registry,con,build)
    train_claim={**training,"dataset_ref":built["version_ref"]}
    trained=fit_in_transaction(con,train_claim)
    benchmark_claim={**benchmark,"training_ref":training["training_ref"]}
    compare_in_transaction(con,benchmark_claim)
    verified,packet=read_benchmark(con,tenant,benchmark["benchmark_ref"])
    result=_receipt(tenant,c["cycle_ref"],request_sha,built,training,verified,
                    trained["artifact_sha256"],packet)
    existing=con.execute("""SELECT cycle_ref,request_sha FROM synthetic_training_cycles
        WHERE tenant=? AND request_ref=?""",(tenant,c["request_ref"])).fetchone()
    if existing:
        if existing!=(c["cycle_ref"],request_sha):
            raise RegistryRejected("CONFLICTING_SYNTHETIC_CYCLE_REPLAY")
        saved=read_cycle(con,tenant,c["cycle_ref"])
        if saved!=result:
            raise RegistryRejected("SYNTHETIC_CYCLE_RESULT_CHANGED")
        return {**saved,"status":"REPLAY_SYNTHETIC_CYCLE"}
    if con.execute("""SELECT 1 FROM synthetic_training_cycles
        WHERE tenant=? AND cycle_ref=?""",(tenant,c["cycle_ref"])).fetchone():
        raise RegistryRejected("SYNTHETIC_CYCLE_REF_ALREADY_USED")
    con.execute("INSERT INTO synthetic_training_cycles VALUES(?,?,?,?,?,?,?,?)",(
        tenant,c["cycle_ref"],c["request_ref"],_canonical(c),request_sha,
        _canonical(result),_hash(result),"SYNTHETIC_CYCLE_COMPLETED"))
    return {**result,"status":"SYNTHETIC_CYCLE_COMPLETED"}

def run_cycle(registry,raw):
    c=_mapping(raw,("tenant","cycle_ref","request_ref","dataset_build","training","benchmark"))
    if _ref(c["cycle_ref"]).startswith("test:plan-") or _ref(c["request_ref"]).startswith("test:plan-"):
        raise RegistryRejected("LEARNING_PLAN_NAMESPACE_RESERVED")
    with registry.transaction() as con:
        return run_cycle_in_transaction(registry,con,raw)

def inventory_in_transaction(con,tenant):
    tenant=_ref(tenant)
    return [read_cycle(con,tenant,ref)
        for (ref,) in con.execute("""SELECT cycle_ref FROM synthetic_training_cycles
            WHERE tenant=? ORDER BY cycle_ref""",(tenant,))]
