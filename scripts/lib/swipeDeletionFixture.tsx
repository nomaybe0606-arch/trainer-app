import React, {useState} from 'react';
import {createRoot} from 'react-dom/client';
import SwipeActionSurface from '../../src/components/SwipeActionSurface';
const root=createRoot(document.getElementById('root'));
let revision=0;
const audit={calls:[],resolve:null,reject:null,ready:Promise.resolve(),reset(options={}){
 audit.calls=[];audit.resolve=null;audit.reject=null;
 root.render(<Fixture key={++revision} options={options}/>);
}};
export default function Fixture({options}){
 const [rows,setRows]=useState([1,2,3]);
 return <main className="cf-app min-h-screen bg-gray-50 p-4"><h1 className="mb-4 text-lg font-bold text-gray-900">Тренировка · удаление упражнений</h1><div className="space-y-3">{rows.map(id=><SwipeActionSurface key={id} requestOnly={options.mode==='request'} revealOnly={options.mode==='reveal'} disabled={options.mode==='disabled'} onDelete={()=>{
   audit.calls.push(id);
   if(options.mode==='request')return;
   if(options.mode==='false')return false;
   if(options.mode==='throw')throw Error('Synthetic failure');
   if(options.mode==='async')return new Promise((resolve,reject)=>{audit.resolve=()=>{setRows(current=>current.filter(row=>row!==id));resolve(true);};audit.reject=()=>reject(Error('Synthetic network error'));});
   setRows(current=>current.filter(row=>row!==id));return true;
 }}><article className="card p-4" data-card={id}><h2 className="text-base font-semibold text-gray-900">{['Жим штанги лёжа','Тяга верхнего блока','Планка на предплечьях'][id-1]}</h2><p className="mt-2 text-sm text-gray-600">3 подхода · 12 повторений</p><p className="mt-2 text-sm text-gray-500">Синтетическая тренировка</p></article></SwipeActionSurface>)}</div></main>;
}
window.audit=audit;audit.reset();
