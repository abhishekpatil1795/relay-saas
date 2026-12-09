type FilterableTask={
  assignee_id:string|null;
  due_date:string|null;
  status:string;
};

export function matchesTaskScope(task:FilterableTask,scope:string,userId:string,today:string){
  if(scope==='all')return true;
  if(scope==='mine')return task.assignee_id===userId;
  if(task.status==='done'||!task.due_date)return false;
  if(scope==='today')return task.due_date===today;
  return scope==='overdue'&&task.due_date<today;
}
