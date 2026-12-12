export function mentionQuery(text:string,caret:number):{start:number;end:number;query:string}|null;
export function insertMention(text:string,selection:{start:number;end:number;query:string}|null,username:string):{value:string;caret:number}|null;
