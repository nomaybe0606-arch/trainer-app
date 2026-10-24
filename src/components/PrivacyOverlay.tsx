import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import PrivacyPolicyScreen from './PrivacyPolicyScreen';
import { useAndroidBack } from '../lib/useAndroidBack';
import type { Screen } from '../lib/types';
// The origin screen stays mounted. No form values enter history or storage.
export default function PrivacyOverlay({origin,onClose}:{origin:Screen;onClose:()=>void}) {
  const closeRef=useRef(onClose);closeRef.current=onClose;
  const marker=useRef(crypto.randomUUID());
  const close=()=>{if(window.history.state?.coachflowPrivacyOverlay===marker.current)window.history.back();else closeRef.current();};
  useAndroidBack(close);
  useEffect(()=>{
    const priorState=window.history.state,historyMarker=marker.current;
    const app=document.querySelector<HTMLElement>('.cf-app');
    const previousFocus=document.activeElement as HTMLElement|null;
    const wasInert=app?.hasAttribute('inert'),oldHidden=app?.getAttribute('aria-hidden');
    const overflow=document.body.style.overflow;
    app?.setAttribute('inert','');app?.setAttribute('aria-hidden','true');document.body.style.overflow='hidden';
    window.history.pushState({...priorState,coachflowPrivacyOverlay:historyMarker},'');
    const pop=()=>{if(window.history.state?.coachflowPrivacyOverlay!==historyMarker)closeRef.current();};
    const key=(event:KeyboardEvent)=>{if(event.key==='Escape'){event.preventDefault();close();}};
    window.addEventListener('popstate',pop);document.addEventListener('keydown',key);
    document.querySelector<HTMLButtonElement>('.cf-privacy-overlay button[aria-label="Назад"]')?.focus({preventScroll:true});
    return ()=>{window.removeEventListener('popstate',pop);document.removeEventListener('keydown',key);if(!wasInert)app?.removeAttribute('inert');if(oldHidden===null)app?.removeAttribute('aria-hidden');else if(oldHidden!==undefined)app?.setAttribute('aria-hidden',oldHidden);document.body.style.overflow=overflow;if(window.history.state?.coachflowPrivacyOverlay===historyMarker)window.history.replaceState(priorState,'');if(previousFocus?.isConnected)previousFocus.focus({preventScroll:true});};
  // One history entry per opening; callbacks are kept in refs.
  },[]);
  return createPortal(<section className="cf-privacy-overlay" role="region" aria-label="Политика конфиденциальности"><PrivacyPolicyScreen returnTo={origin} onNavigate={close}/></section>,document.body);
}
