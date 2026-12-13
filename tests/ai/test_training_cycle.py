"""Atomic, idempotent synthetic-only Dataset -> Training -> Benchmark cycle."""
import json,os,sqlite3,subprocess,sys,tempfile,unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from unittest.mock import patch
from ai.taranom_internal.registry import OfflineRegistry,RegistryRejected
from ai.taranom_internal.cycle import run_cycle
from ai.taranom_internal.provenance import register,retire,read_summary
from tests.ai.test_shadow_training import sample_manifest,train,bench

class TrainingCycleTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory(prefix="taranom-cycle-")
        self.addCleanup(self.tmp.cleanup)
        env=patch.dict(os.environ,{"TARANOM_AI_OFFLINE_TEST_ONLY":"CI_EPHEMERAL_ONLY"})
        env.start();self.addCleanup(env.stop)
        self.path=str(Path(self.tmp.name)/"db.sqlite3")
        self.registry=OfflineRegistry(self.path);self.registry.initialize()
        self.tenant="test:team"
        for row in sample_manifest()["sources"]:
            register(self.registry,{"tenant":self.tenant,
                "request_ref":"test:claim-"+row["source_ref"][5:],"source":row})

    def command(self):
        head=read_summary(self.registry,self.tenant)
        training=dict(train());training.pop("dataset_ref")
        benchmark=dict(bench());benchmark.pop("training_ref")
        return {"tenant":self.tenant,"cycle_ref":"test:cycle","request_ref":"test:cycle-once",
            "dataset_build":{"tenant":self.tenant,"purpose_ref":"test:research",
                "category_ref":"test:synthetic","policy_ref":"test:fixture-policy",
                "policy_revision":1,"expected_provenance_seq":head["latest_event_seq"],
                "expected_provenance_sha256":head["latest_event_sha256"],
                "source_refs":["test:s1","test:s2","test:s3"]},
            "training":training,"benchmark":benchmark}

    def counts(self):
        with sqlite3.connect(self.path) as con:
            return tuple(con.execute("SELECT COUNT(*) FROM "+table).fetchone()[0] for table in
                ("datasets","synthetic_dataset_builds","model_versions","shadow_training_runs",
                 "shadow_benchmarks","shadow_benchmark_evidence","synthetic_training_cycles"))

    def test_one_atomic_cycle_creates_synthetic_candidate_and_evidence(self):
        result=run_cycle(self.registry,self.command())
        self.assertEqual("SYNTHETIC_CYCLE_COMPLETED",result["status"])
        self.assertTrue(result["synthetic_shadow_candidate_created"])
        for key in ("candidate_approved","winner_selected","clinical_evaluation","production_allowed"):
            self.assertFalse(result[key])
        self.assertEqual(("9","0","3","0"),(result["baseline_mse"],result["shadow_mse"],
            result["baseline_mae"],result["shadow_mae"]))
        self.assertEqual((1,1,1,1,1,1,1),self.counts())
        inventory=self.registry.read_inventory(self.tenant)
        self.assertEqual(1,len(inventory["training_cycles"]))
        self.assertEqual(result["cycle_ref"],inventory["training_cycles"][0]["cycle_ref"])
        self.assertFalse(inventory["production_allowed"])

    def test_exact_replay_returns_same_immutable_receipt_without_duplicates(self):
        command=self.command();first=run_cycle(self.registry,command)
        second=run_cycle(self.registry,command)
        self.assertEqual("REPLAY_SYNTHETIC_CYCLE",second["status"])
        for key in first:
            if key!="status":self.assertEqual(first[key],second[key])
        self.assertEqual((1,1,1,1,1,1,1),self.counts())

    def test_replay_with_refreshed_unrelated_provenance_head_is_still_idempotent(self):
        command=self.command();first=run_cycle(self.registry,command)
        extra=dict(sample_manifest()["sources"][0],source_ref="test:extra",subject_ref="test:extra-user")
        register(self.registry,{"tenant":self.tenant,"request_ref":"test:claim-extra","source":extra})
        refreshed=self.command()
        second=run_cycle(self.registry,refreshed)
        self.assertEqual("REPLAY_SYNTHETIC_CYCLE",second["status"])
        self.assertEqual(first["artifact_sha256"],second["artifact_sha256"])
        self.assertEqual((1,1,1,1,1,1,1),self.counts())

    def test_concurrent_cycle_submission_is_serialized_and_idempotent(self):
        command=self.command()
        with ThreadPoolExecutor(max_workers=2) as pool:
            results=list(pool.map(lambda _:run_cycle(self.registry,command),range(2)))
        self.assertEqual({"SYNTHETIC_CYCLE_COMPLETED","REPLAY_SYNTHETIC_CYCLE"},
                         {result["status"] for result in results})
        self.assertEqual((1,1,1,1,1,1,1),self.counts())

    def test_failed_training_rolls_back_dataset_and_build_receipt(self):
        command=self.command()
        command["training"]["samples"][1]["feature"]="0"
        with self.assertRaisesRegex(RegistryRejected,"DEGENERATE_FEATURE_VARIANCE"):
            run_cycle(self.registry,command)
        self.assertEqual((0,0,0,0,0,0,0),self.counts())

    def test_failed_dataset_receipt_insert_rolls_back_cycle(self):
        with sqlite3.connect(self.path) as con:
            con.execute("""CREATE TRIGGER reject_cycle_dataset_receipt
                BEFORE INSERT ON synthetic_dataset_builds
                BEGIN SELECT RAISE(ABORT,'FIXTURE_RECEIPT_FAILURE'); END""")
        with self.assertRaisesRegex(sqlite3.IntegrityError,"FIXTURE_RECEIPT_FAILURE"):
            run_cycle(self.registry,self.command())
        self.assertEqual((0,0,0,0,0,0,0),self.counts())

    def test_failed_benchmark_rolls_back_every_prior_stage(self):
        command=self.command()
        command["benchmark"]["samples"][0]["source_ref"]="test:s1"
        with self.assertRaisesRegex(RegistryRejected,"HELD_OUT"):
            run_cycle(self.registry,command)
        self.assertEqual((0,0,0,0,0,0,0),self.counts())

    def test_conflicting_cycle_request_replay_denied(self):
        command=self.command();run_cycle(self.registry,command)
        changed=self.command();changed["training"]["samples"][0]["observed"]="8"
        with self.assertRaises(RegistryRejected):run_cycle(self.registry,changed)
        self.assertEqual((1,1,1,1,1,1,1),self.counts())

    def test_nested_tenant_mismatch_and_unexpected_authority_denied(self):
        command=self.command()
        with self.assertRaisesRegex(RegistryRejected,"TENANT_SCOPE"):
            run_cycle(self.registry,{**command,"benchmark":{**command["benchmark"],"tenant":"test:other"}})
        command=self.command();command["training"]["production_allowed"]=True
        with self.assertRaisesRegex(RegistryRejected,"EXACT_METADATA_SCHEMA"):
            run_cycle(self.registry,command)
        self.assertEqual((0,0,0,0,0,0,0),self.counts())

    def test_retirement_blocks_new_replay_but_historical_cycle_remains_readable(self):
        command=self.command();result=run_cycle(self.registry,command)
        retire(self.registry,{"tenant":self.tenant,"request_ref":"test:retire-s2",
            "source_ref":"test:s2","reason_ref":"test:withdrawn-fixture"})
        with self.assertRaisesRegex(RegistryRejected,"SOURCE_RETIRED"):
            run_cycle(self.registry,self.command())
        inventory=self.registry.read_inventory(self.tenant)
        self.assertEqual(result["cycle_ref"],inventory["training_cycles"][0]["cycle_ref"])
        self.assertEqual((1,1,1,1,1,1,1),self.counts())

    def test_cycle_receipt_is_append_only_and_corruption_denies_inventory(self):
        run_cycle(self.registry,self.command())
        with sqlite3.connect(self.path) as con:
            with self.assertRaises(sqlite3.IntegrityError):
                con.execute("UPDATE synthetic_training_cycles SET result_sha=?",("B"*64,))
            with self.assertRaises(sqlite3.IntegrityError):
                con.execute("DELETE FROM synthetic_training_cycles")
            con.execute("DROP TRIGGER synthetic_training_cycles_no_update")
            con.execute("UPDATE synthetic_training_cycles SET result_sha=?",("B"*64,))
        with self.assertRaisesRegex(RegistryRejected,"CYCLE_INTEGRITY_CHANGED"):
            self.registry.read_inventory(self.tenant)

    def test_cli_cycle_restart_and_replay(self):
        command=self.command();file=Path(self.tmp.name)/"cycle.json"
        file.write_text(json.dumps(command),encoding="utf-8")
        cmd=[sys.executable,"-m","ai.taranom_internal.cli","--db",self.path,
             "run-cycle","--input-json",str(file)]
        for expected in ("SYNTHETIC_CYCLE_COMPLETED","REPLAY_SYNTHETIC_CYCLE"):
            result=subprocess.run(cmd,capture_output=True,text=True,check=False)
            self.assertEqual(0,result.returncode,result.stderr+result.stdout)
            self.assertEqual(expected,json.loads(result.stdout)["status"])
        self.assertEqual((1,1,1,1,1,1,1),self.counts())

if __name__=="__main__":unittest.main()
