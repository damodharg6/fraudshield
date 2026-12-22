/*
 * Records the one-minute demo from the real review desk, frame by frame, so it is always smooth.
 *
 *   npm run dev -- --mode site          in one window
 *   node film/record.mjs                in another one. Needs playwright-core, Chrome and ffmpeg.
 *
 * It writes public/film/demo.mp4 and poster.jpg. It stops if the screen does not show what the caption says.
 */
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";

const PAGE = process.env.PAGE ?? "http://localhost:5190/desk.html";
const FPS = 30;
const WIDE = 1600;
const HIGH = 900;
const FRAMES = join(tmpdir(), "fraudshield-film");
const OUT = new URL("../public/film/", import.meta.url).pathname;
rmSync(FRAMES, { recursive: true, force: true });
mkdirSync(FRAMES, { recursive: true });

const browser = await chromium.launch({ channel: "chrome", headless: true });
const page = await browser.newPage({ viewport: { width: WIDE, height: HIGH }, deviceScaleFactor: 1.2 });
await page.goto(PAGE);
await page.getByRole("heading", { name: "Make a payment" }).waitFor({ timeout: 60_000 });

await page.evaluate(() => {
  document.documentElement.style.overflow = "hidden";
  document.body.style.transformOrigin = "0 0";
  const layer = document.createElement("div");
  layer.style.pointerEvents = "none"; // clicks go to the page below
  layer.innerHTML = `
    <style>
      #caption { position: fixed; inset: auto 0 0 0; padding: 20px 40px 22px; background: #1b2560; color: white;
                 font: 600 33px/1.25 "Archivo Variable"; font-stretch: 108%; text-align: center; z-index: 9 }
      #cursor { position: fixed; left: 0; top: 0; width: 34px; z-index: 11; filter: drop-shadow(0 2px 2px #0005) }
      #ring { position: fixed; width: 60px; height: 60px; margin: -30px; border: 5px solid #2f43c9; border-radius: 50%;
              opacity: 0; z-index: 10 }
      #card { position: fixed; inset: 0; background: #dde2f0; color: #1b2560; z-index: 12; display: grid;
              align-content: center; justify-items: start; padding: 0 170px; font: 500 36px/1.4 "Archivo Variable" }
      #card h1 { font: 720 104px/1.05 "Archivo Variable"; font-stretch: 116%; margin: 0 0 34px; max-width: 1200px }
      #card .sheets { display: flex; margin-bottom: 50px }
      #card .sheets i { width: 150px; height: 76px; margin-right: -46px; box-shadow: 0 2px 0 #1b256055 }
    </style>
    <div id="caption"></div><div id="ring"></div>
    <svg id="cursor" viewBox="0 0 24 24"><path d="M4 2l15 12-7 1 4 7-3 1.500-4-7-5 5z" fill="#1b2560" stroke="#fff" stroke-width="1.500"/></svg>
    <div id="card"></div>`;
  document.documentElement.append(layer);
});

const frames = [];
let time = 0;
const state = { x: 900, y: 520, zoom: 1, left: 0, top: 0 };

const draw = () =>
  page.evaluate(({ x, y, zoom, left, top }) => {
    document.body.style.transform = `scale(${zoom}) translate(${-left}px, ${-top}px)`;
    document.getElementById("cursor").style.transform = `translate(${x - 6}px, ${y - 3}px)`;
    Object.assign(document.getElementById("ring").style, { left: `${x}px`, top: `${y}px` });
  }, state);

async function hold(seconds) {
  const file = join(FRAMES, `${String(frames.length).padStart(5, "0")}.jpg`);
  await draw();
  await page.screenshot({ path: file, type: "jpeg", quality: 95 });
  frames.push([file, seconds]);
  time += seconds;
}

const ease = (part) => (part < 0.5 ? 4 * part ** 3 : 1 - (-2 * part + 2) ** 3 / 2);

async function glide(to, seconds) {
  const from = { ...state };
  const count = Math.round(seconds * FPS);
  for (let i = 1; i <= count; i++) {
    for (const key of Object.keys(to)) state[key] = from[key] + (to[key] - from[key]) * ease(i / count);
    await hold(1 / FPS);
  }
}

async function middle(target, dx = 0.5, dy = 0.5) {
  const box = await target.boundingBox();
  return { x: box.x + box.width * dx, y: box.y + box.height * dy };
}

const moveTo = async (target, seconds = 0.8, dx, dy) => glide(await middle(target, dx, dy), seconds);

async function click(target) {
  await moveTo(target);
  await page.mouse.move(state.x, state.y);
  for (let i = 0; i < 6; i++) {
    await page.evaluate((part) => {
      Object.assign(document.getElementById("ring").style, { opacity: 1 - part, transform: `scale(${0.4 + part})` });
    }, i / 5);
    if (i === 2) await page.mouse.click(state.x, state.y);
    await hold(1 / FPS);
  }
  await page.waitForTimeout(250); // the browser works out the decision
}

async function say(text) {
  await page.evaluate((words) => (document.getElementById("caption").textContent = words), text);
}

async function card(html, seconds) {
  await page.evaluate((content) => {
    const element = document.getElementById("card");
    element.innerHTML = content;
    element.hidden = !content;
    element.style.display = content ? "" : "none";
  }, html);
  if (seconds) await hold(seconds);
}

const SHEETS = `<div class="sheets"><i style="background:#ffc4d0"></i><i style="background:#ffe88a"></i><i style="background:#fff"></i></div>`;
const button = (name) => page.getByRole("button", { name, exact: true });
const sheet = page.locator("#sheet");
const isTrue = (locator) => locator.waitFor({ timeout: 3000 });

await card(`${SHEETS}<h1>FraudShield</h1><div>Stops stolen cards while the payment is happening.</div>`, 3.5);
copyFileSync(frames[0][0], join(OUT, "poster.jpg"));
await card("");

await say("This is the review desk. Let's make a payment.");
await hold(2.8);
await glide({ zoom: 1.1, left: 74, top: 72 }, 1);
await click(button("Usual groceries"));
await hold(0.6);
await click(button("Pay"));
await isTrue(sheet.getByText("Approved", { exact: true }).first());
await say("A usual amount, in a usual shop: approved.");
await hold(4);

await say("Now the same card pays ₹85,500 online, at 11 at night.");
await click(button("₹85,500 online at night"));
await hold(1.6);
await click(button("Pay"));
await isTrue(sheet.getByText("Stopped", { exact: true }).first());
await say("Stopped. A pink sheet means the payment did not go through.");
await hold(4.2);

await glide({ zoom: 1.5, left: 480, top: 210 }, 1.1);
await isTrue(sheet.getByText("The amount is 12.4 times the usual one"));
await say("It always says why. Here: 12 times the usual amount, late at night.");
const reasons = sheet.locator("ul li");
await moveTo(reasons.nth(1), 0.7, 0.35);
await hold(2.2);
await moveTo(reasons.nth(3), 0.6, 0.35);
await hold(1.8);

await say("A transformer read this card's last 50 payments, in order.");
await glide({ zoom: 1.5, left: 533, top: 210 }, 0.5);
const tape = sheet.locator("svg").first();
await moveTo(tape, 0.8, 0.3, 0.8);
const box = await tape.boundingBox();
for (let i = 0; i <= 40; i++) {
  state.x = box.x + box.width * (0.3 + (0.66 * i) / 40);
  state.y = box.y + box.height * 0.8;
  await page.mouse.move(state.x, state.y);
  await hold(1.7 / 41);
}
await hold(1);

await say("When the model is not sure, a person decides.");
await glide({ zoom: 1.1, left: 74, top: 100 }, 1.1);
await click(page.getByRole("listitem").filter({ hasText: "₹99,943.20" }).getByRole("button"));
await isTrue(sheet.getByRole("heading", { name: "₹99,943.20" }));
await hold(2.4);
await say("The reasons and the history are right there.");
await glide({ zoom: 1.3, left: 400, top: 230 }, 1);
await hold(1.4);
await click(sheet.getByLabel("Note (optional)"));
for (const letter of "Called the owner, not their payment") {
  await page.keyboard.type(letter);
  await hold(1.5 / FPS);
}
await hold(0.5);
await click(button("No, mark as fraud"));
await isTrue(sheet.getByText("Marked as fraud by you"));
await say("Saved once, and nobody can change it later.");
await hold(3.6);

await card(
  `${SHEETS}<h1>Try it yourself</h1><div>Open the review desk on this page.<br />It found 95% of the fraud in the test months, and wrongly stopped<br />fewer than 1 of every 1,000 honest payments.</div>`,
  4.5,
);
await browser.close();

const list = frames.map(([file, seconds]) => `file '${file}'\nduration ${seconds.toFixed(5)}`).join("\n");
writeFileSync(join(FRAMES, "list.txt"), `${list}\nfile '${frames.at(-1)[0]}'\n`); // ffmpeg needs the last one twice
const quiet = ["-loglevel", "error", "-y"];
const input = ["-f", "concat", "-safe", "0", "-i", join(FRAMES, "list.txt")];
const video = ["-vf", `fps=${FPS},scale=1920:1080,format=yuv420p`, "-c:v", "libx264", "-preset", "slow", "-crf", "21"];
execFileSync("ffmpeg", [...quiet, ...input, ...video, "-t", time.toFixed(2), "-movflags", "+faststart", join(OUT, "demo.mp4")]);

console.log(`${time.toFixed(1)} seconds, ${frames.length} pictures`);
