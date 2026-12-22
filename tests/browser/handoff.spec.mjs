import { expect,test } from '@playwright/test';

test('a task change arrives in another tab and can be acknowledged across reloads',async({page,context})=>{
  await page.goto('/');
  await page.getByRole('button',{name:'Get started',exact:true}).click();
  await page.locator('input[name="name"]').fill('Relay Reviewer');
  await page.getByLabel('Email').fill('browser-reviewer@example.test');
  await page.getByLabel('Password').fill('a-long-browser-test-password');
  await page.getByRole('button',{name:'Create account'}).click();
  await page.getByRole('button',{name:'Create a project'}).click();
  await page.getByRole('dialog').getByRole('button',{name:'Create project',exact:true}).click();
  const brief=page.getByRole('region',{name:'Handoff brief'});
  await expect(brief).toContainText('created the workspace');
  await brief.getByRole('button',{name:'Mark reviewed'}).click();
  await expect(brief).toContainText('caught up');
  const second=await context.newPage();
  await second.goto('/');
  await expect(second.getByRole('region',{name:'Handoff brief'})).toContainText('caught up');
  await page.getByRole('button',{name:'New task',exact:true}).click();
  await page.getByLabel('Task title').fill('Confirm the release handoff');
  await page.getByLabel('Assignee').selectOption({label:'Relay Reviewer'});
  await page.getByRole('button',{name:'Save task'}).click();
  const secondBrief=second.getByRole('region',{name:'Handoff brief'});
  await expect(secondBrief).toContainText('Confirm the release handoff',{timeout:10000});
  await secondBrief.getByRole('button',{name:'Mark reviewed'}).click();
  await second.reload();
  await expect(secondBrief).toContainText('caught up');
  await second.getByLabel('Task scope').selectOption('mine');
  await expect(second.getByRole('heading',{name:'Confirm the release handoff'})).toBeVisible();
  await second.setViewportSize({width:390,height:844});
  await second.getByLabel('Task scope').scrollIntoViewIfNeeded();
  await expect(second.getByLabel('Task scope')).toBeInViewport();
  expect(await second.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

for (const width of [390,1280]) {
  test(`landing handoff and signup fit a ${width}px viewport`, async ({page})=>{
    await page.setViewportSize({width,height:800});
    await page.goto('/');
    await expect(page.getByRole('heading',{name:'Pick up where work left off.'})).toBeInViewport();
    await expect(page.getByRole('heading',{name:'Handoff brief'})).toBeInViewport();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link',{name:'Skip to content'})).toBeFocused();
    await page.getByRole('button',{name:'Create a workspace'}).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });
}
