import {useEffect,useState} from 'react';

type Row = Record<string,unknown>;
type Inventory = {tenant:string;datasets:Row[];model_versions:Row[];evaluations:Row[];
  training_runs:Row[];shadow_benchmarks:Row[];training_cycles:Row[];source_provenance:Row;
  stage_admission:'DENIED';production_allowed:false;training_allowed:false;real_data_eligible:false};
type Envelope = {contract:'TRN-TECH-142';outcome:string;syntheticOnly:true;
  adminAuthenticated:false;operatorAuthorized:false;trainingAllowed:false;
  inferenceSupported:false;stageAllowed:false;productionAllowed:false;data:unknown};
const ref=/^test:[A-Za-z0-9_:-]{1,123}$/;
const digest='A'.repeat(64);
const isRef=(v:unknown):v is string=>typeof v==='string'&&ref.test(v);
const isDigest=(v:unknown)=>typeof v==='string'&&/^[A-F0-9]{64}$/.test(v);
const metric=(v:unknown)=>typeof v==='string'&&/^[0-9]+(?:\.[0-9]+)?$/.test(v)&&v.length<=128;
const object=(v:unknown):v is Row=>!!v&&typeof v==='object'&&!Array.isArray(v);
const count=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
function cycleRow(y:unknown,tenant:string):y is Row {
 return object(y)&&Object.keys(y).length===22&&y.contract==='TRN-TECH-305'&&y.tenant===tenant&&
  ['cycle_ref','dataset_ref','training_ref','model_ref','model_version_ref','benchmark_ref'].every(k=>isRef(y[k]))&&
  /^test:built-[A-F0-9]{64}$/.test(String(y.dataset_ref))&&
  ['request_sha256','manifest_sha256','dataset_build_receipt_sha256','artifact_sha256','benchmark_evidence_sha256'].every(k=>isDigest(y[k]))&&
  ['baseline_mse','shadow_mse','baseline_mae','shadow_mae'].every(k=>metric(y[k]))&&
  y.synthetic_shadow_candidate_created===true&&y.candidate_approved===false&&y.winner_selected===false&&
  y.clinical_evaluation===false&&y.production_allowed===false;
}
function provenanceRow(y:unknown,tenant:string):y is Row {
 return object(y)&&y.tenant===tenant&&y.status==='UNVERIFIED_SYNTHETIC_CLAIMS_ONLY'&&
  count(y.recorded_test_source_count)&&count(y.retired_test_source_count)&&
  y.retired_test_source_count<=y.recorded_test_source_count&&count(y.latest_event_seq)&&
  y.latest_event_seq===y.recorded_test_source_count+y.retired_test_source_count&&isDigest(y.latest_event_sha256)&&
  (y.latest_event_seq===0)===(y.latest_event_sha256==='0'.repeat(64))&&
  y.legal_consent_verified===false&&y.real_data_eligible===false&&y.production_allowed===false;
}
function fixtureSources(){
 const source=(part:'TRAINING'|'INDEPENDENT_EVALUATION')=>({
  source_ref:part==='TRAINING'?'test:qa-source-train':'test:qa-source-eval',
  subject_ref:part==='TRAINING'?'test:qa-subject-train':'test:qa-subject-eval',
  partition:part,source_sha256:digest,claimed_consent_ref:'test:unverified-consent',
  claimed_rights_review_ref:'test:unverified-rights'
 });
 return [source('TRAINING'),{...source('TRAINING'),source_ref:'test:qa-source-train2',
  subject_ref:'test:qa-subject-train2'},source('INDEPENDENT_EVALUATION')];
}
const trainingSamples=()=>[{source_ref:'test:qa-source-train',feature:'0',observed:'1'},
 {source_ref:'test:qa-source-train2',feature:'1',observed:'3'}];
const evaluationSamples=()=>[{source_ref:'test:qa-source-eval',feature:'2',observed:'5'}];
function envelope(value:unknown):value is Envelope {
 if(!value||typeof value!=='object'||Array.isArray(value))return false;
 const x=value as Partial<Envelope>;
 return x.contract==='TRN-TECH-142'&&x.syntheticOnly===true&&
  x.adminAuthenticated===false&&x.operatorAuthorized===false&&
  x.trainingAllowed===false&&x.inferenceSupported===false&&
  x.stageAllowed===false&&x.productionAllowed===false&&
  typeof x.outcome==='string';
}
function validInventory(raw:unknown,tenant:string):raw is Inventory {
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return false;
 const x=raw as Partial<Inventory>;
 if(x.tenant!==tenant||x.stage_admission!=='DENIED'||
  x.production_allowed!==false||x.training_allowed!==false||
  x.real_data_eligible!==false||!Array.isArray(x.datasets)||
  !Array.isArray(x.model_versions)||!Array.isArray(x.evaluations)||
  !Array.isArray(x.training_runs)||!Array.isArray(x.shadow_benchmarks)||
  !Array.isArray(x.training_cycles)||!provenanceRow(x.source_provenance,tenant))return false;
 return x.datasets.every(y=>y&&y.status==='UNVERIFIED_SYNTHETIC'&&
   typeof y.version_ref==='string'&&ref.test(y.version_ref))&&
  x.model_versions.every(y=>y&&y.status==='UNVERIFIED_OFFLINE'&&
   y.inference_supported===false&&typeof y.model_ref==='string')&&
  x.evaluations.every(y=>y&&y.status==='SYNTHETIC_DIAGNOSTIC_ONLY'&&
   typeof y.evaluation_ref==='string')&&
  x.training_runs.every(y=>y&&y.status==='SYNTHETIC_SHADOW_ONLY'&&
   y.candidate_approved===false&&typeof y.training_ref==='string'&&
   typeof y.artifact_sha256==='string'&&/^[A-F0-9]{64}$/.test(y.artifact_sha256))&&
  x.shadow_benchmarks.every(y=>y&&y.status==='SYNTHETIC_DIAGNOSTICS_ONLY'&&
   y.winner_selected===false&&typeof y.benchmark_ref==='string'&&
   typeof y.baseline_mse==='string'&&typeof y.shadow_mse==='string'&&
   typeof y.baseline_mae==='string'&&typeof y.shadow_mae==='string')&&
  new Set(x.training_cycles.map(y=>object(y)?y.cycle_ref:null)).size===x.training_cycles.length&&
  x.training_cycles.every(y=>cycleRow(y,tenant)&&
   x.datasets!.some(d=>d.version_ref===y.dataset_ref&&d.manifest_sha256===y.manifest_sha256)&&
   x.model_versions!.some(m=>m.model_ref===y.model_ref&&m.version_ref===y.model_version_ref&&m.dataset_ref===y.dataset_ref&&m.artifact_sha256===y.artifact_sha256)&&
   x.training_runs!.some(t=>t.training_ref===y.training_ref&&t.model_ref===y.model_ref&&t.version_ref===y.model_version_ref&&t.artifact_sha256===y.artifact_sha256)&&
   x.shadow_benchmarks!.some(b=>b.benchmark_ref===y.benchmark_ref&&b.training_ref===y.training_ref&&
    ['baseline_mse','shadow_mse','baseline_mae','shadow_mae'].every(k=>b[k]===y[k])));
}
const base='/internal/ai-test/v1';
export function OfflineAiQaApp(){
 const [tenant,setTenant]=useState('test:qa-tenant');
 const [dataset,setDataset]=useState('test:qa-dataset-v1');
 const [model,setModel]=useState('test:qa-model');
 const [version,setVersion]=useState('test:qa-model-v1');
 const [evaluation,setEvaluation]=useState('test:qa-evaluation-v1');
 const [predicted,setPredicted]=useState('1.5');
 const [rows,setRows]=useState<Inventory|null>(null);
 const [feedback,setFeedback]=useState('هنوز داده‌ای از Backend خوانده نشده است.');
 const [busy,setBusy]=useState(false);
 const trainingRef='test:train-'+version.slice(5);
 const cycleRef='test:cycle-'+version.slice(5);
 const cycleRequest='test:cycle-request-'+version.slice(5);
 const cycleTraining='test:cycle-train-'+version.slice(5);
 const cycleVersion='test:cycle-model-'+version.slice(5);
 const cycleFit='test:cycle-fit-'+version.slice(5);
 const cycleBench='test:cycle-bench-'+version.slice(5);
 const cycleBenchRequest='test:cycle-eval-'+version.slice(5);
 const cycleAcceptable=[tenant,model,version,cycleRef,cycleRequest,cycleTraining,cycleVersion,cycleFit,cycleBench,cycleBenchRequest].every(isRef);
 const shadowVersion='test:shadow-'+version.slice(5);
 const benchmarkRef='test:bench-'+evaluation.slice(5);
 const acceptable=[tenant,dataset,model,version,evaluation,trainingRef,shadowVersion,benchmarkRef]
  .every(x=>ref.test(x));
 async function call(path:string,body?:unknown){
  const response=await fetch(base+path,{
   method:body?'POST':'GET',credentials:'omit',cache:'no-store',
   ...(body?{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})
  });
  const value:unknown=await response.json();
  if(!envelope(value))throw Error('UNVERIFIED_AUTHORITY');
  if(!response.ok)throw Error(value.outcome);
  if(value.outcome!==(body?'RECORDED_SYNTHETIC_ONLY':'INVENTORY_READ'))throw Error('UNVERIFIED_OUTCOME');
  return value.data;
 }
 async function read(){
  if(!ref.test(tenant)||busy)return;
  setBusy(true);setRows(null);
  try{
   const value=await call('/inventory?tenant='+encodeURIComponent(tenant));
   if(!validInventory(value,tenant))throw Error('UNVERIFIED_INVENTORY');
   setRows(value);
   setFeedback('اطلاعات نسخه‌دار آزمایشی از SQLite خوانده شد؛ هیچ مدل فعالی وجود ندارد.');
  }catch{setFeedback('اتصال یا داده نامعتبر است؛ هیچ اطلاعاتی تأیید نشد.');}
  finally{setBusy(false);}
 }
 useEffect(()=>{void read();/* initial read is test-only, not a login */},[]);
 async function registerFixtures(){
  if(!isRef(tenant)||busy)return;
  setBusy(true);setRows(null);
  try{
   for(const source of fixtureSources()){
    const receipt=await call('/source-claims',{tenant,request_ref:'test:claim-'+source.source_ref.slice(5),source});
    if(!object(receipt)||!['UNVERIFIED_CLAIM_RECORDED','REPLAY_UNVERIFIED_CLAIM'].includes(String(receipt.status))||
     receipt.source_ref!==source.source_ref||receipt.source_retired!==false||receipt.rights_verified!==false||receipt.production_allowed!==false)
     throw Error('UNVERIFIED_SOURCE_RECEIPT');
   }
   const data=await call('/inventory?tenant='+encodeURIComponent(tenant));
   if(!validInventory(data,tenant))throw Error('UNVERIFIED_INVENTORY');
   setRows(data);setFeedback('سه منبع ساختگی ثبت یا بازخوانی شدند؛ رضایت و حقوق داده تأیید نشده است.');
  }catch{setFeedback('ثبت منابع کامل تأیید نشد؛ ممکن است بخشی ثبت شده باشد. بازخوانی کنید.');}
  finally{setBusy(false);}
 }
 async function runCycle(){
  if(!cycleAcceptable||busy||!rows||rows.tenant!==tenant||
   !count(rows.source_provenance.latest_event_seq)||rows.source_provenance.latest_event_seq<1)return;
  const head=rows.source_provenance;
  setBusy(true);setRows(null);
  const command={tenant,cycle_ref:cycleRef,request_ref:cycleRequest,
   dataset_build:{tenant,purpose_ref:'test:research',category_ref:'test:metadata',policy_ref:'test:qa-fixture-policy',
    policy_revision:1,expected_provenance_seq:head.latest_event_seq,expected_provenance_sha256:head.latest_event_sha256,
    source_refs:fixtureSources().map(x=>x.source_ref)},
   training:{tenant,training_ref:cycleTraining,model_ref:model,version_ref:cycleVersion,request_ref:cycleFit,samples:trainingSamples()},
   benchmark:{tenant,benchmark_ref:cycleBench,request_ref:cycleBenchRequest,samples:evaluationSamples()}};
  try{
   const receipt=await call('/training-cycles',command);
   if(!object(receipt)||!['SYNTHETIC_CYCLE_COMPLETED','REPLAY_SYNTHETIC_CYCLE'].includes(String(receipt.status)))throw Error('UNVERIFIED_CYCLE_RECEIPT');
   const {status:receiptStatus,...evidence}=receipt;
   if(!cycleRow(evidence,tenant)||evidence.cycle_ref!==cycleRef||evidence.model_ref!==model||
    evidence.training_ref!==cycleTraining||evidence.model_version_ref!==cycleVersion||evidence.benchmark_ref!==cycleBench)
    throw Error('UNVERIFIED_CYCLE_RECEIPT');
   const data=await call('/inventory?tenant='+encodeURIComponent(tenant));
   if(!validInventory(data,tenant))throw Error('UNVERIFIED_INVENTORY');
   const stored=data.training_cycles.find(x=>x.cycle_ref===cycleRef);
   if(!stored||Object.keys(evidence).some(k=>evidence[k]!==stored[k]))throw Error('CYCLE_RECEIPT_NOT_CONFIRMED');
   setRows(data);setFeedback(receiptStatus==='REPLAY_SYNTHETIC_CYCLE'?'چرخه قبلی بدون ایجاد نسخه تکراری بازخوانی شد.':'چرخه آزمایشی کامل ثبت و از رجیستری بازخوانی شد.');
  }catch{setFeedback('نتیجه چرخه تأیید نشد؛ ابتدا رجیستری را بازخوانی کنید. اجرای مجدد خودکار انجام نمی‌شود.');}
  finally{setBusy(false);}
 }
 async function submit(kind:'dataset'|'model'|'eval'|'train'|'benchmark'){
  if(!acceptable||busy||!Number.isFinite(Number(predicted)))return;
  setBusy(true);setRows(null);
  const common={tenant,request_ref:kind==='dataset'?'test:freeze-'+dataset.slice(5):
    kind==='model'?'test:register-'+version.slice(5):
    kind==='eval'?'test:evaluate-'+evaluation.slice(5):
    kind==='train'?'test:fit-'+version.slice(5):
    'test:benchreq-'+evaluation.slice(5)};
  const body=kind==='dataset'?{...common,version_ref:dataset,purpose_ref:'test:research',
    category_ref:'test:metadata',sources:fixtureSources()}:
   kind==='model'?{...common,model_ref:model,version_ref:version,
    dataset_ref:dataset,adapter_ref:'test:unimplemented-adapter',artifact_sha256:digest}:
   kind==='train'?{...common,training_ref:trainingRef,
    model_ref:model,version_ref:shadowVersion,dataset_ref:dataset,
    samples:trainingSamples()}:
   kind==='benchmark'?{...common,benchmark_ref:benchmarkRef,training_ref:trainingRef,
    samples:evaluationSamples()}:
    {...common,evaluation_ref:evaluation,model_ref:model,version_ref:version,
     dataset_ref:dataset,samples:[{source_ref:'test:qa-source-eval',
       observed:'2.0',predicted:predicted.trim()}]};
  try{
   await call(kind==='dataset'?'/datasets':kind==='model'?'/models':
    kind==='train'?'/shadow-training':
    kind==='benchmark'?'/shadow-benchmarks':'/evaluations',body);
   const data=await call('/inventory?tenant='+encodeURIComponent(tenant));
   if(!validInventory(data,tenant))throw Error('BAD_RESULT');
   setRows(data);
   setFeedback('شاهد فنی ساختگی ثبت شد. آموزش فقط Shadow و با اعداد ساختگی است؛ استنتاج و ارتقای عملیاتی ممنوع‌اند.');
  }catch{setFeedback('درخواست رد شد یا شواهد قابل تأیید نیستند.');}
  finally{setBusy(false);}
 }
 return <>
  <a href="#ai-content" className="skip">پرش به محتوا</a>
  <header><p>ترنم | فضای آزمایش داخلی AI</p><h1>مدیریت آزمایشی Dataset و نسخه مدل</h1>
   <p>SQLite واقعی در Backend محلی؛ آموزش Shadow فقط با داده ساختگی، بدون احراز هویت ادمین، داده سلامت یا استنتاج عملیاتی.</p></header>
  <main id="ai-content">
   <section className="notice" role="note"><strong>Production / Stage: DENIED</strong>
    <p>این صفحه فقط با مراجع test: کار می‌کند. ثبت نسخه هرگز به معنی تأیید مدل نیست.</p></section>
   <section className="panel">
    <h2>مشخصات نسخه‌های آزمایشی</h2>
    <div className="input-grid">
     <label>محدوده تست<input disabled={busy} aria-label="محدوده تست" value={tenant} onChange={e=>{setTenant(e.target.value);setRows(null);}}/></label>
     <label>نسخه Dataset<input disabled={busy} aria-label="نسخه Dataset" value={dataset} onChange={e=>setDataset(e.target.value)}/></label>
     <label>شناسه مدل<input disabled={busy} aria-label="شناسه مدل" value={model} onChange={e=>setModel(e.target.value)}/></label>
     <label>نسخه مدل<input disabled={busy} aria-label="نسخه مدل" value={version} onChange={e=>setVersion(e.target.value)}/></label>
     <label>شناسه ارزیابی<input disabled={busy} aria-label="شناسه ارزیابی" value={evaluation} onChange={e=>setEvaluation(e.target.value)}/></label>
     <label>پیش‌بینی ساختگی<input disabled={busy} aria-label="پیش‌بینی ساختگی" value={predicted} onChange={e=>setPredicted(e.target.value)}/></label>
    </div>
    <div className="market-nav">
     <button disabled={busy||!acceptable} onClick={()=>void submit('dataset')}>ثبت Dataset ساختگی</button>
     <button disabled={busy||!acceptable} onClick={()=>void submit('model')}>ثبت نسخه مدل ساختگی</button>
     <button disabled={busy||!acceptable} onClick={()=>void submit('eval')}>ارزیابی مستقل ساختگی</button>
     <button disabled={busy||!acceptable} onClick={()=>void submit('train')}>آموزش Shadow ساختگی</button>
     <button disabled={busy||!acceptable} onClick={()=>void submit('benchmark')}>مقایسه مستقل Shadow</button>
     <button disabled={busy||!ref.test(tenant)} onClick={()=>void read()}>بازخوانی رجیستری</button>
    </div>
    <h2>چرخه کامل آزمایشی AI</h2>
    <p>منابع نمونه ثابت و غیرواقعی هستند. ثبت منابع جدا از اجرای اتمیک چرخه است. نسخه Dataset از محتوای انتخاب‌شده ساخته می‌شود، نه از کادر نسخه Dataset دستی.</p>
    <div className="market-nav">
     <button disabled={busy||!isRef(tenant)} onClick={()=>void registerFixtures()}>ثبت منابع آزمایشی چرخه</button>
     <button disabled={busy||!cycleAcceptable||!rows||rows.tenant!==tenant||Number(rows.source_provenance.latest_event_seq)<1} onClick={()=>void runCycle()}>اجرای چرخه کامل آزمایشی</button>
    </div>
    <p role="status">{feedback}</p>
   </section>
   {rows&&<section className="panel" data-testid="ai-qa-inventory">
    <h2>نسخه‌های ثبت‌شده در Backend</h2>
    <p>Dataset: {rows.datasets.length} | مدل: {rows.model_versions.length} | ارزیابی: {rows.evaluations.length} | Shadow: {rows.training_runs.length} | Benchmark: {rows.shadow_benchmarks.length}</p>
    <ul>{rows.datasets.map(x=><li key={String(x.version_ref)}>Dataset: {String(x.version_ref)} — {String(x.status)}</li>)}</ul>
    <ul>{rows.model_versions.map(x=><li key={String(x.version_ref)}>مدل: {String(x.version_ref)} — {String(x.status)}</li>)}</ul>
    <ul>{rows.evaluations.map(x=><li key={String(x.evaluation_ref)}>ارزیابی: {String(x.evaluation_ref)} — MAE {String(x.mae)} / MSE {String(x.mse)}</li>)}</ul>
    <ul>{rows.training_runs.map(x=><li key={String(x.training_ref)}>Shadow: {String(x.training_ref)} — {String(x.status)} — تأیید نشده</li>)}</ul>
    <ul>{rows.shadow_benchmarks.map(x=><li key={String(x.benchmark_ref)}>Benchmark: {String(x.benchmark_ref)} — Baseline MSE {String(x.baseline_mse)} / Shadow MSE {String(x.shadow_mse)}؛ انتخاب برنده: خیر</li>)}</ul>
    <p>منابع ثبت‌شده: {String(rows.source_provenance.recorded_test_source_count)} | بازنشسته: {String(rows.source_provenance.retired_test_source_count)} | چرخه کامل: {rows.training_cycles.length}</p>
    <ul>{rows.training_cycles.map(x=><li key={String(x.cycle_ref)} data-testid="ai-cycle-receipt">
     چرخه: <bdi>{String(x.cycle_ref)}</bdi> — Dataset: <bdi>{String(x.dataset_ref)}</bdi> — نسخه مدل: <bdi>{String(x.model_version_ref)}</bdi> — Baseline MSE {String(x.baseline_mse)} / Shadow MSE {String(x.shadow_mse)}؛ تأیید مدل: خیر
     <details><summary>شواهد نسخه و ارزیابی</summary><p>Artifact SHA-256: <bdi>{String(x.artifact_sha256)}</bdi></p><p>Dataset manifest SHA-256: <bdi>{String(x.manifest_sha256)}</bdi></p><p>Benchmark SHA-256: <bdi>{String(x.benchmark_evidence_sha256)}</bdi></p></details>
    </li>)}</ul>
    <strong>مدل عملیاتی: هیچ؛ آموزش واقعی ممنوع؛ تأیید پزشکی: انجام نشده</strong>
   </section>}
   <footer>TRN-TECH-141/142/143/144 | فقط localhost و داده ساختگی | بدون حق مدیریت Production</footer>
  </main>
 </>;
}
