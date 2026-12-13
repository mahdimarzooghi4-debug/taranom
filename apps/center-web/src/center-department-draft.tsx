import {useEffect,useRef,useState,type FormEvent} from 'react';
import {getDirectoryScopes,getDoctorDirectoryDrafts,getDepartmentDrafts,getDoctorDepartmentDrafts,saveDepartmentDraft,saveDoctorDepartmentDraft,TaranomApiError,type DepartmentDraft,type DoctorDraft,type DepartmentAffiliation} from './taranom-api';
import './center-directory-draft.css';

type Page<T>={items:T[];next:string|null};
const empty=<T,>():Page<T>=>({items:[],next:null});
function merge<T>(previous:T[],next:T[],key:(item:T)=>string){
 const keys=new Set(previous.map(key));if(next.some(item=>keys.has(key(item))))throw new Error('فهرست تکراری است؛ بازخوانی لازم است.');
 return [...previous,...next];
}
const message=(e:unknown)=>e instanceof Error?e.message:'دریافت اطلاعات ناموفق بود.';

export function CenterDepartmentDraftWorkspace(){
 const [scopes,setScopes]=useState<string[]|null>(null),[center,setCenter]=useState(''),[error,setError]=useState(''),[generation,setGeneration]=useState(0);
 useEffect(()=>{
  const c=new AbortController();setScopes(null);setCenter('');setError('');
  getDirectoryScopes(c.signal).then(result=>{
   if(c.signal.aborted)return;
   const allowed=[...new Set(result.filter(s=>s.capability==='CenterRosterManage').map(s=>s.scopeRef))];
   setScopes(allowed);setCenter(allowed.length===1?allowed[0]:'');
  }).catch(e=>{if(!c.signal.aborted)setError(message(e))});
  return()=>c.abort();
 },[generation]);
 return <div dir="rtl" className="directory-draft">
  <section className="figma-card directory-warning" role="note"><strong>ساختار اعلامی مرکز ـ تأییدنشده</strong><p>تعریف بخش و ارتباط پزشک با آن صرفاً پیش‌نویس داخلی است؛ پروانه، قرارداد، صلاحیت پزشکی، دسترسی به پرونده یا انتشار برای بیماران ایجاد نمی‌کند.</p></section>
  {error&&<p role="alert">{error}</p>}
  {scopes===null&&!error&&<p role="status">در حال بررسی مجوز مرکز…</p>}
  {scopes?.length===0&&<p>مجوز فعال برای مدیریت بخش‌ها وجود ندارد.</p>}
  {!!scopes&&scopes.length>1&&<label className="directory-field">مرکز دارای مجوز<select value={center} onChange={e=>setCenter(e.target.value)}><option value="">انتخاب مرکز</option>{scopes.map(s=><option key={s} value={s}>{s}</option>)}</select></label>}
  <button type="button" onClick={()=>{setScopes(null);setCenter('');setError('');setGeneration(x=>x+1)}}>بازخوانی مجوزها</button>
  {center&&scopes?.includes(center)&&<CenterDrafts key={center+':'+generation} center={center}/>}
 </div>;
}

function CenterDrafts({center}:{center:string}){
 const [departments,setDepartments]=useState<Page<DepartmentDraft>>(empty),[doctors,setDoctors]=useState<Page<DoctorDraft>>(empty);
 const [doctor,setDoctor]=useState(''),[edit,setEdit]=useState<DepartmentDraft|null>(null),[name,setName]=useState('');
 const [status,setStatus]=useState<'loading'|'ready'|'busy'|'blocked'>('loading'),[error,setError]=useState(''),[note,setNote]=useState(''),[refresh,setRefresh]=useState(0);
 const control=useRef<AbortController|null>(null),lock=useRef(false);
 function reload(){control.current?.abort();lock.current=false;setStatus('loading');setDepartments(empty());setDoctors(empty());setDoctor('');setEdit(null);setName('');setError('');setRefresh(n=>n+1)}
 function block(e:unknown){control.current?.abort();lock.current=false;setDepartments(empty());setDoctors(empty());setDoctor('');setEdit(null);setName('');setStatus('blocked');setError(message(e)+'؛ برای ادامه بازخوانی لازم است.')}
 useEffect(()=>{
  const c=new AbortController();control.current=c;lock.current=false;
  Promise.all([getDepartmentDrafts(center,undefined,c.signal),getDoctorDirectoryDrafts(center,undefined,c.signal)]).then(([d,p])=>{
   if(c.signal.aborted)return;setDepartments({items:d.departments,next:d.nextAfter});setDoctors({items:p.doctors,next:p.nextAfter});setStatus('ready');
  }).catch(e=>{if(!c.signal.aborted)block(e)});
  return()=>c.abort();
 },[center,refresh]);
 async function more(kind:'departments'|'doctors'){
  const c=control.current;if(!c||c.signal.aborted||lock.current||status!=='ready')return;
  const cursor=kind==='departments'?departments.next:doctors.next;if(!cursor)return;
  lock.current=true;setStatus('busy');setError('');
  try{
   if(kind==='departments'){
    const result=await getDepartmentDrafts(center,cursor,c.signal);
    if(!c.signal.aborted){const items=merge(departments.items,result.departments,x=>x.departmentRef);setDepartments({items,next:result.nextAfter})}
   }else{
    const result=await getDoctorDirectoryDrafts(center,cursor,c.signal);
    if(!c.signal.aborted){const items=merge(doctors.items,result.doctors,x=>x.doctorRef);setDoctors({items,next:result.nextAfter})}
   }
   if(!c.signal.aborted)setStatus('ready');
  }catch(e){if(!c.signal.aborted)block(e)}
  finally{if(!c.signal.aborted)lock.current=false}
 }
 async function save(e:FormEvent){
  e.preventDefault();const c=control.current;
  if(!c||c.signal.aborted||lock.current||status!=='ready'||!name.trim())return;
  const target=edit?.departmentRef??crypto.randomUUID(),command={requestId:crypto.randomUUID(),expectedRevision:edit?.revision??0,displayName:name.trim()};
  lock.current=true;setStatus('busy');setError('');setNote('');
  try{
   await saveDepartmentDraft(center,target,command,c.signal);
   if(!c.signal.aborted){setNote('رسید ثبت بخش اعلامی دریافت شد.');reload()}
  }catch(e){if(!c.signal.aborted)block(e instanceof TaranomApiError&&e.status<500?e:new Error('نتیجه ثبت نامطمئن است؛ درخواست خودکار تکرار نمی‌شود'))}
  finally{if(!c.signal.aborted)lock.current=false}
 }
 return <>
  <p>مرجع مرکز: <bdi>{center}</bdi></p>
  {error&&<p role="alert">{error}</p>}{note&&<p role="status">{note}</p>}
  {status==='loading'&&<p role="status">در حال دریافت ساختار مرکز…</p>}
  <button type="button" onClick={()=>{setNote('');reload()}}>بازخوانی ساختار مرکز</button>
  {(status==='ready'||status==='busy')&&<>
   <section className="figma-card" aria-label="بخش‌های اعلامی مرکز"><h2>بخش‌های اعلامی مرکز</h2>
    {!departments.items.length&&<p>بخشی ثبت نشده است.</p>}
    <ul>{departments.items.map(d=><li key={d.departmentRef}><strong>{d.displayName}</strong> · نسخه {d.revision} · تأییدنشده <button type="button" disabled={status!=='ready'} onClick={()=>{setEdit(d);setName(d.displayName)}}>ویرایش بخش {d.displayName}</button></li>)}</ul>
    {departments.next&&<button type="button" disabled={status!=='ready'} onClick={()=>void more('departments')}>بخش‌های بیشتر</button>}
    <form className="directory-form" onSubmit={e=>void save(e)}>
     <label className="directory-field">نام اعلامی بخش<input required maxLength={140} value={name} onChange={e=>setName(e.target.value)} disabled={status!=='ready'}/></label>
     <button type="submit" disabled={status!=='ready'||!name.trim()}>{edit?'ذخیره ویرایش بخش':'ثبت بخش جدید'}</button>
     {edit&&<button type="button" disabled={status!=='ready'} onClick={()=>{setEdit(null);setName('')}}>انصراف از ویرایش</button>}
    </form>
   </section>
   <section className="figma-card" aria-label="انتساب پزشک به بخش"><h2>انتساب پزشک به بخش</h2>
    <label className="directory-field">پزشک اعلامی<select disabled={status!=='ready'} value={doctor} onChange={e=>setDoctor(e.target.value)}><option value="">انتخاب پزشک</option>{doctors.items.map(d=><option value={d.doctorRef} key={d.doctorRef}>{d.displayName} · {d.doctorRef}</option>)}</select></label>
    {doctors.next&&<button type="button" disabled={status!=='ready'} onClick={()=>void more('doctors')}>پزشکان بیشتر</button>}
    {!doctors.items.length&&<p>ابتدا پزشک اعلامی را در پنل پزشکان تعریف کنید.</p>}
    {doctor&&status==='ready'&&<Affiliations key={doctor} center={center} doctor={doctor} departments={departments.items} onBlock={block}/>}
   </section>
  </>}
 </>;
}

function Affiliations({center,doctor,departments,onBlock}:{center:string;doctor:string;departments:DepartmentDraft[];onBlock:(e:unknown)=>void}){
 const [rows,setRows]=useState<Page<DepartmentAffiliation>|null>(null),[target,setTarget]=useState(''),[busy,setBusy]=useState(false),[note,setNote]=useState(''),[refresh,setRefresh]=useState(0);
 const control=useRef<AbortController|null>(null),lock=useRef(false);
 useEffect(()=>{
  const c=new AbortController();control.current=c;lock.current=false;setBusy(false);setRows(null);setTarget('');
  getDoctorDepartmentDrafts(center,doctor,undefined,c.signal).then(result=>{if(!c.signal.aborted)setRows({items:result.departments,next:result.nextAfter})}).catch(e=>{if(!c.signal.aborted)onBlock(e)});
  return()=>c.abort();
 },[center,doctor,refresh]);
 async function more(){
  const c=control.current;if(!c||c.signal.aborted||!rows?.next||lock.current)return;
  lock.current=true;setBusy(true);
  try{
   const result=await getDoctorDepartmentDrafts(center,doctor,rows.next,c.signal);
   if(!c.signal.aborted)setRows({items:merge(rows.items,result.departments,x=>x.departmentRef),next:result.nextAfter});
  }catch(e){if(!c.signal.aborted)onBlock(e)}
  finally{if(!c.signal.aborted){lock.current=false;setBusy(false)}}
 }
 const current=rows?.items.find(row=>row.departmentRef===target);
 const selected=departments.some(d=>d.departmentRef===target);
 const canChange=!!rows&&selected&&(!!current||rows.next===null)&&!busy;
 async function save(){
  const c=control.current;if(!c||c.signal.aborted||lock.current||!canChange)return;
  lock.current=true;setBusy(true);setNote('');
  try{
   await saveDoctorDepartmentDraft(center,doctor,target,{requestId:crypto.randomUUID(),expectedRevision:current?.revision??0,assigned:!current?.assigned},c.signal);
   if(!c.signal.aborted){setNote('رسید تغییر ارتباط دریافت شد.');setRows(null);setRefresh(n=>n+1)}
  }catch(e){if(!c.signal.aborted)onBlock(e instanceof TaranomApiError&&e.status<500?e:new Error('نتیجه ثبت نامطمئن است؛ درخواست خودکار تکرار نمی‌شود'))}
  finally{if(!c.signal.aborted){lock.current=false;setBusy(false)}}
 }
 return <>
  {note&&<p role="status">{note}</p>}
  {!rows?<p role="status">در حال دریافت ارتباط‌های اعلامی…</p>:<>
   <ul aria-label="ارتباط‌های اعلامی">{rows.items.map(row=><li key={row.departmentRef}>{departments.find(d=>d.departmentRef===row.departmentRef)?.displayName??row.departmentRef} · {row.assigned?'انتساب اعلامی':'ارتباط پایان یافته'} · نسخه {row.revision}</li>)}</ul>
   {rows.next&&<button type="button" disabled={busy} onClick={()=>void more()}>ارتباط‌های بیشتر</button>}
   <label className="directory-field">بخش برای انتساب<select disabled={busy} value={target} onChange={e=>setTarget(e.target.value)}><option value="">انتخاب بخش</option>{departments.map(d=><option key={d.departmentRef} value={d.departmentRef}>{d.displayName}</option>)}</select></label>
   {selected&&!current&&rows.next&&<p>برای ثبت ارتباط جدید ابتدا باقی فهرست ارتباط‌ها را بخوانید.</p>}
   <button type="button" disabled={!canChange} onClick={()=>void save()}>{current?.assigned?'پایان ارتباط اعلامی':'ثبت انتساب اعلامی'}</button>
  </>}
 </>;
}
