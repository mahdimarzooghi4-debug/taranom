"""Versioned test plan, deterministic single tick, no real authorization."""
import os,sqlite3,tempfile,unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from unittest.mock import patch
from ai.taranom_internal.registry import OfflineRegistry,RegistryRejected
from ai.taranom_internal.learning_plan import configure,tick
from ai.taranom_internal.cycle import run_cycle
from ai.taranom_internal.provenance import register,retire
from tests.ai.test_shadow_training import sample_manifest,train,bench

class LearningPlanTests(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory();self.addCleanup(tmp.cleanup)
        env=patch.dict(os.environ,{"TARANOM_AI_OFFLINE_TEST_ONLY":"CI_EPHEMERAL_ONLY"})
        env.start();self.addCleanup(env.stop)
        self.path=str(Path(tmp.name)/"db.sqlite3")
        self.registry=OfflineRegistry(self.path);self.registry.initialize()
        self.tenant="test:team"
        for source in sample_manifest()["sources"]:self.record(source)

    def record(self,source):
        register(self.registry,{"tenant":self.tenant,"request_ref":"test:claim-"+source["source_ref"][5:],"source":source})

    def plan(self,**change):
        return {"tenant":self.tenant,"plan_ref":"test:plan","request_ref":"test:configure",
                "expected_revision":0,"enabled":True,"purpose_ref":"test:research",
                "category_ref":"test:synthetic","model_ref":"test:fixture-model",
                "source_refs":["test:s1","test:s2","test:s3"],"training_samples":train()["samples"],
                "evaluation_samples":bench()["samples"],**change}

    def command(self,revision=1):
        return {"tenant":self.tenant,"plan_ref":"test:plan","expected_revision":revision}

    def test_explicit_plan_and_tick_create_candidate_once(self):
        cfg=configure(self.registry,self.plan())
        self.assertEqual(1,cfg["revision"])
        self.assertEqual("RECORDED_TEST_PLAN",cfg["status"])
        self.assertEqual([],self.registry.read_inventory(self.tenant)["training_cycles"])
        first=tick(self.registry,self.command())
        self.assertEqual("FIXTURE_CYCLE_COMPLETED",first["status"])
        self.assertEqual(("9","0"),(first["cycle"]["baseline_mse"],first["cycle"]["shadow_mse"]))
        with patch("ai.taranom_internal.learning_plan.run_cycle_in_transaction",side_effect=AssertionError("no refit")):
            again=tick(self.registry,self.command())
        self.assertEqual("NO_NEW_FIXTURE_WORK",again["status"])
        self.assertEqual(first["cycle"],again["cycle"])
        for k in ("real_data_eligible","training_allowed","production_allowed"):self.assertFalse(first[k])
        self.assertFalse(first["cycle"]["candidate_approved"])
        self.assertEqual(1,len(self.registry.read_inventory(self.tenant)["training_cycles"]))

    def test_unrelated_event_does_not_schedule_new_training(self):
        configure(self.registry,self.plan());first=tick(self.registry,self.command())
        self.record(dict(sample_manifest()["sources"][0],source_ref="test:extra",subject_ref="test:extra-user"))
        again=tick(self.registry,self.command())
        self.assertEqual(first["work_sha256"],again["work_sha256"])
        self.assertEqual("NO_NEW_FIXTURE_WORK",again["status"])

    def test_disable_and_revision_fence_and_explicit_reenable(self):
        configure(self.registry,self.plan())
        first=tick(self.registry,self.command())
        configure(self.registry,self.plan(expected_revision=1,request_ref="test:disable",enabled=False))
        with self.assertRaisesRegex(RegistryRejected,"REVISION_CHANGED"):tick(self.registry,self.command())
        with self.assertRaisesRegex(RegistryRejected,"PLAN_DISABLED"):tick(self.registry,self.command(2))
        configure(self.registry,self.plan(expected_revision=2,request_ref="test:enable"))
        second=tick(self.registry,self.command(3))
        self.assertNotEqual(first["work_sha256"],second["work_sha256"])
        self.assertEqual(2,len(self.registry.read_inventory(self.tenant)["training_cycles"]))

    def test_concurrent_ticks_make_one_cycle(self):
        configure(self.registry,self.plan())
        with ThreadPoolExecutor(max_workers=2) as pool:
            result=list(pool.map(lambda _:tick(self.registry,self.command()),range(2)))
        self.assertEqual({"FIXTURE_CYCLE_COMPLETED","NO_NEW_FIXTURE_WORK"},{x["status"] for x in result})
        self.assertEqual(result[0]["cycle"],result[1]["cycle"])

    def test_retirement_denies_tick_even_after_completion(self):
        configure(self.registry,self.plan());tick(self.registry,self.command())
        retire(self.registry,{"tenant":self.tenant,"request_ref":"test:retire","source_ref":"test:s2","reason_ref":"test:fixture"})
        with self.assertRaisesRegex(RegistryRejected,"SOURCE_RETIRED"):tick(self.registry,self.command())
        self.assertEqual(1,len(self.registry.read_inventory(self.tenant)["training_cycles"]))

    def test_configure_replay_and_conflicting_revisions(self):
        cfg=configure(self.registry,self.plan())
        replay=configure(self.registry,self.plan(source_refs=["test:s3","test:s2","test:s1"]))
        self.assertEqual("REPLAY_TEST_PLAN",replay["status"])
        self.assertEqual(cfg["plan_sha256"],replay["plan_sha256"])
        with self.assertRaisesRegex(RegistryRejected,"CONFLICTING"):configure(self.registry,self.plan(enabled=False))
        with self.assertRaisesRegex(RegistryRejected,"REVISION_CHANGED"):configure(self.registry,self.plan(request_ref="test:stale"))

    def test_unconfigured_wrong_scope_and_fake_authority_denied(self):
        with self.assertRaisesRegex(RegistryRejected,"PLAN_NOT_FOUND"):tick(self.registry,self.command())
        for value in (self.plan(enabled=1),self.plan(production_allowed=True),self.plan(source_refs=["test:s1","test:s3"])):
            with self.assertRaises(RegistryRejected):configure(self.registry,value)
        configure(self.registry,self.plan())
        with self.assertRaisesRegex(RegistryRejected,"PLAN_NOT_FOUND"):tick(self.registry,{**self.command(),"tenant":"test:other"})
        with self.assertRaises(RegistryRejected):tick(self.registry,{**self.command(),"schedule":"daily"})
        with self.assertRaisesRegex(RegistryRejected,"NAMESPACE_RESERVED"):
            run_cycle(self.registry,{"tenant":self.tenant,"cycle_ref":"test:plan-forged","request_ref":"test:manual","dataset_build":{},"training":{},"benchmark":{}})

    def test_failed_training_rolls_back_all_cycle_records_but_keeps_plan(self):
        samples=train()["samples"];samples[1]["feature"]=samples[0]["feature"]
        configure(self.registry,self.plan(training_samples=samples))
        with self.assertRaisesRegex(RegistryRejected,"DEGENERATE_FEATURE_VARIANCE"):tick(self.registry,self.command())
        inv=self.registry.read_inventory(self.tenant)
        self.assertEqual(1,len(inv["learning_plans"]))
        for key in ("datasets","model_versions","training_runs","shadow_benchmarks","training_cycles"):
            self.assertEqual([],inv[key])

    def test_immutable_plan_and_corruption_denial(self):
        configure(self.registry,self.plan())
        with sqlite3.connect(self.path) as con:
            with self.assertRaises(sqlite3.IntegrityError):con.execute("DELETE FROM synthetic_learning_plans")
            con.execute("DROP TRIGGER synthetic_learning_plans_no_update")
            con.execute("UPDATE synthetic_learning_plans SET plan_sha=?",("B"*64,))
        with self.assertRaisesRegex(RegistryRejected,"PLAN_HISTORY_CHANGED"):tick(self.registry,self.command())
        with self.assertRaisesRegex(RegistryRejected,"PLAN_HISTORY_CHANGED"):self.registry.read_inventory(self.tenant)

if __name__=="__main__":unittest.main()
