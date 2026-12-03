import {useEffect,useRef,useState} from 'react';
import {Mic,Square} from 'lucide-react';
interface Recognition {lang:string;continuous:boolean;interimResults:boolean;onresult:((event:{resultIndex:number;results:ArrayLike<{isFinal:boolean;0:{transcript:string}}>})=>void)|null;onerror:((event:{error:string})=>void)|null;onend:(()=>void)|null;start:()=>void;stop:()=>void;abort:()=>void}
type RecognitionWindow=Window&{SpeechRecognition?:new()=>Recognition;webkitSpeechRecognition?:new()=>Recognition};
/** Browser/OS dictation only. No audio upload endpoint, paid STT, automatic send or restart. */
export default function VoiceInput({disabled,onText,onError,onRecordingChange}:{disabled:boolean;onText:(text:string)=>void;onError:(text:string)=>void;onRecordingChange?:(recording:boolean)=>void}){
 const [recording,setRecording]=useState(false),[available]=useState(()=>!!((window as RecognitionWindow).SpeechRecognition??(window as RecognitionWindow).webkitSpeechRecognition));
 const ref=useRef<Recognition|null>(null),approved=useRef(false),active=useRef(true);
 useEffect(()=>{active.current=true;return()=>{active.current=false;if(ref.current){ref.current.onresult=null;ref.current.onend=null;ref.current.onerror=null;ref.current.abort();}};},[]);
 useEffect(()=>{if(disabled&&ref.current)ref.current.stop();},[disabled]);
 function recordingState(value:boolean){setRecording(value);onRecordingChange?.(value);}
 function toggle(){
  if(recording){ref.current?.stop();return;}
  if(!available){onError('В этом браузере диктовка недоступна. Используйте микрофон системной клавиатуры или введите текст.');return;}
  if(!approved.current&&!window.confirm('Распознавание выполняет браузер или операционная система; звук может обрабатываться их сервисом. CoachMode не подключает платный сервис распознавания. Продолжить?'))return;approved.current=true;
  const Constructor=(window as RecognitionWindow).SpeechRecognition??(window as RecognitionWindow).webkitSpeechRecognition;if(!Constructor)return;
  const r=new Constructor();ref.current=r;r.lang='ru-RU';r.continuous=false;r.interimResults=false;
  r.onresult=e=>{if(!active.current)return;const texts:string[]=[];for(let i=e.resultIndex;i<e.results.length;i++)if(e.results[i].isFinal)texts.push(e.results[i][0].transcript);if(texts.length)onText(texts.join(' '));};
  r.onerror=e=>{if(active.current){recordingState(false);onError(e.error==='not-allowed'?'Разрешите микрофон в настройках браузера.':'Не удалось распознать речь. Проверьте текст или используйте диктовку клавиатуры.');}};
  r.onend=()=>{if(active.current)recordingState(false);ref.current=null;};
  try{recordingState(true);r.start();}catch{recordingState(false);onError('Не удалось включить микрофон. Используйте диктовку клавиатуры.');}
 }
 return <button className="ai-voice" type="button" disabled={disabled} aria-label={recording?'Остановить диктовку':'Голосовой ввод'} aria-pressed={recording} title={available?'Продиктуйте сообщение, затем проверьте и отправьте текст':'Используйте микрофон системной клавиатуры'} onClick={toggle}>{recording?<Square size={17}/>:<Mic size={17}/>}</button>;
}
