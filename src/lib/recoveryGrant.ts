/** In-memory proof of the SDK's recovery event, bound to the exact user. A query flag alone is insufficient. */
export class RecoveryGrant {
  private userId='';
  observe(event:string,userId:string|undefined){
    if(event==='PASSWORD_RECOVERY'){this.userId=userId??'';return;}
    if(event==='SIGNED_OUT'||!userId||(this.userId&&this.userId!==userId))this.clear();
  }
  permits(userId:string|undefined){return Boolean(userId&&this.userId===userId);}
  clear(){this.userId='';}
}
