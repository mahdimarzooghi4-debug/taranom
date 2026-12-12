"""Real loopback HTTP source-to-SQLite tests for the AI QA control plane."""
import http.client
import json
import os
from pathlib import Path
from threading import Thread
import tempfile
import unittest
from unittest.mock import patch

from ai.taranom_internal.server import make_server, CONTRACT
from tests.ai.test_offline_registry import dataset, model, evaluation

class HttpQaTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.patch=patch.dict(os.environ,{
            "TARANOM_AI_OFFLINE_TEST_ONLY":"CI_EPHEMERAL_ONLY",
            "TARANOM_AI_HTTP_TEST_ONLY":"CI_EPHEMERAL_ONLY"})
        self.patch.start();self.addCleanup(self.patch.stop)
        self.assets=Path(self.tmp.name)/"dist"
        self.assets.mkdir()
        (self.assets/"index.html").write_text("<html>test</html>",encoding="utf-8")
        self.db=str(Path(self.tmp.name)/"registry.sqlite3")
        self.server=make_server(self.db,self.assets,0)
        self.thread=Thread(target=self.server.serve_forever,daemon=True)
        self.thread.start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)
        self.addCleanup(self.thread.join,2)
    def request(self,method,path,body=None,headers=None):
        c=http.client.HTTPConnection("127.0.0.1",self.server.server_port,timeout=5)
        h={"Host":f"127.0.0.1:{self.server.server_port}"}
        if headers:h.update(headers)
        if body is not None:
            h["Content-Type"]="application/json"
            payload=json.dumps(body)
        else:payload=None
        c.request(method,path,payload,headers=h)
        res=c.getresponse()
        raw=res.read()
        return res.status,res.headers,json.loads(raw) if raw.startswith(b"{") else raw
    def test_http_full_persistent_dataset_model_evaluation(self):
        for path,payload in (("/datasets",dataset()),("/models",model()),("/evaluations",evaluation())):
            status,headers,v=self.request("POST","/internal/ai-test/v1"+path,payload)
            self.assertEqual(200,status,v)
            self.assertEqual(CONTRACT,v["contract"])
            self.assertFalse(v["productionAllowed"])
            self.assertFalse(v["adminAuthenticated"])
            self.assertEqual("no-store",headers["Cache-Control"])
        s,h,r=self.request("GET","/internal/ai-test/v1/inventory?tenant=test:tenant-a")
        self.assertEqual(200,s)
        self.assertEqual(1,len(r["data"]["datasets"]))
        self.assertEqual(1,len(r["data"]["model_versions"]))
        self.assertEqual(1,len(r["data"]["evaluations"]))
        self.assertEqual("0.25",r["data"]["evaluations"][0]["mse"])
    def test_no_auth_cookie_forwarded_cross_origin(self):
        for header in ({"Authorization":"Bearer forged"},{"Cookie":"fake=1"},
                       {"X-Forwarded-Host":"evil"},{"Origin":"https://evil.example"},
                       {"X-Tenant":"test:other"},{"Host":"evil.example"}):
            status,_,body=self.request("GET","/internal/ai-test/v1/health",headers=header)
            self.assertEqual(403,status,(header,body))
    def test_missing_test_mode_denied(self):
        with patch.dict(os.environ,{"TARANOM_AI_HTTP_TEST_ONLY":"OFF"}):
            with self.assertRaisesRegex(Exception,"EPHEMERAL"):
                make_server(self.db,self.assets,0)
    def test_unknown_path_or_post_no_override(self):
        self.assertEqual(404,self.request("POST","/internal/ai-test/v1/activate",{"productionAllowed":True})[0])
        self.assertEqual(405,self.request("DELETE","/internal/ai-test/v1/models")[0])
        self.assertEqual(403,self.request("OPTIONS","/internal/ai-test/v1/models")[0])
    def test_invalid_body_and_unknown_authority_denied(self):
        bad=dataset()
        bad["authorizeProduction"]=True
        s,_,result=self.request("POST","/internal/ai-test/v1/datasets",bad)
        self.assertEqual(400,s)
        self.assertEqual("REJECTED",result["outcome"])
        self.assertFalse(result["operatorAuthorized"])
    def test_replay_and_change_denied(self):
        self.assertEqual(200,self.request("POST","/internal/ai-test/v1/datasets",dataset())[0])
        changed=dataset();changed["sources"][0]["source_sha256"]="C"*64
        s,_,body=self.request("POST","/internal/ai-test/v1/datasets",changed)
        self.assertEqual(409,s)
        self.assertEqual("REJECTED",body["outcome"])
    def test_tenant_filter_rejects_malformed_and_multiple(self):
        for query in ("","?tenant=person:real","?tenant=test:a&tenant=test:b"):
            status,_,_=self.request("GET","/internal/ai-test/v1/inventory"+query)
            self.assertEqual(400,status)
    def test_static_index_no_private_files(self):
        status,headers,body=self.request("GET","/operations/ai-lab")
        self.assertEqual(200,status)
        self.assertIn(b"<html>",body)
        self.assertEqual("no-store",headers["Cache-Control"])
        self.assertEqual(404,self.request("GET","/assets/../../etc/passwd")[0])
    def test_no_remote_binding_and_no_response_cors(self):
        self.assertEqual("127.0.0.1",self.server.server_address[0])
        status,headers,body=self.request("GET","/internal/ai-test/v1/health")
        self.assertEqual(200,status)
        self.assertIsNone(headers.get("Access-Control-Allow-Origin"))
        self.assertFalse(body["productionAllowed"])


    def test_real_http_shadow_fit_benchmark_and_idempotency(self):
        from tests.ai.test_shadow_training import sample_manifest, train, bench
        for path,payload in (("/datasets",sample_manifest()),
                             ("/shadow-training",train()),
                             ("/shadow-benchmarks",bench())):
            status,headers,value=self.request("POST","/internal/ai-test/v1"+path,payload)
            self.assertEqual(200,status,value)
            self.assertEqual(CONTRACT,value["contract"])
            self.assertFalse(value["productionAllowed"])
            self.assertFalse(value["trainingAllowed"])
            self.assertFalse(value["adminAuthenticated"])
            self.assertFalse(value["operatorAuthorized"])
            self.assertEqual("no-store",headers["Cache-Control"])
        status,_,response=self.request("GET","/internal/ai-test/v1/inventory?tenant=test:team")
        self.assertEqual(200,status)
        self.assertEqual(1,len(response["data"]["training_runs"]))
        self.assertEqual(1,len(response["data"]["shadow_benchmarks"]))
        self.assertEqual("9",response["data"]["shadow_benchmarks"][0]["baseline_mse"])
        self.assertEqual("0",response["data"]["shadow_benchmarks"][0]["shadow_mse"])
        self.assertFalse(response["data"]["training_runs"][0]["candidate_approved"])
        self.assertFalse(response["data"]["shadow_benchmarks"][0]["winner_selected"])
        self.assertFalse(response["data"]["production_allowed"])
        status,_,replay=self.request("POST","/internal/ai-test/v1/shadow-training",train())
        self.assertEqual(200,status)
        self.assertEqual("REPLAY_SHADOW_ONLY",replay["data"]["status"])
        status,_,again=self.request("POST","/internal/ai-test/v1/shadow-benchmarks",bench())
        self.assertEqual(200,status)
        self.assertEqual("REPLAY_SHADOW_DIAGNOSTIC",again["data"]["status"])

    def test_http_shadow_training_leak_and_fake_promotion_denied(self):
        from tests.ai.test_shadow_training import sample_manifest, train, bench
        self.assertEqual(200,self.request("POST","/internal/ai-test/v1/datasets",sample_manifest())[0])
        wrong=train()
        wrong["samples"][0]["source_ref"]="test:s3"
        status,_,v=self.request("POST","/internal/ai-test/v1/shadow-training",wrong)
        self.assertEqual(400,status)
        self.assertEqual("REJECTED",v["outcome"])
        forged=train()
        forged["activateProduction"]=True
        status,_,v=self.request("POST","/internal/ai-test/v1/shadow-training",forged)
        self.assertEqual(400,status)
        self.assertFalse(v["productionAllowed"])
        self.assertEqual(404,self.request("POST","/internal/ai-test/v1/models/promote",
                                         {"activateProduction":True})[0])
        self.assertEqual(200,self.request("POST","/internal/ai-test/v1/shadow-training",train())[0])
        wrong_bench=bench()
        wrong_bench["samples"][0]["source_ref"]="test:s1"
        status,_,v=self.request("POST","/internal/ai-test/v1/shadow-benchmarks",wrong_bench)
        self.assertEqual(400,status)
        self.assertEqual("REJECTED",v["outcome"])
        self.assertEqual(403,self.request("POST","/internal/ai-test/v1/shadow-benchmarks",
                                         bench(),headers={"Authorization":"Bearer fake"})[0])


    def test_real_provenance_http_retirement_blocks_benchmark(self):
        from tests.ai.test_shadow_training import sample_manifest,train,bench
        from tests.ai.test_source_provenance import claim,retiring
        dataset=sample_manifest()
        for source in dataset["sources"]:
            status,_,value=self.request("POST","/internal/ai-test/v1/source-claims",claim(source))
            self.assertEqual(200,status,value)
            self.assertFalse(value["data"]["rights_verified"])
        self.assertEqual(200,self.request("POST","/internal/ai-test/v1/datasets",dataset)[0])
        self.assertEqual(200,self.request("POST","/internal/ai-test/v1/shadow-training",train())[0])
        status,_,value=self.request("POST","/internal/ai-test/v1/source-retire",retiring("test:s3",request="test:retire-s3"))
        self.assertEqual(200,status)
        self.assertTrue(value["data"]["training_blocked"])
        status,_,value=self.request("POST","/internal/ai-test/v1/shadow-benchmarks",bench())
        self.assertEqual(400,status);self.assertEqual("REJECTED",value["outcome"])
        status,_,value=self.request("GET","/internal/ai-test/v1/inventory?tenant=test:team")
        self.assertEqual(200,status)
        self.assertEqual(1,value["data"]["source_provenance"]["retired_test_source_count"])
        self.assertFalse(value["data"]["source_provenance"]["legal_consent_verified"])
    def test_http_provenance_forged_approval_and_changed_replay_denied(self):
        from tests.ai.test_shadow_training import sample_manifest
        from tests.ai.test_source_provenance import claim,retiring
        row=sample_manifest()["sources"][0]
        endpoint="/internal/ai-test/v1/source-claims"
        self.assertEqual(200,self.request("POST",endpoint,claim(row))[0])
        wrong=claim(row);wrong["source"]["source_sha256"]="B"*64
        self.assertEqual(409,self.request("POST",endpoint,wrong)[0])
        self.assertEqual(403,self.request("POST",endpoint,claim(row),
                                  headers={"Authorization":"Bearer forged"})[0])
        self.assertEqual(404,self.request("POST","/internal/ai-test/v1/source-approve",
                                           {"approved":True})[0])
        bad=retiring();bad["rights_verified"]=True
        self.assertEqual(400,self.request("POST","/internal/ai-test/v1/source-retire",bad)[0])

    def cycle_fixture(self):
        from tests.ai.test_shadow_training import sample_manifest,train,bench
        from tests.ai.test_source_provenance import claim
        base="/internal/ai-test/v1"
        for source in sample_manifest()["sources"]:
            status,_,value=self.request("POST",base+"/source-claims",claim(source))
            self.assertEqual(200,status,value)
        status,_,v=self.request("GET",base+"/inventory?tenant=test:team")
        self.assertEqual(200,status,v)
        head=v["data"]["source_provenance"]
        training=train();training.pop("dataset_ref")
        benchmark=bench();benchmark.pop("training_ref")
        return {"tenant":"test:team","cycle_ref":"test:http-cycle","request_ref":"test:http-cycle-once",
            "dataset_build":{"tenant":"test:team","purpose_ref":"test:research","category_ref":"test:synthetic",
                "policy_ref":"test:fixture-policy","policy_revision":1,
                "expected_provenance_seq":head["latest_event_seq"],"expected_provenance_sha256":head["latest_event_sha256"],
                "source_refs":["test:s1","test:s2","test:s3"]},"training":training,"benchmark":benchmark}

    def test_http_atomic_cycle_and_exact_inventory_replay(self):
        command=self.cycle_fixture()
        base="/internal/ai-test/v1"
        for expected in ("SYNTHETIC_CYCLE_COMPLETED","REPLAY_SYNTHETIC_CYCLE"):
            status,headers,value=self.request("POST",base+"/training-cycles",command)
            self.assertEqual(200,status,value)
            self.assertEqual(expected,value["data"]["status"])
            self.assertEqual("no-store",headers["Cache-Control"])
            for key in ("adminAuthenticated","operatorAuthorized","trainingAllowed","inferenceSupported","stageAllowed","productionAllowed"):
                self.assertFalse(value[key])
            status,_,inventory=self.request("GET",base+"/inventory?tenant=test:team")
            self.assertEqual(200,status,inventory)
            data=inventory["data"]
            self.assertEqual(1,len(data["training_cycles"]))
            self.assertEqual({k:v for k,v in value["data"].items() if k!="status"},data["training_cycles"][0])
            self.assertEqual(("9","0"),(data["training_cycles"][0]["baseline_mse"],data["training_cycles"][0]["shadow_mse"]))
            self.assertEqual([1,1,1,1],[len(data[k]) for k in ("datasets","model_versions","training_runs","shadow_benchmarks")])
        status,_,other=self.request("GET",base+"/inventory?tenant=test:other")
        self.assertEqual(200,status)
        self.assertEqual([],other["data"]["training_cycles"])

    def test_http_cycle_rejects_leak_stale_head_and_authority_without_partial_state(self):
        command=self.cycle_fixture()
        base="/internal/ai-test/v1"
        import copy
        bad=copy.deepcopy(command);bad["benchmark"]["samples"][0]["source_ref"]="test:s1"
        stale=copy.deepcopy(command);stale["dataset_build"]["expected_provenance_sha256"]="B"*64
        forged=dict(command,production_allowed=True)
        for body in (bad,stale,forged):
            status,_,v=self.request("POST",base+"/training-cycles",body)
            self.assertEqual(400,status,v)
            self.assertFalse(v["productionAllowed"])
        self.assertEqual(403,self.request("POST",base+"/training-cycles",command,headers={"Authorization":"Bearer forged"})[0])
        self.assertEqual(403,self.request("POST",base+"/training-cycles",command,headers={"Origin":"https://evil.example"})[0])
        self.assertEqual(404,self.request("POST",base+"/training-cycles?tenant=test:other",command)[0])
        status,_,v=self.request("GET",base+"/inventory?tenant=test:team")
        self.assertEqual(200,status,v)
        for key in ("training_cycles","datasets","model_versions","training_runs","shadow_benchmarks"):
            self.assertEqual([],v["data"][key])
        self.assertEqual(400,self.request("GET",base+"/inventory?malformed")[0])

    def plan_fixture(self):
        command=self.cycle_fixture()
        return {"tenant":"test:team","plan_ref":"test:http-plan","request_ref":"test:plan-config",
                "expected_revision":0,"enabled":True,"purpose_ref":"test:research",
                "category_ref":"test:synthetic","model_ref":"test:plan-model",
                "source_refs":command["dataset_build"]["source_refs"],
                "training_samples":command["training"]["samples"],
                "evaluation_samples":command["benchmark"]["samples"]}

    def test_http_learning_plan_version_tick_disable_and_replay(self):
        base="/internal/ai-test/v1"
        command=self.plan_fixture()
        for expected in ("RECORDED_TEST_PLAN","REPLAY_TEST_PLAN"):
            code,headers,v=self.request("POST",base+"/learning-plans",command)
            self.assertEqual(200,code,v)
            self.assertEqual("no-store",headers["Cache-Control"])
            self.assertEqual(expected,v["data"]["status"])
            self.assertEqual(1,v["data"]["revision"])
            self.assertFalse(v["trainingAllowed"])
        tick={"tenant":"test:team","plan_ref":"test:http-plan","expected_revision":1}
        for expected in ("FIXTURE_CYCLE_COMPLETED","NO_NEW_FIXTURE_WORK"):
            code,_,v=self.request("POST",base+"/learning-plan-ticks",tick)
            self.assertEqual(200,code,v)
            self.assertEqual(expected,v["data"]["status"])
            self.assertFalse(v["data"]["cycle"]["candidate_approved"])
        code,_,v=self.request("POST",base+"/learning-plans",dict(command,
            request_ref="test:stop-plan",expected_revision=1,enabled=False))
        self.assertEqual(200,code,v);self.assertEqual(2,v["data"]["revision"])
        for revision in (1,2):
            code,_,v=self.request("POST",base+"/learning-plan-ticks",dict(tick,expected_revision=revision))
            self.assertEqual(400,code,v)
        code,_,v=self.request("GET",base+"/inventory?tenant=test:team")
        self.assertEqual(200,code,v)
        self.assertEqual(1,len(v["data"]["training_cycles"]))
        self.assertEqual(2,v["data"]["learning_plans"][0]["revision"])
        self.assertFalse(v["data"]["learning_plans"][0]["enabled_for_fixture_tick"])

    def test_http_plan_rejects_authority_stale_scope_and_retired_source(self):
        from tests.ai.test_source_provenance import retiring
        base="/internal/ai-test/v1"
        command=self.plan_fixture()
        tick={"tenant":"test:team","plan_ref":"test:http-plan","expected_revision":1}
        for endpoint,payload in (("/learning-plans",command),("/learning-plan-ticks",tick)):
            self.assertEqual(403,self.request("POST",base+endpoint,payload,headers={"Authorization":"Bearer forged"})[0])
            self.assertEqual(403,self.request("POST",base+endpoint,payload,headers={"Origin":"https://evil.example"})[0])
            self.assertEqual(400,self.request("POST",base+endpoint,dict(payload,production_allowed=True))[0])
            self.assertEqual(404,self.request("POST",base+endpoint+"?tenant=test:other",payload)[0])
        self.assertEqual(200,self.request("POST",base+"/learning-plans",command)[0])
        self.assertEqual(400,self.request("POST",base+"/learning-plan-ticks",dict(tick,tenant="test:other"))[0])
        self.assertEqual(200,self.request("POST",base+"/source-retire",retiring("test:s3",request="test:plan-retire"))[0])
        self.assertEqual(400,self.request("POST",base+"/learning-plan-ticks",tick)[0])
        code,_,v=self.request("GET",base+"/inventory?tenant=test:team")
        self.assertEqual(200,code,v)
        self.assertEqual([],v["data"]["training_cycles"])
        self.assertEqual([],v["data"]["model_versions"])


    def test_http_candidate_review_packet_persists_exact_lineage_and_unresolved_evidence(self):
        base="/internal/ai-test/v1"
        self.assertEqual(200,self.request("POST",base+"/training-cycles",self.cycle_fixture())[0])
        command={"tenant":"test:team","packet_ref":"test:http-review-packet",
                 "request_ref":"test:http-review-request","cycle_ref":"test:http-cycle"}
        first_data=None
        for expected in ("SYNTHETIC_REVIEW_PACKET_PREPARED","REPLAY_SYNTHETIC_REVIEW_PACKET"):
            code,headers,value=self.request("POST",base+"/candidate-review-packets",command)
            self.assertEqual(200,code,value)
            self.assertEqual("no-store",headers["Cache-Control"])
            packet=value["data"]
            self.assertEqual(expected,packet["status"])
            self.assertEqual("TRN-TECH-309",packet["contract"])
            self.assertEqual("SYNTHETIC_SHADOW_ONLY",packet["candidate"]["kind"])
            self.assertEqual("test:http-cycle",packet["lineage"]["cycle_ref"])
            self.assertEqual("NOT_RECORDED",packet["human_review_state"])
            self.assertEqual(5,len(packet["required_human_evidence"]))
            self.assertFalse(packet["candidate_approved"])
            self.assertFalse(packet["clinical_evaluation"])
            self.assertFalse(packet["production_allowed"])
            self.assertFalse(value["adminAuthenticated"])
            self.assertFalse(value["operatorAuthorized"])
            self.assertFalse(value["productionAllowed"])
            if first_data is None:
                first_data={k:v for k,v in packet.items() if k!="status"}
            else:
                self.assertEqual(first_data,{k:v for k,v in packet.items() if k!="status"})
        code,_,inventory=self.request("GET",base+"/inventory?tenant=test:team")
        self.assertEqual(200,code,inventory)
        saved=inventory["data"]["candidate_review_packets"]
        self.assertEqual(1,len(saved))
        self.assertEqual(first_data,{k:v for k,v in saved[0].items() if k!="status"})
        self.assertEqual("SYNTHETIC_REVIEW_PACKET_ONLY",saved[0]["status"])

    def test_http_candidate_review_packet_denies_fake_authority_and_packet_ref_reuse(self):
        base="/internal/ai-test/v1"
        self.assertEqual(200,self.request("POST",base+"/training-cycles",self.cycle_fixture())[0])
        packet={"tenant":"test:team","packet_ref":"test:http-review-packet",
                "request_ref":"test:http-review-request","cycle_ref":"test:http-cycle"}
        forged=dict(packet,candidate_approved=True)
        self.assertEqual(400,self.request("POST",base+"/candidate-review-packets",forged)[0])
        self.assertEqual(403,self.request("POST",base+"/candidate-review-packets",packet,
                                          headers={"Authorization":"Bearer forged"})[0])
        self.assertEqual(200,self.request("POST",base+"/candidate-review-packets",packet)[0])
        conflict=dict(packet,request_ref="test:http-other-request")
        self.assertEqual(409,self.request("POST",base+"/candidate-review-packets",conflict)[0])
        self.assertEqual(404,self.request("POST",base+"/candidate-review-packets/approve",packet)[0])
        _,_,inventory=self.request("GET",base+"/inventory?tenant=test:team")
        self.assertEqual(1,len(inventory["data"]["candidate_review_packets"]))
        self.assertFalse(inventory["data"]["candidate_review_packets"][0]["candidate_approved"])
        self.assertFalse(inventory["data"]["candidate_review_packets"][0]["production_allowed"])


    def test_http_candidate_review_claims_are_ordered_unverified_and_replayable(self):
        base="/internal/ai-test/v1"
        self.assertEqual(200,self.request("POST",base+"/training-cycles",self.cycle_fixture())[0])
        packet={"tenant":"test:team","packet_ref":"test:http-review-packet",
                "request_ref":"test:http-review-request","cycle_ref":"test:http-cycle"}
        self.assertEqual(200,self.request("POST",base+"/candidate-review-packets",packet)[0])
        joint={"tenant":"test:team","packet_ref":packet["packet_ref"],
               "request_ref":"test:http-joint-claim","expected_revision":0,
               "stage":"JOINT_COMMITTEE","payload":{
                   "medical_actor_ref":"test:claimed-doctor",
                   "technical_actor_ref":"test:claimed-engineer",
                   "evidence_packet_ref":"test:unverified-joint"}}
        for expected in ("UNVERIFIED_CLAIM_RECORDED","REPLAY_UNVERIFIED_REVIEW_CLAIM"):
            code,_,value=self.request("POST",base+"/candidate-review-evidence",joint)
            self.assertEqual(200,code,value)
            self.assertEqual(expected,value["data"]["status"])
            evidence=value["data"]["review_evidence"]
            self.assertEqual(1,evidence["stage_count"])
            self.assertEqual("UNVERIFIED_JOINT_PACKET_RECORDED",evidence["state"])
            self.assertFalse(evidence["joint_committee_verified"])
            self.assertFalse(evidence["candidate_approved"])
            self.assertFalse(evidence["production_allowed"])
        final={"tenant":"test:team","packet_ref":packet["packet_ref"],
               "request_ref":"test:http-final-claim","expected_revision":1,
               "stage":"FINAL_HUMAN","payload":{
                   "final_authority_actor_ref":"test:claimed-authority",
                   "evidence_packet_ref":"test:unverified-final"}}
        code,_,value=self.request("POST",base+"/candidate-review-evidence",final)
        self.assertEqual(200,code,value)
        evidence=value["data"]["review_evidence"]
        self.assertEqual(2,evidence["stage_count"])
        self.assertEqual("UNVERIFIED_FINAL_HUMAN_PACKET_RECORDED",evidence["state"])
        self.assertFalse(evidence["final_human_approval"])
        self.assertFalse(evidence["production_allowed"])
        _,_,inventory=self.request("GET",base+"/inventory?tenant=test:team")
        saved=inventory["data"]["candidate_review_packets"][0]["review_evidence"]
        self.assertEqual(evidence,saved)

    def test_http_candidate_review_claims_reject_shortcuts_and_forged_decisions(self):
        base="/internal/ai-test/v1"
        self.assertEqual(200,self.request("POST",base+"/training-cycles",self.cycle_fixture())[0])
        packet={"tenant":"test:team","packet_ref":"test:http-review-packet",
                "request_ref":"test:http-review-request","cycle_ref":"test:http-cycle"}
        self.assertEqual(200,self.request("POST",base+"/candidate-review-packets",packet)[0])
        final={"tenant":"test:team","packet_ref":packet["packet_ref"],
               "request_ref":"test:http-final-early","expected_revision":0,
               "stage":"FINAL_HUMAN","payload":{
                   "final_authority_actor_ref":"test:claimed-authority",
                   "evidence_packet_ref":"test:unverified-final"}}
        self.assertEqual(400,self.request("POST",base+"/candidate-review-evidence",final)[0])
        joint={"tenant":"test:team","packet_ref":packet["packet_ref"],
               "request_ref":"test:http-joint-bad","expected_revision":0,
               "stage":"JOINT_COMMITTEE","payload":{
                   "medical_actor_ref":"test:claimed-doctor",
                   "technical_actor_ref":"test:claimed-doctor",
                   "evidence_packet_ref":"test:unverified-joint"}}
        code,_,value=self.request("POST",base+"/candidate-review-evidence",joint)
        self.assertEqual(409,code,value)
        self.assertEqual("CLAIMED_REVIEW_ACTOR_CONFLICT",value["data"]["reason"])
        self.assertEqual(400,self.request("POST",base+"/candidate-review-evidence",
                                          dict(joint,production_allowed=True))[0])
        self.assertEqual(403,self.request("POST",base+"/candidate-review-evidence",joint,
                                          headers={"Authorization":"Bearer forged"})[0])
        _,_,inventory=self.request("GET",base+"/inventory?tenant=test:team")
        evidence=inventory["data"]["candidate_review_packets"][0]["review_evidence"]
        self.assertEqual(0,evidence["stage_count"])
        self.assertFalse(evidence["candidate_approved"])
        self.assertFalse(evidence["production_allowed"])

if __name__=="__main__":unittest.main()
