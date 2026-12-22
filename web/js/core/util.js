// Gemeinsame Helfer: Escaping, Datum, Toast. Aus dem Hauptscript ausgelagert, Code unverändert.
export const PH=[['merkliste','Saved'],['anschreiben','Cover letter'],['beworben','Applied'],['test','Test'],['interviews','Interviews'],['angebot','Offer']];
export const PHN=Object.fromEntries([...PH,['absage','Rejected']]);
/* Kategorien: gespeichert wird der deutsche Wert, angezeigt der englische */
export const CATS=['Trainee','Inhouse Consulting','Consulting','Werkstudent','Sonstige'];
export const catN=c=>({Werkstudent:'Working student',Sonstige:'Other'}[c]||c||'');
export const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const $=id=>document.getElementById(id);
export const pad=n=>String(n).padStart(2,'0');
export const iso=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
export const now=new Date();export const today=iso(now);
export const monday=(()=>{const d=new Date(now);const k=(d.getDay()+6)%7;d.setDate(d.getDate()-k);d.setHours(0,0,0,0);return d})();
export const days=s=>s?Math.max(0,Math.floor((new Date(today)-new Date(String(s).slice(0,10)))/864e5)):null;
export const fmtD=s=>{if(!s)return'';const d=new Date(String(s).slice(0,10));return d.getDate()+'.'+(d.getMonth()+1)+'.'};
export const toastUndo=(m,fn)=>{const t=$('toast');t.textContent=m+' ';const b=document.createElement('button');b.type='button';b.textContent='Undo';b.style.cssText='margin-left:6px;background:transparent;border:1px solid currentColor;border-radius:8px;padding:2px 10px;font-weight:600;cursor:pointer';b.onclick=()=>{clearTimeout(toast.h);t.style.display='none';fn()};t.append(b);t.style.display='block';clearTimeout(toast.h);toast.h=setTimeout(()=>t.style.display='none',8000)};
export const toast=m=>{const t=$('toast');t.textContent=m;t.style.display='block';clearTimeout(toast.h);toast.h=setTimeout(()=>t.style.display='none',2600)};
export const https=u=>typeof u==='string'&&/^https:\/\//i.test(u);
export const host=u=>{try{return new URL(u).hostname.replace(/^www\./,'')}catch(e){return''}};
export const initials=n=>String(n||'?').split(/\s+/).filter(Boolean).map(w=>w[0]).slice(0,2).join('').toUpperCase();
