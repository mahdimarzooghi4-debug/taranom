import {useEffect,useRef,useState} from 'react';
import {getMembershipPreparation,recordMembershipPreparation,type MembershipPreparationCommand,type MembershipPreparationRead} from './taranom-api';

type View={kind:'loading'|'unknown'|'absent'|'error'|'stale'}|{kind:'ready';value:MembershipPreparationRead};

export function MembershipPreparation({profileRevision}:{profileRevision:number}){
 const [view,setView]=useState<View>({kind:'loading'}),[pending,setPending]=useState<MembershipPreparationCommand|null>(null),[busy,setBusy]=useState(false);
 const controller=useRef<AbortController|null>(null),lock=useRef(false);
 useEffect(()=>{
  const c=new AbortController();controller.current=c;lock.current=false;setBusy(false);setPending(null);setView({kind:'loading'});
  getMembershipPreparation(c.signal).then(value=>{if(!c.signal.aborted)setView(value.currentProfileRevision===profileRevision?{kind:'ready',value}:{kind:'stale'})}).catch(()=>{if(!c.signal.aborted)setView({kind:'error'})});
  return()=>c.abort();
 },[profileRevision]);
 async function inspect(command:MembershipPreparationCommand,signal:AbortSignal){
  try{
   const value=await getMembershipPreparation(signal,command.requestId);
   if(signal.aborted)return;
   if(value.currentProfileRevision!==profileRevision){setView({kind:'stale'});return}
   if(!value.draft){setView({kind:'absent'});return}
   if(value.draft.profileRevision!==command.expectedProfileRevision){setView({kind:'unknown'});return}
   setPending(null);setView({kind:'ready',value});
  }catch{if(!signal.aborted)setView({kind:'unknown'})}
 }
 async function run(command:MembershipPreparationCommand,write:boolean){
  const c=controller.current;if(!c||c.signal.aborted||lock.current)return;
  lock.current=true;setBusy(true);setPending(command);setView({kind:'loading'});
  try{
   if(write){try{await recordMembershipPreparation(command,c.signal)}catch{/* A POST failure can still have committed; reconcile through the exact GET. */}}
   if(!c.signal.aborted)await inspect(command,c.signal);
  }finally{if(!c.signal.aborted){lock.current=false;setBusy(false)}}
 }
 const current=view.kind==='ready'&&view.value.draft?.profileRevision===profileRevision;
 return <section aria-label="پیش‌نویس درخواست عضویت" aria-busy={busy||view.kind==='loading'}>
  <h2>پیش‌نویس درخواست عضویت</h2>
  <p>این ثبت فقط اعلام آمادگی شماست؛ عضویت رسمی، احراز هویت، پرداخت یا تعهد مالی نیست.</p>
  {view.kind==='loading'?<p role="status">در حال بررسی پیش‌نویس…</p>:view.kind==='stale'?<p role="alert">نسخه مشخصات تغییر کرده است. مشخصات را تازه‌سازی کنید.</p>:view.kind==='error'?<p role="alert">وضعیت پیش‌نویس دریافت نشد. مشخصات را تازه‌سازی کنید.</p>:view.kind==='unknown'?<p role="alert">نتیجه ثبت هنوز قابل تأیید نیست؛ دوباره نتیجه را بررسی کنید.</p>:view.kind==='absent'?<p role="status">برای همین شناسه رسیدی یافت نشد؛ می‌توانید همان درخواست را دوباره ثبت یا بررسی کنید.</p>:view.kind==='ready'?(current?<p role="status">پیش‌نویس برای نسخه فعلی مشخصات ثبت شده است. شناسه: <bdi>{view.value.draft?.requestId}</bdi></p>:view.value.draft?<p>پیش‌نویس قبلی مربوط به نسخه دیگری از مشخصات است.</p>:<p>پیش‌نویسی ثبت نشده است.</p>):null}
  {view.kind==='ready'&&!current&&profileRevision>0&&!pending&&<button type="button" disabled={busy} onClick={()=>void run({requestId:crypto.randomUUID(),expectedProfileRevision:profileRevision},true)}>ثبت پیش‌نویس درخواست</button>}
  {view.kind==='ready'&&profileRevision===0&&<p>ابتدا مشخصات اعلامی حساب را ثبت کنید.</p>}
  {pending&&(view.kind==='unknown'||view.kind==='absent')&&<button type="button" disabled={busy} onClick={()=>void run(pending,false)}>بررسی نتیجه ثبت</button>}
  {pending&&view.kind==='absent'&&<button type="button" disabled={busy} onClick={()=>void run(pending,true)}>تلاش مجدد با همان شناسه</button>}
 </section>;
}
