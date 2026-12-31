import { useLayoutEffect, useRef } from 'react';

/** Digits display the newest value immediately, only newly changed glyphs enter.
 * Reserve space rather than animating an intermediate value. A single text node
 * is the selectable/accessible value; zero-width decorative pseudo-glyphs
 * preserve digit motion without splitting rendered text or accessibility nodes. */
export function MotionNumber({value,minChars=3,animateInitial=false}:{value:number|string;minChars?:number;animateInitial?:boolean}){
  const formatted=typeof value==='number'?value.toLocaleString('ru-RU'):value;
  const previous=useRef<string|null>(null);
  const old=previous.current;
  useLayoutEffect(()=>{previous.current=formatted;},[formatted]);
  return <span className="cf-motion-number" data-motion-value={formatted} style={{minWidth:minChars+'ch'}}>
    <span className="cf-motion-number-semantic">{formatted}</span>
    <span className="cf-motion-number-inner" aria-hidden="true"><span className="cf-motion-number-glyphs">{Array.from(formatted).map((char,index)=>{
      const place=formatted.length-index-1;
      const changed=old===null?animateInitial:old[old.length-place-1]!==char;
      return <span key={place+':'+char} data-digit={char} className={changed&&/\d/.test(char)?'cf-motion-digit-in':undefined}/>;
    })}</span></span>
  </span>;
}
export function MotionStatus({text}:{text:string}){
  const previous=useRef(text);const changed=previous.current!==text;
  useLayoutEffect(()=>{previous.current=text;},[text]);
  return <span className="cf-motion-status"><span key={text} className={changed?'cf-motion-status-in':undefined}>{text}</span></span>;
}
/** This is rendered only inside a server-confirmed completion summary. */
export function CompletionMark({animate=false}:{animate?:boolean}){
  return <svg className={animate?'cf-completion-mark cf-completion-mark-animate':'cf-completion-mark'} width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <circle className="cf-completion-ring" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="2"/>
    <path className="cf-completion-tick" d="M7 12.5 10.3 16 17.5 8.5" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>;
}
