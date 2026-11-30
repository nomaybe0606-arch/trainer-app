/** Local calendar date used by quick creation; never UTC-slice a user's local day. */
export const toLocalDateValue=(date:Date)=>`${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
