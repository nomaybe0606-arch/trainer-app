/** Same summary mapping for the normal measurement screen and authenticated AI transport. */
export function clientMeasurementSummary(latest:{weight?:number|null;notes?:string|null}|undefined|null){return{weight:latest?.weight??null,measurement_notes:latest?.notes??''};}
