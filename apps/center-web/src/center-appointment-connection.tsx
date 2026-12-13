import {useEffect,useRef,useState,type FormEvent} from 'react';
import {defineCenterSlot,getAppointmentScopes,getCenterAppointments,getCenterSchedule,type AppointmentSlot,type CenterBooking} from './taranom-api';
type Props={pageKey:string};
type Snapshot={revision:number;slots:AppointmentSlot[];bookings:CenterBooking[]};
const faDate=(value:string)=>new Intl.DateTimeFormat('fa-IR',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Tehran'}).format(new Date(value));
const message=(e:unknown)=>e instanceof Error?e.message:'خطا در دریافت اطلاعات';
const utcInstant=(value:string)=>{
 if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value))return null;
 const date=new Date(value+':00Z');return Number.isFinite(date.getTime())&&date.toISOString().slice(0,16)===value?date.toISOString():null;
};
const slotLabel=(state:string)=>state==='Open'?'باز':state==='Booked'?'رزرو شده':'خارج از برنامه';
export function CenterAppointmentConnection({pageKey}:Props){
 const [scopes,setScopes]=useState<string[]|null>(null),[center,setCenter]=useState(''),[error,setError]=useState(''),[refresh,setRefresh]=useState(0);
 useEffect(()=>{
  const c=new AbortController();
  getAppointmentScopes(c.signal).then(result=>{
   if(c.signal.aborted)return;
   const allowed=[...new Set(result.appointmentScopes.filter(a=>a.capability==='CenterAppointmentsManage').map(a=>a.scopeRef))];
   setScopes(allowed);setCenter(current=>allowed.includes(current)?current:allowed.length===1?allowed[0]:'');
  }).catch(e=>{if(!c.signal.aborted){setScopes([]);setCenter('');setError(message(e))}});
  return()=>c.abort();
 },[refresh]);
 return <div className="live-appointments">
  {scopes===null&&<section className="figma-card live-state" role="status">در حال دریافت دسترسی‌های مرکز…</section>}
  {error&&<div role="alert" className="live-error">{error}</div>}
  {scopes?.length===0&&!error&&<section className="figma-card live-state" role="status">هیچ دسترسی فعال برای مدیریت نوبت مرکز به این حساب داده نشده است.</section>}
  {scopes&&scopes.length>1&&<label className="live-center-select">مرکز فعال<select value={center} onChange={e=>setCenter(e.target.value)}><option value="">انتخاب مرکز</option>{scopes.map(s=><option key={s} value={s}>{s}</option>)}</select></label>}
  <button type="button" onClick={()=>{setScopes(null);setCenter('');setError('');setRefresh(n=>n+1)}}>بازخوانی مجوز نوبت‌دهی</button>
  {center&&scopes?.includes(center)&&<CenterScheduleWorkspace key={center+':'+refresh} center={center} pageKey={pageKey}/>}
 </div>;
}

function CenterScheduleWorkspace({center,pageKey}:{center:string;pageKey:string}){
 const [snapshot,setSnapshot]=useState<Snapshot|null>(null),[status,setStatus]=useState<'loading'|'ready'|'saving'|'blocked'>('loading');
 const [error,setError]=useState(''),[notice,setNotice]=useState(''),[refresh,setRefresh]=useState(0);
 const [doctorRef,setDoctorRef]=useState(''),[startsAt,setStartsAt]=useState(''),[endsAt,setEndsAt]=useState('');
 const control=useRef<AbortController|null>(null),lock=useRef(false);
 function reload(clearNotice=true){control.current?.abort();lock.current=false;setSnapshot(null);setStatus('loading');setError('');if(clearNotice)setNotice('');setRefresh(n=>n+1)}
 function block(e:unknown){control.current?.abort();lock.current=false;setSnapshot(null);setStatus('blocked');setError(message(e));setNotice('')}
 useEffect(()=>{
  const c=new AbortController();control.current=c;lock.current=false;
  Promise.all([getCenterSchedule(center,c.signal),getCenterAppointments(center,c.signal)]).then(([s,a])=>{
   if(c.signal.aborted)return;
   if(s.revision!==a.revision){block(new Error('نسخه برنامه و نوبت‌ها یکسان نیست؛ بازخوانی لازم است.'));return}
   setSnapshot({revision:s.revision,slots:s.slots,bookings:a.appointments});setStatus('ready');
  }).catch(e=>{if(!c.signal.aborted)block(e)});
  return()=>c.abort();
 },[center,refresh]);
 async function createSlot(e:FormEvent){
  e.preventDefault();const c=control.current;
  if(!c||c.signal.aborted||lock.current||status!=='ready'||!snapshot)return;
  const start=utcInstant(startsAt),end=utcInstant(endsAt),doctor=doctorRef.trim();
  if(!start||!end||Date.parse(end)<=Date.parse(start)||!doctor){setError('مرجع پزشک و زمان شروع و پایان معتبر لازم است؛ پایان باید بعد از شروع باشد.');return}
  lock.current=true;setStatus('saving');setError('');setNotice('');
  try{
   await defineCenterSlot(center,{requestId:crypto.randomUUID(),expectedRevision:snapshot.revision,slotRef:'slot-'+crypto.randomUUID(),doctorRef:doctor,startsAt:start,endsAt:end},c.signal);
   if(!c.signal.aborted){setNotice('رسید ثبت ظرفیت داخلی دریافت شد.');setStartsAt('');setEndsAt('');reload(false)}
  }catch(e){if(!c.signal.aborted)block(new Error(message(e)+'؛ نتیجه را بازخوانی کنید. درخواست به‌طور خودکار تکرار نمی‌شود.'))}
  finally{if(!c.signal.aborted)lock.current=false}
 }
 const showSchedule=['schedule','schedule-overview','dashboard'].includes(pageKey);
 return <>
  <div className="live-ref">مرجع مرکز: <bdi>{center}</bdi>{snapshot&&<> · نسخهٔ برنامه {snapshot.revision.toLocaleString('fa-IR')}</>}</div>
  {error&&<div className="live-error" role="alert">{error}</div>}
  {notice&&<p role="status">{notice}</p>}
  {status==='loading'&&<p role="status">در حال دریافت برنامه و نوبت‌ها…</p>}
  <button type="button" onClick={()=>reload()} disabled={status==='saving'}>بازخوانی برنامه مرکز</button>
  {snapshot&&<>
   <div className="figma-stat-grid live-summary">{[['نوبت‌های ثبت‌شده',snapshot.bookings.length],['ظرفیت‌های برنامه',snapshot.slots.length],['لغوشده توسط بیمار',snapshot.bookings.filter(x=>x.state==='CancelledByMember').length]].map(x=><article key={x[0]}><small>{x[0]}</small><strong>{Number(x[1]).toLocaleString('fa-IR')}</strong></article>)}</div>
   <section className="figma-card"><header><div><small>فهرست زنده</small><h2>{pageKey==='reception'?'نوبت‌های قابل مشاهده برای مرکز':'مراجعات و نوبت‌ها'}</h2></div></header>
   {snapshot.bookings.length?<div className="figma-table-wrap"><table><thead><tr><th>زمان تهران</th><th>مرجع نوبت</th><th>مرجع عضو</th><th>وضعیت</th></tr></thead><tbody>{snapshot.bookings.map(b=><tr key={b.bookingRef}><td>{faDate(b.startsAt)}</td><td><bdi>{b.bookingRef}</bdi></td><td><bdi>{b.memberRef}</bdi></td><td>{b.state==='CancelledByMember'?'لغوشده توسط بیمار':'رزرو شده'}</td></tr>)}</tbody></table></div>:<p className="live-state">برای این مرکز نوبتی ثبت نشده است.</p>}
   </section>
   {showSchedule&&<section className="figma-card"><header><div><small>تنظیم برنامه داخلی</small><h2>تعریف ظرفیت نوبت</h2></div></header>
   <form className="live-slot-form" onSubmit={createSlot}><label>مرجع پزشک در سامانه<input required maxLength={256} value={doctorRef} disabled={status!=='ready'} onChange={e=>setDoctorRef(e.target.value)}/></label>
   <label>زمان شروع (UTC)<input required type="datetime-local" value={startsAt} disabled={status!=='ready'} onChange={e=>setStartsAt(e.target.value)}/></label>
   <label>زمان پایان (UTC)<input required type="datetime-local" value={endsAt} disabled={status!=='ready'} onChange={e=>setEndsAt(e.target.value)}/></label>
   <button type="submit" disabled={status!=='ready'}>{status==='saving'?'در حال ثبت…':'ثبت ظرفیت'}</button></form>
   <p className="live-hint">زمان ورود به‌صورت UTC و زمان نمایش فهرست به وقت تهران است. مدت نوبت از زمان شروع و پایان انتخابی شما تعیین می‌شود. ثبت ظرفیت داخلی به معنی تأیید صلاحیت پزشک، انتشار مرکز یا امکان رزرو بیمار نیست.</p>
   {snapshot.slots.length>0&&<div className="figma-table-wrap"><table><thead><tr><th>شروع به وقت تهران</th><th>پایان به وقت تهران</th><th>مرجع پزشک</th><th>مرجع ظرفیت</th><th>وضعیت</th></tr></thead><tbody>{snapshot.slots.map(s=><tr key={s.slotRef}><td>{faDate(s.startsAt)}</td><td>{faDate(s.endsAt)}</td><td><bdi>{s.doctorRef}</bdi></td><td><bdi>{s.slotRef}</bdi></td><td>{slotLabel(s.state)}</td></tr>)}</tbody></table></div>}
   </section>}
  </>}
 </>;
}
