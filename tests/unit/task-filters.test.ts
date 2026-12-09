import { describe,expect,it } from 'vitest';
import { matchesTaskScope } from '../../src/task-filters';

const today='2026-12-09';
const task={assignee_id:'me',due_date:today,status:'progress'};

describe('task scopes',()=>{
  it('selects tasks assigned to the current user',()=>{
    expect(matchesTaskScope(task,'mine','me',today)).toBe(true);
    expect(matchesTaskScope(task,'mine','another-user',today)).toBe(false);
  });
  it('separates due today from overdue and excludes completed tasks',()=>{
    expect(matchesTaskScope(task,'today','me',today)).toBe(true);
    expect(matchesTaskScope(task,'overdue','me',today)).toBe(false);
    expect(matchesTaskScope({...task,due_date:'2026-12-08'},'overdue','me',today)).toBe(true);
    expect(matchesTaskScope({...task,status:'done'},'today','me',today)).toBe(false);
    expect(matchesTaskScope({...task,due_date:null},'overdue','me',today)).toBe(false);
  });
});
