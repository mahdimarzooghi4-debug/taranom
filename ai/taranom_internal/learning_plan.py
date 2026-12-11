"""TRN-TECH-307: versioned synthetic learning plan and single worker tick.

No scheduler, default cadence, production permission, or real-data policy.
A caller can invoke a tick without providing a training command or choosing
a model version. Only a current explicitly enabled fixture plan can run.
"""
import json
from .registry import (_open,_mapping,_ref,_hash,_canonical,_claims,MAX_SOURCES,
                       RegistryRejected)
from .training import sample_rows
from .provenance import states
from .cycle import run_cycle_in_transaction,read_cycle,_identity

DDL="""
CREATE TABLE IF NOT EXISTS synthetic_learning_plans(
 tenant TEXT NOT NULL,plan_ref TEXT NOT NULL,revision INTEGER NOT NULL CHECK(revision>0),
 request_ref TEXT NOT NULL,plan_json TEXT NOT NULL,plan_sha TEXT NOT NULL,
 PRIMARY KEY(tenant,plan_ref,revision),UNIQUE(tenant,request_ref));
CREATE TRIGGER IF NOT EXISTS synthetic_learning_plans_no_update
 BEFORE UPDATE ON synthetic_learning_plans BEGIN SELECT RAISE(ABORT,'IMMUTABLE'); END;
CREATE TRIGGER IF NOT EXISTS synthetic_learning_plans_no_delete
 BEFORE DELETE ON synthetic_learning_plans BEGIN SELECT RAISE(ABORT,'IMMUTABLE'); END;
"""

def bootstrap(registry):
    con=_open(registry.database)
    try:con.executescript(DDL)
    finally:con.close()

def _normalize(raw):
    c=_mapping(raw,("tenant","plan_ref","request_ref","expected_revision","enabled",
                    "purpose_ref","category_ref","model_ref","source_refs","training_samples","evaluation_samples"))
    for k in ("tenant","plan_ref","request_ref","purpose_ref","category_ref","model_ref"):_ref(c[k])
    if type(c["expected_revision"]) is not int or not 0<=c["expected_revision"]<2**63-1:
        raise RegistryRejected("LEARNING_PLAN_REVISION_REQUIRED")
    if type(c["enabled"]) is not bool:raise RegistryRejected("LEARNING_PLAN_EXPLICIT_ENABLE_REQUIRED")
    refs=c["source_refs"]
    if type(refs) is not list or not 2<=len(refs)<=MAX_SOURCES:
        raise RegistryRejected("EXPLICIT_SOURCE_SELECTION_REQUIRED")
    refs=[_ref(x) for x in refs]
    if len(set(refs))!=len(refs):raise RegistryRejected("DUPLICATE_SELECTED_SOURCE")
    training,_=sample_rows(c["training_samples"]);evaluation,_=sample_rows(c["evaluation_samples"])
    t={x[0] for x in training};e={x[0] for x in evaluation}
    if t&e or t|e!=set(refs):raise RegistryRejected("LEARNING_PLAN_SAMPLE_SCOPE_MISMATCH")
    def samples(rows):
        return [{"source_ref":r,"feature":str(x),"observed":str(y)} for r,x,y in rows]
    return {**c,"source_refs":sorted(refs),"training_samples":samples(training),
            "evaluation_samples":samples(evaluation)}

def _history(con,tenant,ref):
    rows=con.execute("""SELECT revision,request_ref,plan_json,plan_sha FROM synthetic_learning_plans
        WHERE tenant=? AND plan_ref=? ORDER BY revision""",(tenant,ref)).fetchall()
    history=[]
    for expected,(revision,request,raw,digest) in enumerate(rows,1):
        try:
            plan=_normalize(json.loads(raw))
            if (revision!=expected or plan["expected_revision"]!=expected-1
                or plan["tenant"]!=tenant or plan["plan_ref"]!=ref or plan["request_ref"]!=request
                or raw!=_canonical(plan) or digest!=_hash(plan)):
                raise RegistryRejected("LEARNING_PLAN_HISTORY_CHANGED")
        except RegistryRejected:raise
        except (ValueError,TypeError,RecursionError) as exc:
            raise RegistryRejected("LEARNING_PLAN_HISTORY_CHANGED") from exc
        history.append((revision,plan,digest))
    return history

def _view(revision,plan,digest):
    return {"tenant":plan["tenant"],"plan_ref":plan["plan_ref"],"revision":revision,
            "plan_sha256":digest,"enabled_for_fixture_tick":plan["enabled"],
            "selected_source_count":len(plan["source_refs"]),"real_data_eligible":False,
            "training_allowed":False,"production_allowed":False}

def configure(registry,raw):
    plan=_normalize(raw);tenant=plan["tenant"];ref=plan["plan_ref"];digest=_hash(plan)
    with registry.transaction() as con:
        history=_history(con,tenant,ref)
        old=con.execute("SELECT plan_ref,revision,plan_sha FROM synthetic_learning_plans WHERE tenant=? AND request_ref=?",
                        (tenant,plan["request_ref"])).fetchone()
        if old:
            if old!=(ref,plan["expected_revision"]+1,digest):
                raise RegistryRejected("CONFLICTING_LEARNING_PLAN_REPLAY")
            return {**_view(old[1],plan,digest),"status":"REPLAY_TEST_PLAN"}
        if len(history)!=plan["expected_revision"]:
            raise RegistryRejected("LEARNING_PLAN_REVISION_CHANGED")
        revision=len(history)+1
        con.execute("INSERT INTO synthetic_learning_plans VALUES(?,?,?,?,?,?)",
                    (tenant,ref,revision,plan["request_ref"],_canonical(plan),digest))
        return {**_view(revision,plan,digest),"status":"RECORDED_TEST_PLAN"}

def tick(registry,raw):
    c=_mapping(raw,("tenant","plan_ref","expected_revision"))
    tenant=_ref(c["tenant"]);ref=_ref(c["plan_ref"])
    if type(c["expected_revision"]) is not int or c["expected_revision"]<1:
        raise RegistryRejected("LEARNING_PLAN_REVISION_REQUIRED")
    with registry.transaction() as con:
        history=_history(con,tenant,ref)
        if not history:raise RegistryRejected("LEARNING_PLAN_NOT_FOUND")
        revision,plan,digest=history[-1]
        if revision!=c["expected_revision"]:raise RegistryRejected("LEARNING_PLAN_REVISION_CHANGED")
        if not plan["enabled"]:raise RegistryRejected("LEARNING_PLAN_DISABLED")
        tracked,head=states(con,tenant)
        selected=[]
        for source in plan["source_refs"]:
            if source not in tracked:raise RegistryRejected("PROVENANCE_SOURCE_CLAIM_MISSING")
            if tracked[source]["retired"]:raise RegistryRejected("PROVENANCE_SOURCE_RETIRED")
            selected.append(tracked[source]["claim"])
        selected=_claims(selected)
        # Exact selected claim metadata and plan revision determine the work,
        # not wall-clock time or unrelated changes in provenance history.
        work=_hash({"contract":"TRN-TECH-307","plan_sha256":digest,"sources":selected})
        def derived(kind):return "test:plan-"+kind+"-"+work
        command={"tenant":tenant,"cycle_ref":derived("cycle"),"request_ref":derived("request"),
            "dataset_build":{"tenant":tenant,"purpose_ref":plan["purpose_ref"],"category_ref":plan["category_ref"],
                "policy_ref":ref,"policy_revision":revision,"expected_provenance_seq":head[0],
                "expected_provenance_sha256":head[1],"source_refs":plan["source_refs"]},
            "training":{"tenant":tenant,"training_ref":derived("train"),"model_ref":plan["model_ref"],
                "version_ref":derived("model"),"request_ref":derived("fit"),"samples":plan["training_samples"]},
            "benchmark":{"tenant":tenant,"benchmark_ref":derived("bench"),"request_ref":derived("eval"),
                "samples":plan["evaluation_samples"]}}
        # Completed identical work is a read, not another invocation of fit.
        previous=con.execute("""SELECT request_sha FROM synthetic_training_cycles
            WHERE tenant=? AND cycle_ref=?""",(tenant,command["cycle_ref"])).fetchone()
        if previous:
            if previous!=(_hash(_identity(command)),):
                raise RegistryRejected("LEARNING_PLAN_CYCLE_LINEAGE_CHANGED")
            result=read_cycle(con,tenant,command["cycle_ref"])
            status="NO_NEW_FIXTURE_WORK"
        else:
            result=run_cycle_in_transaction(registry,con,command)
            if result["status"]!="SYNTHETIC_CYCLE_COMPLETED":
                raise RegistryRejected("LEARNING_PLAN_CYCLE_LINEAGE_CHANGED")
            result={k:v for k,v in result.items() if k!="status"}
            status="FIXTURE_CYCLE_COMPLETED"
        return {**_view(revision,plan,digest),"status":status,"work_sha256":work,"cycle":result}

def inventory_in_transaction(con,tenant):
    return [_view(*_history(con,tenant,ref)[-1]) for (ref,) in con.execute(
        "SELECT DISTINCT plan_ref FROM synthetic_learning_plans WHERE tenant=? ORDER BY plan_ref",(tenant,))]
