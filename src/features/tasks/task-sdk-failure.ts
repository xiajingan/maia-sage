export class TaskSdkFailure extends Error {
  constructor(message:string, readonly definite=false){super(message);}
}
