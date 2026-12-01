/**
 * Does the owner's Student view work? (src/pages/student-view.ts, ViewAsBanner,
 * src/lib/server/impersonate.ts.) Signs in as DEV_SIGN_IN_EMAIL, finds the
 * Student view link in the navbar, opens /student-view, checks the home page
 * is a Demo student's with the Viewing as bar, switches student, exits, and
 * checks a signed-out visitor gets no student view. Writes nothing.
 *
 *   E=$(grep '^DEV_SIGN_IN_EMAIL=' .env | cut -d= -f2- | tr -d '"')
 *   ADMIN_EMAILS="$E" BETTER_AUTH_URL=http://localhost:4399 bun run dev --port 4399
 *   APP=http://localhost:4399 bun run scripts/check-student-view.ts
 */
import puppeteer, { type Page } from "../marketing/ad/node_modules/puppeteer-core";

const APP = process.env.APP ?? "http://localhost:4321";
const SHOTS = process.env.SHOTS ?? "";
let failed = 0;
const ok = (c: unknown, what: string, extra = "") => { console.log(`${c ? "PASS" : "FAIL"} ${what}${extra ? `  (${extra})` : ""}`); if (!c) failed++; };
const text = (p: Page) => p.evaluate(() => document.body.innerText);

const browser = await puppeteer.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: true, defaultViewport: { width: 1280, height: 900 } });
try {
  const anon = await (await browser.createBrowserContext()).newPage();
  const r = await anon.goto(APP + "/student-view", { waitUntil: "networkidle2" });
  ok(anon.url().includes("/login") && !(await text(anon)).includes("Viewing as"), "signed out, /student-view goes to sign in", anon.url());
  const st = await anon.evaluate(async () => (await fetch("/api/admin/view-as")).status);
  ok(st === 404, "signed out, the view-as API is 404", String(st ?? r?.status()));

  const ctx = await browser.createBrowserContext();
  const p = await ctx.newPage();
  const errs: string[] = [];
  p.on("pageerror", (e) => errs.push(String(e).slice(0, 160)));
  await p.goto(APP + "/login", { waitUntil: "networkidle2" });
  await Promise.all([p.waitForNavigation({ timeout: 20000 }).catch(() => {}), p.evaluate(() => [...document.querySelectorAll("button")].find((b) => /Sign in as/.test(b.textContent ?? ""))?.click())]);
  await p.goto(APP + "/", { waitUntil: "networkidle2" });
  await p.waitForFunction(() => [...document.querySelectorAll("nav a")].some((a) => a.getAttribute("href") === "/student-view"), { timeout: 15000 }).catch(() => {});
  ok(await p.evaluate(() => [...document.querySelectorAll("nav a")].some((a) => a.getAttribute("href") === "/student-view")), "the owner's navbar has Student view");

  await p.goto(APP + "/student-view", { waitUntil: "networkidle2" });
  await p.waitForFunction(() => document.body.innerText.includes("Viewing as"), { timeout: 15000 }).catch(() => {});
  const home = await text(p);
  const who = home.match(/Viewing as\s+(.+)/)?.[1]?.trim() ?? "";
  ok(new URL(p.url()).pathname === "/" && !!who, "Student view lands on the home page as a student", who);
  ok(!(await p.evaluate(() => [...document.querySelectorAll("nav a")].some((a) => a.getAttribute("href") === "/student-view"))), "no Student view link while viewing as one");
  ok(!(await p.evaluate(() => [...document.querySelectorAll("nav a")].some((a) => a.getAttribute("href") === "/teach"))), "the navbar is a student's (no Classes)");
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/student-home.png` });

  await p.evaluate(() => [...document.querySelectorAll("button")].find((b) => /Switch/.test(b.textContent ?? ""))?.click());
  await p.waitForSelector(".va-item:not(.cur)", { timeout: 15000 });
  await Promise.all([p.waitForNavigation({ timeout: 20000 }).catch(() => {}), p.click(".va-item:not(.cur)")]);
  await p.waitForFunction(() => document.body.innerText.includes("Viewing as"), { timeout: 15000 }).catch(() => {});
  const who2 = (await text(p)).match(/Viewing as\s+(.+)/)?.[1]?.trim() ?? "";
  ok(!!who2 && who2 !== who, "Switch moves to another student", who2);

  await p.goto(APP + "/badges", { waitUntil: "networkidle2" });
  ok((await text(p)).includes("Viewing as"), "the badges page is the student's too");
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/student-badges.png` });

  await Promise.all([p.waitForNavigation({ timeout: 20000 }).catch(() => {}), p.evaluate(() => [...document.querySelectorAll("button")].find((b) => /Exit/.test(b.textContent ?? ""))?.click())]);
  await p.waitForFunction(() => !document.body.innerText.includes("Viewing as"), { timeout: 15000 }).catch(() => {});
  ok(new URL(p.url()).pathname === "/teach" && !(await text(p)).includes("Viewing as"), "Exit returns to the owner's /teach", p.url());
  ok(!errs.length, "no page errors", errs.join(" | "));
} finally {
  await browser.close();
}
console.log(failed ? `${failed} failed` : "all checks passed");
process.exit(failed ? 1 : 0);
