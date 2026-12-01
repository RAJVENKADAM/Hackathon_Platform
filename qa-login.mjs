export default async function run(page, ui) {
  const snap = await ui.snapshot();
  const userField = snap.match(
    /@(e\d+) textbox "Administrator email\n?\*?"/,
  )?.[1];
  const passField = snap.match(/@(e\d+) textbox "Password\n?\*?"/)?.[1];
  const btn = snap.match(/@(e\d+) button "Sign in"/)?.[1];
  if (!userField || !passField || !btn)
    return { error: "fields not found", snapshot: snap };

  await ui.fill(userField, "2k24it081@kiot.ac.in");
  await ui.fill(passField, "2K24IT081@kiot");

  // capture what the page actually sends
  let sentBody = null,
    sentUrl = null,
    status = null,
    respBody = null;
  page.on("request", (req) => {
    if (req.url().includes("/auth/admin/login")) {
      sentUrl = req.url();
      sentBody = req.postData();
    }
  });
  page.on("response", (res) => {
    if (res.url().includes("/auth/admin/login")) {
      status = res.status();
      respBody = res.text().catch(() => null);
    }
  });

  await ui.click(btn);
  await page.waitForTimeout(2500);

  return { sentUrl, sentBody, status, respBody, finalUrl: page.url() };
}
