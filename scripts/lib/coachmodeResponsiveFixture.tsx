// Read-only synthetic UI fixture. Mutation attempts fail instead of reaching a backend.
import React from 'react';
import {createRoot} from 'react-dom/client';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import Dashboard from '../../src/components/Dashboard';
import Clients from '../../src/components/ClientsScreen';
import Client from '../../src/components/ClientProfile';
import Builder from '../../src/components/WorkoutBuilder';
import Active from '../../src/components/ProgressionView';
import Settings from '../../src/components/SettingsScreen';
import Nav from '../../src/components/BottomNav';
import {usePreferences} from '../../src/lib/preferencesContext';

const q=new URLSearchParams(location.search),screen=q.get('screen')||'dashboard-empty';
const date=new Date().toLocaleDateString('en-CA');
const clients=[{id:'client-a',first_name:'Александра-Екатерина',last_name:'Константинопольская',weight:72,goal:'Развитие силы и выносливости',limitations:'Сведения синтетические',access_locked:false,color_label:null},
  {id:'client-b',first_name:'Андрей',last_name:'Тестовый',weight:85,goal:'Поддержание формы',access_locked:false}];
const library=['Приседания со штангой','Тяга горизонтального блока','Планка'].map((name,i)=>({id:'exercise-'+i,name,muscle_group:i===2?'Пресс':'Спина',equipment:i===2?'Собственный вес':'Штанга',variation_type:null,is_custom:false}));
const detail={id:'workout-a',trainer_id:'fixture',client_id:'client-a',name:'Силовая тренировка: спина и ноги',status:'scheduled',scheduled_date:date,scheduled_time:'10:30',edit_revision:'1',completed_at:null,created_at:new Date().toISOString(),
  workout_exercises:library.map((exercise,i)=>({id:'entry-'+i,exercise_id:exercise.id,order_index:i,exercise,notes:'',rest_seconds:90,group_slot_id:null,group_slot:null,weight_unit:'kg',measurement_type:i===2?'time':'reps',prescribed_sets:3,prescribed_reps:12,
    workout_exercise_sets:Array.from({length:3},(_,n)=>({id:'set-'+i+'-'+n,workout_exercise_id:'entry-'+i,set_number:n+1,weight:i===2?null:45,reps:i===2?null:12,duration_seconds:i===2?40:null,rpe:null,variation_value:null,completed:false}))}))};
const workouts=[detail,{...detail,id:'workout-b',client_id:'client-b',name:'Завершённая тренировка',scheduled_time:'12:00',scheduled_date:date,status:'completed',completed_at:new Date().toISOString()},
  {...detail,id:'workout-c',scheduled_time:'17:00',status:'draft',name:'Вечерняя тренировка'}].map(w=>({...w,client:clients.find(c=>c.id===w.client_id)}));
const measurements=Array.from({length:3},(_,i)=>({id:'measure-'+i,client_id:'client-a',measured_at:`2026-11-${10+i*7}`,date:`2026-11-${10+i*7}`,weight:75-i,chest:96,waist:82-i,hips:100,biceps:32,thigh:56,calf:38,notes:'Синтетический замер'}));
const forbidden=()=>{throw Error('Mutations disabled in responsive fixture');};
window.fixture={clients,library,detail,workouts,measurements,screen,forbidden,empty:[],calls:[],navigate:(screen,data)=>window.fixture.calls.push({screen,data})};
window.fixture.query=table=>{
  const filters=[];let single=false;
  const query=new Proxy({}, {get(_target,key){
    if(key==='then')return resolve=>{
      let data=table==='workouts'?(window.fixture.dayWorkouts??(screen==='dashboard-empty'?[]:workouts)):table==='client_measurements'?measurements:[];
      for(const [field,value]of filters)data=data.filter(item=>item[field]===value);
      resolve({data:single?(data[0]??null):data,count:data.length,error:null});
    };
    if(['insert','update','delete','upsert'].includes(key))return forbidden;
    return (...args)=>{if(key==='eq'&&args[0]!=='trainer_id')filters.push(args);if(['single','maybeSingle'].includes(key))single=true;return query;};
  }});return query;
};
const draft={selectedClientId:'client-a',workoutName:detail.name,workoutDate:date,workoutTime:'',entries:library.map((exercise,i)=>({tempId:'draft-'+i,exercise,sets:3,reps:12,rpe:null,rest:90,weight:45,weight_unit:'kg',measurement_type:i===2?'time':'reps'})),templateName:'',dirty:false,expanded:'draft-0'};
export function View(){
  const preferences=usePreferences();window.fixture.theme=preferences;
  let page;
  if(screen.startsWith('dashboard')||screen==='calendar'||screen==='schedule-modal')page=<Dashboard onNavigate={window.fixture.navigate}/>;
  else if(screen==='clients')page=<Clients onNavigate={window.fixture.navigate}/>;
  else if(['client','history','measurements','analytics'].includes(screen))page=<Client clientId="client-a" onNavigate={window.fixture.navigate}/>;
  else if(screen==='builder')page=<Builder initialDraft={draft} onNavigate={window.fixture.navigate}/>;
  else if(screen==='active')page=<Active workoutId="workout-a" clientId="client-a" onNavigate={window.fixture.navigate}/>;
  else page=<Settings onNavigate={window.fixture.navigate}/>;
  return <div className="cf-app">{page}<Nav active={screen==='settings'?'settings':screen==='builder'?'workout-builder':screen==='clients'?'clients':'dashboard'} aiAvailable={q.get('ai')==='1'} onNavigate={window.fixture.navigate}/></div>;
}
const queryClient=new QueryClient({defaultOptions:{queries:{retry:false}}});
window.fixture.setScheduleCount=async count=>{
  window.fixture.dayWorkouts=Array.from({length:count},(_,i)=>({...workouts[i%workouts.length],id:'live-workout-'+i}));
  await queryClient.invalidateQueries({queryKey:['dashboardDayWorkoutsQueryKey']});
  await queryClient.invalidateQueries({queryKey:['dashboardMonthWorkoutsQueryKey']});
};
createRoot(document.getElementById('root')).render(<QueryClientProvider client={queryClient}><View/></QueryClientProvider>);
