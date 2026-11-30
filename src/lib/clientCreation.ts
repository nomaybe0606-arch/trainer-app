export interface NewClientInput {first_name:string;last_name?:string;goal?:string;weight?:number|null;limitations?:string;notes?:string;phone?:string|null;email?:string|null}
export interface ClientInsert extends Required<Omit<NewClientInput,'weight'|'phone'|'email'>> {weight:number|null;trainer_id:string;is_active:true;phone?:string|null;email?:string|null}
/** One creation command for the normal form and local AI preview; transport owns authorization/storage. */
export async function createClientWithTransport<T>(input:NewClientInput,port:{trainerId:string;authorize:()=>Promise<void>;insert:(row:ClientInsert)=>Promise<T>}):Promise<T>{
 if(!input.first_name?.trim())throw Error('Укажите имя клиента.');
 if(input.weight!=null&&(!Number.isFinite(input.weight)||input.weight<0))throw Error('Проверьте вес клиента.');
 await port.authorize();
 return port.insert({trainer_id:port.trainerId,first_name:input.first_name.trim(),last_name:input.last_name?.trim()??'',goal:input.goal?.trim()??'',
 weight:input.weight??null,limitations:input.limitations?.trim()??'',notes:input.notes?.trim()??'',is_active:true,...(input.phone!==undefined?{phone:input.phone?.trim()??null}:{}),...(input.email!==undefined?{email:input.email?.trim()??null}:{})});
}
