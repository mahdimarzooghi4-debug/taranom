export type CenterScope = { capability: string; scopeRef: string };
export type AppointmentSlot = { slotRef:string; doctorRef:string; startsAt:string; endsAt:string; state:string };
export type CenterBooking = { bookingRef:string; memberRef:string; slotRef:string; startsAt:string; state:string };
export type CenterSchedule = { centerRef:string; revision:number; slots:AppointmentSlot[] };
export type CenterAppointments = { centerRef:string; revision:number; appointments:CenterBooking[] };
declare global { interface Window { taranomSession?: { getAccessToken:()=>Promise<string>|string } } }
export class TaranomApiError extends Error{
 constructor(readonly status:number,message:string){super(message);this.name='TaranomApiError'}
}
async function api<T>(path:string, init:RequestInit={}):Promise<T>{
  const token=await window.taranomSession?.getAccessToken();
  if(!token) throw new Error('نشست ورود معتبر در این محیط در دسترس نیست.');
  init.signal?.throwIfAborted();
  const response=await fetch(path,{...init,redirect:'error',credentials:'omit',cache:'no-store',headers:{'Accept':'application/json','Authorization':'Bearer '+token,...(init.body?{'Content-Type':'application/json'}:{}),...init.headers}});
  if(!response.ok) throw new TaranomApiError(response.status,response.status===401?'نشست ورود معتبر نیست یا منقضی شده است.':response.status===403?'برای این مرکز دسترسی فعال ندارید.':response.status===409?'اطلاعات برنامه تغییر کرده؛ دوباره بارگذاری کنید.':'سرویس نوبت‌دهی پاسخ '+response.status+' داد.');
  return await response.json() as T;
}
const scopeRefValid=(v:unknown):v is string=>typeof v==='string'&&v.trim().length>0&&v.length<=256&&!/[\u0000-\u001f\u007f]/.test(v);
const revisionValid=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
const instantValid=(v:unknown):v is string=>typeof v==='string'&&/(?:Z|[+-]\d\d:\d\d)$/.test(v)&&Number.isFinite(Date.parse(v));
const slotState=(v:unknown)=>v===1||v==='Open'?'Open':v===2||v==='Booked'?'Booked':v===3||v==='Withdrawn'?'Withdrawn':null;
const bookingState=(v:unknown)=>v===1||v==='Booked'?'Booked':v===2||v==='CancelledByMember'?'CancelledByMember':null;
type RawSlot=Omit<AppointmentSlot,'state'>&{centerRef:string;revision:number;state:unknown};
type RawBooking=Omit<CenterBooking,'state'>&{centerRef:string;doctorRef:string;endsAt:string;revision:number;state:unknown};
const appointmentRoot=(center:string)=>'/api/v1/centers/'+encodeURIComponent(center);
const validSlot=(s:RawSlot,center:string,revision:number)=>!!s&&s.centerRef===center&&scopeRefValid(s.slotRef)&&scopeRefValid(s.doctorRef)&&instantValid(s.startsAt)&&instantValid(s.endsAt)&&Date.parse(s.endsAt)>Date.parse(s.startsAt)&&revisionValid(s.revision)&&s.revision>0&&s.revision<=revision&&slotState(s.state)!==null;
const validBooking=(b:RawBooking,center:string,revision:number)=>!!b&&b.centerRef===center&&scopeRefValid(b.bookingRef)&&scopeRefValid(b.memberRef)&&scopeRefValid(b.slotRef)&&scopeRefValid(b.doctorRef)&&instantValid(b.startsAt)&&instantValid(b.endsAt)&&Date.parse(b.endsAt)>Date.parse(b.startsAt)&&revisionValid(b.revision)&&b.revision>0&&b.revision<=revision&&bookingState(b.state)!==null;
export async function getAppointmentScopes(signal?:AbortSignal){
 const result=await api<{appointmentScopes:CenterScope[]}>('/api/v1/me/appointment-scopes',{signal});
 if(!result||!Array.isArray(result.appointmentScopes)||!result.appointmentScopes.every(s=>s&&['CenterAppointmentsManage','MemberAppointmentsManage'].includes(s.capability)&&scopeRefValid(s.scopeRef)))throw new Error('پاسخ مجوز نوبت‌دهی معتبر نیست.');
 return result;
}
export async function getCenterSchedule(centerRef:string,signal?:AbortSignal):Promise<CenterSchedule>{
 const r=await api<{centerRef:string;revision:number;slots:RawSlot[]}>(appointmentRoot(centerRef)+'/appointment-slots',{signal});
 if(!r||r.centerRef!==centerRef||!revisionValid(r.revision)||!Array.isArray(r.slots)||!r.slots.every(s=>validSlot(s,centerRef,r.revision))||new Set(r.slots.map(s=>s.slotRef)).size!==r.slots.length)throw new Error('پاسخ برنامه مرکز معتبر نیست.');
 return {...r,slots:r.slots.map(s=>({slotRef:s.slotRef,doctorRef:s.doctorRef,startsAt:s.startsAt,endsAt:s.endsAt,state:slotState(s.state)!}))};
}
export async function getCenterAppointments(centerRef:string,signal?:AbortSignal):Promise<CenterAppointments>{
 const r=await api<{centerRef:string;revision:number;appointments:RawBooking[]}>(appointmentRoot(centerRef)+'/appointments',{signal});
 if(!r||r.centerRef!==centerRef||!revisionValid(r.revision)||!Array.isArray(r.appointments)||!r.appointments.every(b=>validBooking(b,centerRef,r.revision))||new Set(r.appointments.map(b=>b.bookingRef)).size!==r.appointments.length)throw new Error('پاسخ نوبت‌های مرکز معتبر نیست.');
 return {...r,appointments:r.appointments.map(b=>({bookingRef:b.bookingRef,memberRef:b.memberRef,slotRef:b.slotRef,startsAt:b.startsAt,state:bookingState(b.state)!}))};
}
export async function defineCenterSlot(centerRef:string,payload:{requestId:string;expectedRevision:number;slotRef:string;doctorRef:string;startsAt:string;endsAt:string},signal?:AbortSignal){
 const r=await api<{outcome:string;revision:number;slot:RawSlot;appointment:null}>(appointmentRoot(centerRef)+'/appointment-slots',{method:'POST',body:JSON.stringify(payload),signal});
 if(!r||r.outcome!=='Applied'||r.revision!==payload.expectedRevision+1||!validSlot(r.slot,centerRef,r.revision)||r.slot.revision!==r.revision||r.slot.slotRef!==payload.slotRef||r.slot.doctorRef!==payload.doctorRef||Date.parse(r.slot.startsAt)!==Date.parse(payload.startsAt)||Date.parse(r.slot.endsAt)!==Date.parse(payload.endsAt)||slotState(r.slot.state)!=='Open'||r.appointment!==null)throw new Error('رسید ثبت ظرفیت معتبر نیست.');
 return r;
}
export type DirectoryScope={capability:'CenterAccessGrantsManage'|'CenterRosterManage';scopeRef:string};
export type CenterDraftProfile={revision:number;displayName:string;city:string};
export type DoctorDraft={doctorRef:string;revision:number;displayName:string;specialty:string;verificationState:'UNVERIFIED_DRAFT'};
export type DoctorDraftPage={centerRef:string;doctors:DoctorDraft[];nextAfter:string|null};
const validText=(s:unknown,max:number)=>typeof s==='string'&&s.trim().length>0&&s.length<=max;
export async function getDirectoryScopes(signal?:AbortSignal):Promise<DirectoryScope[]>{
 const response=await api<{scopes:DirectoryScope[]}>('/api/v1/me/center-directory-draft-scopes',{signal});
 if(!response||!Array.isArray(response.scopes)||!response.scopes.every(s=>s&&
  ['CenterAccessGrantsManage','CenterRosterManage'].includes(s.capability)&&validText(s.scopeRef,256)))
  throw new Error('پاسخ مجوز مرکز معتبر نیست.');
 return response.scopes;
}
export async function getCenterDirectoryDraft(centerRef:string,signal?:AbortSignal){
 const response=await api<{centerRef:string;profile:CenterDraftProfile;verificationState:'UNVERIFIED_DRAFT'}>(
  '/api/v1/centers/'+encodeURIComponent(centerRef)+'/directory-draft',{signal});
 if(!response||response.centerRef!==centerRef||response.verificationState!=='UNVERIFIED_DRAFT'||
  !response.profile||!Number.isSafeInteger(response.profile.revision)||response.profile.revision<0||
  typeof response.profile.displayName!=='string'||typeof response.profile.city!=='string')
  throw new Error('پاسخ مشخصات مرکز معتبر نیست.');
 return response.profile;
}
export async function saveCenterDirectoryDraft(centerRef:string,command:{requestId:string;expectedRevision:number;displayName:string;city:string}){
 const result=await api<{outcome:string;revision:number;verificationState:string}>(
  '/api/v1/centers/'+encodeURIComponent(centerRef)+'/directory-draft',
  {method:'PUT',body:JSON.stringify(command)});
 if(!result||!['Applied','Replayed'].includes(result.outcome)||result.verificationState!=='UNVERIFIED_DRAFT'||
   !Number.isSafeInteger(result.revision)||result.revision!==command.expectedRevision+1)
  throw new Error('رسید ذخیره مرکز معتبر نیست.');
 return result;
}
export async function getDoctorDirectoryDrafts(centerRef:string,after?:string,signal?:AbortSignal):Promise<DoctorDraftPage>{
 const params=after?'?after='+encodeURIComponent(after):'';
 const result=await api<DoctorDraftPage>('/api/v1/centers/'+encodeURIComponent(centerRef)+'/doctor-drafts'+params,{signal});
 if(!result||result.centerRef!==centerRef||!Array.isArray(result.doctors)||result.doctors.length>25||
  !result.doctors.every(d=>d&&validText(d.doctorRef,256)&&Number.isSafeInteger(d.revision)&&d.revision>0&&
   typeof d.displayName==='string'&&typeof d.specialty==='string'&&d.verificationState==='UNVERIFIED_DRAFT')||
  !(result.nextAfter===null||typeof result.nextAfter==='string'))
  throw new Error('فهرست پزشکان اعلامی معتبر نیست.');
 return result;
}
export async function saveDoctorDirectoryDraft(centerRef:string,doctorRef:string,command:{requestId:string;expectedRevision:number;displayName:string;specialty:string}){
 const result=await api<{outcome:string;revision:number;verificationState:string}>(
  '/api/v1/centers/'+encodeURIComponent(centerRef)+'/doctor-drafts/'+encodeURIComponent(doctorRef),
  {method:'PUT',body:JSON.stringify(command)});
 if(!result||!['Applied','Replayed'].includes(result.outcome)||result.verificationState!=='UNVERIFIED_DRAFT'||
  !Number.isSafeInteger(result.revision)||result.revision!==command.expectedRevision+1)
  throw new Error('رسید ثبت پزشک اعلامی معتبر نیست.');
 return result;
}

export type ManagerClaimState='PENDING_REVIEW'|'REVIEWED_PENDING_VERIFICATION'|'DECLINED';
export type MyManagerClaim={
 requestId:string;centerRef:string;applicantIssuer:string;applicantSubject:string;
 reason:string;submittedAt:string;state:ManagerClaimState;reviewReason:string|null;
 reviewedAt:string|null;managerAssigned:false;
};
export type MyManagerClaimPage={requests:MyManagerClaim[];nextAfter:string|null;associationGateRequired:true};
const uuidPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const centerPattern=/^center-[0-9a-f]{32}$/;
const validManagerClaim=(r:MyManagerClaim)=>r&&uuidPattern.test(r.requestId)&&
 centerPattern.test(r.centerRef)&&typeof r.applicantIssuer==='string'&&
 typeof r.applicantSubject==='string'&&typeof r.reason==='string'&&
 Number.isFinite(Date.parse(r.submittedAt))&&
 ['PENDING_REVIEW','REVIEWED_PENDING_VERIFICATION','DECLINED'].includes(r.state)&&
 (r.reviewReason===null||typeof r.reviewReason==='string')&&
 (r.reviewedAt===null||typeof r.reviewedAt==='string'&&Number.isFinite(Date.parse(r.reviewedAt)))&&
 r.managerAssigned===false;
export async function getMyManagerClaims(after?:string,signal?:AbortSignal):Promise<MyManagerClaimPage>{
 const result=await api<MyManagerClaimPage>('/api/v1/me/center-manager-requests'+
  (after?'?after='+encodeURIComponent(after):''),{signal});
 if(!result||result.associationGateRequired!==true||
  !Array.isArray(result.requests)||result.requests.length>25||
  !result.requests.every(validManagerClaim)||
  !(result.nextAfter===null||typeof result.nextAfter==='string'&&uuidPattern.test(result.nextAfter)))
  throw new Error('فهرست درخواست‌های مدیریت مرکز معتبر نیست.');
 return result;
}
export async function submitManagerClaim(command:{requestId:string;centerRef:string;reason:string}){
 const result=await api<{outcome:string;requestId:string;centerRef:string;state:string;managerAssigned:boolean}>(
  '/api/v1/me/center-manager-requests',{method:'POST',body:JSON.stringify(command)});
 if(!result||!['Applied','Replayed'].includes(result.outcome)||
  result.requestId!==command.requestId||result.centerRef!==command.centerRef||
  result.state!=='PENDING_REVIEW'||result.managerAssigned!==false)
  throw new Error('رسید درخواست مدیریت مرکز معتبر نیست.');
 return result;
}
export async function recoverManagerClaim(command:{requestId:string;centerRef:string}){
 const result=await api<{outcome:string;requestId:string;centerRef:string;state:ManagerClaimState;
  managerAssigned:false;associationGateRequired:true}>(
  '/api/v1/me/center-manager-requests/'+encodeURIComponent(command.requestId));
 if(!result||result.outcome!=='Observed'||result.requestId!==command.requestId||
   result.centerRef!==command.centerRef||result.managerAssigned!==false||
   result.associationGateRequired!==true||
   !['PENDING_REVIEW','REVIEWED_PENDING_VERIFICATION','DECLINED'].includes(result.state))
  throw new Error('رسید مشاهده‌شده درخواست مدیریت مرکز معتبر نیست.');
 return result;
}

export type DepartmentDraft={departmentRef:string;revision:number;displayName:string;verificationState:'UNVERIFIED_DRAFT'};
export type DepartmentAffiliation={departmentRef:string;revision:number;assigned:boolean;verificationState:'UNVERIFIED_DRAFT'};
type DepartmentPage<T>={centerRef:string;departments:T[];nextAfter:string|null};
const departmentRefValid=(v:unknown):v is string=>typeof v==='string'&&validText(v,256)&&!/[\u0000-\u001f\u007f]/.test(v);
function validDepartmentPage<T extends {departmentRef:string;revision:number;verificationState:string}>(result:DepartmentPage<T>,center:string,after:string|undefined,valid:(row:T)=>boolean){
 if(!result||result.centerRef!==center||!Array.isArray(result.departments)||result.departments.length>25||
 !result.departments.every(row=>row&&Object.keys(row).length===4&&departmentRefValid(row.departmentRef)&&Number.isSafeInteger(row.revision)&&row.revision>0&&row.verificationState==='UNVERIFIED_DRAFT'&&valid(row))||
 new Set(result.departments.map(row=>row.departmentRef)).size!==result.departments.length||
 result.departments.some(row=>row.departmentRef===after)||
 !(result.nextAfter===null||departmentRefValid(result.nextAfter)&&result.nextAfter!==after&&result.departments.length===25&&result.nextAfter===result.departments[24].departmentRef))
 throw new Error('پاسخ فهرست بخش‌ها معتبر نیست.');
 return result;
}
const departmentRoot=(center:string,doctor?:string)=>'/api/v1/centers/'+encodeURIComponent(center)+(doctor===undefined?'':'/doctor-drafts/'+encodeURIComponent(doctor))+'/department-drafts';
const cursorParam=(after?:string)=>after?'?after='+encodeURIComponent(after):'';
export async function getDepartmentDrafts(center:string,after?:string,signal?:AbortSignal){
 const result=await api<DepartmentPage<DepartmentDraft>>(departmentRoot(center)+cursorParam(after),{signal});
 if(!result||Object.keys(result).length!==3)throw new Error('پاسخ فهرست بخش‌ها معتبر نیست.');
 return validDepartmentPage(result,center,after,row=>validText(row.displayName,140));
}
export async function getDoctorDepartmentDrafts(center:string,doctor:string,after?:string,signal?:AbortSignal){
 const result=await api<DepartmentPage<DepartmentAffiliation>&{doctorRef:string}>(departmentRoot(center,doctor)+cursorParam(after),{signal});
 if(!result||Object.keys(result).length!==4||result.doctorRef!==doctor)throw new Error('پاسخ ارتباط پزشک و بخش معتبر نیست.');
 return validDepartmentPage(result,center,after,row=>typeof row.assigned==='boolean');
}
type DepartmentCommand={requestId:string;expectedRevision:number};
async function saveDepartmentChange(path:string,command:DepartmentCommand,signal?:AbortSignal){
 const result=await api<{outcome:string;revision:number;verificationState:string}>(path,{method:'PUT',body:JSON.stringify(command),signal});
 if(!result||Object.keys(result).length!==3||!['Applied','Replayed'].includes(result.outcome)||result.verificationState!=='UNVERIFIED_DRAFT'||!Number.isSafeInteger(result.revision)||result.revision!==command.expectedRevision+1)throw new Error('رسید تغییر بخش معتبر نیست.');
 return result;
}
export function saveDepartmentDraft(center:string,department:string,command:DepartmentCommand&{displayName:string},signal?:AbortSignal){
 return saveDepartmentChange(departmentRoot(center)+'/'+encodeURIComponent(department),command,signal);
}
export function saveDoctorDepartmentDraft(center:string,doctor:string,department:string,command:DepartmentCommand&{assigned:boolean},signal?:AbortSignal){
 return saveDepartmentChange(departmentRoot(center,doctor)+'/'+encodeURIComponent(department),command,signal);
}
