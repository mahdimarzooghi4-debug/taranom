"""Synthetic provenance-driven builder: real isolated SQLite regression."""
import json,os,sqlite3,subprocess,sys,tempfile,unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from unittest.mock import patch
from ai.taranom_internal.registry import OfflineRegistry,RegistryRejected,_hash
from ai.taranom_internal.dataset_builder import build
from ai.taranom_internal.provenance import register,retire,read_summary
from ai.taranom_internal.training import fit,compare
from tests.ai.test_shadow_training import sample_manifest,train,bench

class DatasetBuilderTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory(prefix="taranom-builder-")
        self.addCleanup(self.tmp.cleanup)
        env=patch.dict(os.environ,{"TARANOM_AI_OFFLINE_TEST_ONLY":"CI_EPHEMERAL_ONLY"})
        env.start();self.addCleanup(env.stop)
        self.path=str(Path(self.tmp.name)/"db.sqlite3")
        self.registry=OfflineRegistry(self.path);self.registry.initialize()
        self.tenant="test:team"

    def record(self,row,tenant=None):
        register(self.registry,{"tenant":tenant or self.tenant,
            "request_ref":"test:claim-"+row["source_ref"][5:],"source":row})

    def sources(self):
        for row in sample_manifest()["sources"]:self.record(row)

    def command(self):
        head=read_summary(self.registry,self.tenant)
        return {"tenant":self.tenant,"purpose_ref":"test:research","category_ref":"test:synthetic",
                "policy_ref":"test:fixture-policy","policy_revision":1,
                "expected_provenance_seq":head["latest_event_seq"],
                "expected_provenance_sha256":head["latest_event_sha256"],
                "source_refs":["test:s1","test:s2","test:s3"]}

    def counts(self):
        with sqlite3.connect(self.path) as con:
            return tuple(con.execute("SELECT COUNT(*) FROM "+table).fetchone()[0]
                         for table in ("datasets","synthetic_dataset_builds"))

    def test_build_uses_registered_metadata_and_existing_training_pipeline(self):
        self.sources()
        result=build(self.registry,self.command())
        self.assertEqual("BUILT_UNVERIFIED",result["status"])
        self.assertEqual((2,1),(result["training_source_count"],result["evaluation_source_count"]))
        self.assertEqual((1,1),self.counts())
        for key in ("legal_consent_verified","real_data_eligible","training_allowed","production_allowed"):
            self.assertFalse(result[key])
        with sqlite3.connect(self.path) as con:
            raw=con.execute("SELECT manifest_json FROM datasets").fetchone()[0]
            self.assertEqual(sample_manifest()["sources"],json.loads(raw)["sources"])
            receipt,digest=con.execute("SELECT receipt_json,receipt_sha FROM synthetic_dataset_builds").fetchone()
            self.assertEqual(result["receipt_sha256"],digest)
            self.assertEqual(_hash(json.loads(receipt)),digest)
        self.assertEqual("SYNTHETIC_SHADOW_CANDIDATE",fit(self.registry,
            dict(train(),dataset_ref=result["version_ref"]))["status"])
        self.assertEqual("0",compare(self.registry,bench())["shadow_mse"])
        self.assertFalse(self.registry.read_inventory(self.tenant)["production_allowed"])

    def test_reordered_selection_and_concurrent_retry_make_one_version(self):
        self.sources();command=self.command()
        reordered=dict(command,source_refs=list(reversed(command["source_refs"])))
        with ThreadPoolExecutor(max_workers=2) as pool:
            result=list(pool.map(lambda value:build(self.registry,value),(command,reordered)))
        self.assertEqual({"BUILT_UNVERIFIED","REPLAY_BUILT_UNVERIFIED"},{r["status"] for r in result})
        self.assertEqual(result[0]["version_ref"],result[1]["version_ref"])
        self.assertEqual(result[0]["receipt_sha256"],result[1]["receipt_sha256"])
        self.assertEqual((1,1),self.counts())

    def test_new_unselected_event_requires_current_head_but_does_not_duplicate_version(self):
        self.sources();old=self.command();first=build(self.registry,old)
        self.record(dict(sample_manifest()["sources"][0],source_ref="test:extra",subject_ref="test:extra-member"))
        with self.assertRaisesRegex(RegistryRejected,"PROVENANCE_HEAD_CHANGED"):
            build(self.registry,old)
        replay=build(self.registry,self.command())
        self.assertEqual(first["version_ref"],replay["version_ref"])
        self.assertEqual(first["receipt_sha256"],replay["receipt_sha256"])
        self.assertEqual(first["build_provenance_seq"],replay["build_provenance_seq"])
        self.assertEqual((1,1),self.counts())

    def test_policy_revision_or_selected_content_produces_distinct_version(self):
        self.sources();c=self.command()
        first=build(self.registry,c)
        second=build(self.registry,dict(c,policy_revision=2))
        third=build(self.registry,dict(c,source_refs=["test:s1","test:s3"]))
        self.assertEqual(3,len({r["version_ref"] for r in (first,second,third)}))
        self.assertEqual((3,3),self.counts())

    def test_missing_and_retired_sources_deny_even_replay(self):
        self.sources();first=build(self.registry,self.command())
        with self.assertRaisesRegex(RegistryRejected,"SOURCE_CLAIM_MISSING"):
            build(self.registry,dict(self.command(),source_refs=["test:s1","test:foreign"]))
        retire(self.registry,{"tenant":self.tenant,"request_ref":"test:retire","source_ref":"test:s2",
                              "reason_ref":"test:retirement"})
        with self.assertRaisesRegex(RegistryRejected,"SOURCE_RETIRED"):
            build(self.registry,self.command())
        with self.assertRaisesRegex(RegistryRejected,"SOURCE_RETIRED"):
            fit(self.registry,dict(train(),dataset_ref=first["version_ref"]))
        self.assertEqual((1,1),self.counts())

    def test_partition_leak_duplicate_and_wrong_tenant_fail_closed(self):
        rows=sample_manifest()["sources"]
        rows[2]["subject_ref"]=rows[0]["subject_ref"]
        for row in rows:self.record(row)
        c=self.command()
        for value,reason in (
            (c,"SUBJECT_OVERLAP"),
            (dict(c,source_refs=["test:s1","test:s1"]),"DUPLICATE_SELECTED_SOURCE"),
            (dict(c,source_refs=["test:s1","test:s2"]),"BOTH_PARTITIONS"),
            (dict(c,tenant="test:other"),"PROVENANCE_HEAD_CHANGED")):
            with self.assertRaisesRegex(RegistryRejected,reason):build(self.registry,value)
        self.assertEqual((0,0),self.counts())

    def test_no_implicit_source_selection_or_legal_authority_fields(self):
        self.sources();c=self.command()
        for value in (dict(c,source_refs=[]),dict(c,policy_revision=True),
                      dict(c,policy_ref="actual-policy"),dict(c,production_allowed=True),
                      dict(c,expected_provenance_sha256="B"*64)):
            with self.assertRaises(RegistryRejected):build(self.registry,value)
        self.assertEqual((0,0),self.counts())

    def test_deleted_receipt_cannot_be_silently_recreated(self):
        self.sources();c=self.command();build(self.registry,c)
        with sqlite3.connect(self.path) as con:
            with self.assertRaises(sqlite3.IntegrityError):
                con.execute("DELETE FROM synthetic_dataset_builds")
            con.execute("DROP TRIGGER synthetic_dataset_builds_no_delete")
            con.execute("DELETE FROM synthetic_dataset_builds")
        with self.assertRaisesRegex(RegistryRejected,"RECEIPT_MISSING"):build(self.registry,c)
        self.assertEqual((1,0),self.counts())

    def test_changed_receipt_denies_exact_replay(self):
        self.sources();c=self.command();build(self.registry,c)
        with sqlite3.connect(self.path) as con:
            with self.assertRaises(sqlite3.IntegrityError):
                con.execute("UPDATE synthetic_dataset_builds SET receipt_json='{}'")
            con.execute("DROP TRIGGER synthetic_dataset_builds_no_update")
            con.execute("UPDATE synthetic_dataset_builds SET receipt_json='{}'")
        with self.assertRaisesRegex(RegistryRejected,"RECEIPT_INTEGRITY_CHANGED"):
            build(self.registry,c)
        self.assertEqual((1,1),self.counts())

    def test_reserved_builder_namespace_cannot_be_claimed_manually(self):
        self.sources()
        for change in ({"version_ref":"test:built-forged"},{"request_ref":"test:build-forged"}):
            with self.assertRaisesRegex(RegistryRejected,"BUILDER_NAMESPACE_RESERVED"):
                self.registry.freeze_dataset(dict(sample_manifest(),**change))
        self.assertEqual((0,0),self.counts())

    def test_corrupted_receipt_blocks_training_and_inventory(self):
        self.sources();result=build(self.registry,self.command())
        with sqlite3.connect(self.path) as con:
            con.execute("DROP TRIGGER synthetic_dataset_builds_no_update")
            con.execute("UPDATE synthetic_dataset_builds SET receipt_sha=?",("B"*64,))
        for operation in (lambda:fit(self.registry,dict(train(),dataset_ref=result["version_ref"])),
                          lambda:self.registry.read_inventory(self.tenant)):
            with self.assertRaisesRegex(RegistryRejected,"RECEIPT_INTEGRITY_CHANGED"):operation()

    def test_failed_receipt_insert_rolls_back_dataset(self):
        self.sources();c=self.command()
        with sqlite3.connect(self.path) as con:
            con.execute("""CREATE TRIGGER reject_fixture_build BEFORE INSERT ON synthetic_dataset_builds
                BEGIN SELECT RAISE(ABORT,'FIXTURE_FAILURE'); END""")
        with self.assertRaises(sqlite3.IntegrityError):build(self.registry,c)
        self.assertEqual((0,0),self.counts())

    def test_cli_build_and_restart_replay(self):
        self.sources();file=Path(self.tmp.name)/"build.json"
        file.write_text(json.dumps(self.command()),encoding="utf-8")
        cmd=[sys.executable,"-m","ai.taranom_internal.cli","--db",self.path,
             "build-dataset","--input-json",str(file)]
        for expected in ("BUILT_UNVERIFIED","REPLAY_BUILT_UNVERIFIED"):
            result=subprocess.run(cmd,capture_output=True,text=True,check=False)
            self.assertEqual(0,result.returncode,result.stderr+result.stdout)
            self.assertEqual(expected,json.loads(result.stdout)["status"])
        self.assertEqual((1,1),self.counts())

if __name__=="__main__":unittest.main()
