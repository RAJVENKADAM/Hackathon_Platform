export default async function run(page, ui) {
  const out = {};
  await page.goto('http://localhost:8321/register/leader.html');
  await page.waitForTimeout(1500);
  out.gates0 = await page.evaluate(() => document.body.innerText.slice(0, 100));
  return out;
}
