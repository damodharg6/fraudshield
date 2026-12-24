/*
 * Records the one-minute demo from the real review desk, frame by frame, so it is always smooth.
 *
 *   npm run dev -- --mode site          in one window
 *   node film/record.mjs                in another one. Needs playwright-core, Chrome and ffmpeg.
 *
 * Two pages are open. One is the real desk. The other is the stage: it shows pictures of the desk, moves the camera and
 * writes the captions. The result is public/film/demo.mp4 and poster.jpg. The script stops if the screen does not show
 * what the caption says.
 */
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";

const SITE = process.env.SITE ?? "http://localhost:5190";
const OUT = process.env.OUT ?? new URL("../public/film/", import.meta.url).pathname;
const FPS = Number(process.env.FPS ?? 30); // a small number is enough for a quick look at the story
const DESK = { width: 1500, height: 760 };
const STAGE = { width: 1600, height: 900 };
const FIT = STAGE.width / DESK.width;
const FRAMES = join(tmpdir(), "fraudshield-film");
rmSync(FRAMES, { recursive: true, force: true });
mkdirSync(FRAMES, { recursive: true });

const browser = await chromium.launch({ channel: "chrome", headless: true });
const desk = await browser.newPage({ viewport: DESK, deviceScaleFactor: 1.8 });
await desk.goto(`${SITE}/desk.html`);
await desk.locator("#receipt").waitFor({ timeout: 60_000 });
await desk.evaluate(() => document.fonts.ready);
// The printing waits for the camera, which then goes through it picture by picture.
await desk.evaluate(() =>
  document.addEventListener("animationstart", ({ target }) => target.getAnimations().forEach((move) => move.pause())),
);

const stage = await browser.newPage({ viewport: STAGE, deviceScaleFactor: 1.2 });
await stage.route("**/stage.html", (route) =>
  route.fulfill({
    contentType: "text/html",
    body: `<!doctype html><meta charset="utf-8" /><script type="module" src="/src/index.css"></script>
      <style>
        body { overflow: hidden; height: 100vh; margin: 0 }
        #camera { position: absolute; inset: 0 auto auto 0; width: ${DESK.width}px; transform-origin: 0 0 }
        #camera img { display: block; width: 100%; max-width: none }
        #cursor { position: absolute; left: 0; top: 0; width: 34px }
        #ring { position: absolute; width: 60px; height: 60px; margin: -30px; border: 6px solid #241409;
                outline: 2px solid #fff; border-radius: 50%; opacity: 0 }
        #caption { position: absolute; inset: auto 0 0; height: ${STAGE.height - Math.round(DESK.height * FIT)}px;
                   display: grid; place-content: center; background: #fff; font-size: 34px; font-weight: 700 }
        #caption::before { content: ""; position: absolute; inset: -9px 0 auto; height: 10px; background: #fff;
                           mask: conic-gradient(from 135deg at top, #0000, #000 1deg 89deg, #0000 90deg) 50% / 20px 100% }
        #card { position: absolute; inset: 0; background: #f5a800; font-size: 36px; line-height: 1.45 }
        #card .roll { position: absolute; bottom: 0; left: 50%; translate: -50%; width: 1100px; max-width: none;
                      padding: 60px 90px 100px }
        #card h1 { font-size: 130px; line-height: 1; margin: 0 0 34px }
      </style>
      <div id="camera"><img id="picture" alt="" /><div id="ring"></div>
        <svg id="cursor" viewBox="0 0 24 24"><path d="M4 2l15 12-7 1 4 7-3 1.500-4-7-5 5z" fill="#241409" stroke="#fff" stroke-width="1.500"/></svg></div>
      <div id="caption"></div><div id="card"></div>`,
  }),
);
await stage.goto(`${SITE}/stage.html`);
await stage.waitForFunction(() => getComputedStyle(document.documentElement).getPropertyValue("--color-counter"));
await stage.evaluate(() =>
  Promise.all(
    ["900 80px 'Doto Variable'", "400 30px 'Sometype Mono Variable'", "700 30px 'Sometype Mono Variable'"].map((font) =>
      document.fonts.load(font),
    ),
  ),
);

const frames = [];
let time = 0;
const state = { x: 760, y: 420, zoom: 1, left: 0, top: 0 };

/** Takes a new picture of the desk. Only needed after something changed there. */
async function look() {
  const picture = (await desk.screenshot({ type: "jpeg", quality: 92 })).toString("base64");
  await stage.evaluate(async (data) => {
    const image = document.getElementById("picture");
    image.src = `data:image/jpeg;base64,${data}`;
    await image.decode();
  }, picture);
}

async function hold(seconds) {
  // The camera never shows anything beside the desk.
  const left = Math.min(Math.max(state.left, 0), DESK.width - DESK.width / state.zoom);
  const top = Math.min(Math.max(state.top, 0), DESK.height - DESK.height / state.zoom);
  await stage.evaluate(
    ({ x, y, zoom, left, top }) => {
      document.getElementById("camera").style.transform = `scale(${zoom}) translate(${-left}px, ${-top}px)`;
      document.getElementById("cursor").style.transform = `translate(${x - 6}px, ${y - 3}px)`;
      Object.assign(document.getElementById("ring").style, { left: `${x}px`, top: `${y}px` });
    },
    { ...state, left, top, zoom: state.zoom * FIT },
  );
  const file = join(FRAMES, `${String(frames.length).padStart(5, "0")}.jpg`);
  await stage.screenshot({ path: file, type: "jpeg", quality: 93 });
  frames.push([file, seconds]);
  time += seconds;
}

const ease = (part) => (part < 0.5 ? 4 * part ** 3 : 1 - (-2 * part + 2) ** 3 / 2);

/** Moves the camera, the cursor and the page of the desk ("scroll") at the same time. */
async function glide({ scroll, ...to }, seconds) {
  const from = { ...state };
  const start = await desk.evaluate(() => scrollY);
  const count = Math.max(1, Math.round(seconds * FPS));
  for (let i = 1; i <= count; i++) {
    for (const key of Object.keys(to)) state[key] = from[key] + (to[key] - from[key]) * ease(i / count);
    if (scroll !== undefined) {
      await desk.evaluate((y) => scrollTo(0, y), Math.round(start + (scroll - start) * ease(i / count)));
      await look();
    }
    await hold(seconds / count);
  }
}

async function middle(target, dx = 0.5, dy = 0.5) {
  const box = await target.boundingBox();
  return { x: box.x + box.width * dx, y: box.y + box.height * dy };
}

const moveTo = async (target, seconds = 0.8, dx, dy) => glide(await middle(target, dx, dy), seconds);

async function click(target) {
  await moveTo(target);
  await desk.mouse.move(state.x, state.y);
  for (let i = 0; i < 6; i++) {
    await stage.evaluate((part) => {
      Object.assign(document.getElementById("ring").style, { opacity: 1 - part, transform: `scale(${0.4 + part})` });
    }, i / 5);
    if (i === 2) {
      await desk.mouse.click(state.x, state.y);
      await desk.waitForTimeout(60);
      await look();
    }
    await hold(1 / 30);
  }
}

/** Presses "Pay" and films how the receipt comes out of the machine. */
async function pay(amount) {
  await click(button("Pay"));
  await isTrue(receipt.getByRole("heading", { name: amount }));
  const length = await receipt.evaluate((paper) => {
    const [move] = paper.getAnimations();
    if (!move) throw new Error("The receipt is not printed, it is only there");
    return move.effect.getComputedTiming().duration;
  });
  for (let now = 0; now <= length; now += 1000 / FPS) {
    await receipt.evaluate((paper, ms) => (paper.getAnimations()[0].currentTime = ms), now);
    await look();
    await hold(1 / FPS);
  }
  await receipt.evaluate((paper) => paper.getAnimations().forEach((move) => move.finish()));
  await look();
}

async function say(text) {
  await stage.evaluate((words) => (document.getElementById("caption").textContent = words), text);
}

async function card(html, seconds) {
  await stage.evaluate((content) => {
    const element = document.getElementById("card");
    element.innerHTML = content;
    element.style.display = content ? "" : "none";
  }, html);
  if (seconds) await hold(seconds);
}

const paper = (title, text) => `<div class="roll torn-top"><h1 class="dots">${title}</h1><div>${text}</div></div>`;
const button = (name) => desk.getByRole("button", { name, exact: true });
const receipt = desk.locator("#receipt");
const stamp = (words) => receipt.locator("strong.stamp").filter({ hasText: new RegExp(`^${words}$`) });
const isTrue = (locator) => locator.waitFor({ timeout: 5000 });
/** What the caption talks about must really be on the screen: above the machine and inside the picture. */
async function isInView(locator) {
  await isTrue(locator);
  const box = await locator.boundingBox();
  const machine = await desk.locator("#machine").boundingBox();
  if (box.y < 0 || box.y + box.height > machine.y) throw new Error(`Not on the screen: ${locator}`);
}

await look();
await card(paper("FraudShield", "It stops stolen cards<br />while the payment is happening.<br />One minute at the review desk."), 3.2);
copyFileSync(frames[0][0], join(OUT, "poster.jpg"));
await card("");

await say("This is the review desk. Let's make a payment.");
await hold(2.8);
await click(button("Usual groceries"));
await hold(0.6);
await pay(/^₹4,671\.90$/);
await isInView(stamp("Approved"));
await say("A usual amount, in a usual shop: approved.");
await hold(3.8);

await say("Now the same card pays ₹85,500 online, at 11 at night.");
await click(button("₹85,500 online at night"));
await hold(1.4);
await pay("₹85,500.00");
await isInView(stamp("Stopped"));
await say("Stopped. The payment did not go through.");
await hold(3.8);

const amount = receipt.getByText("The amount is 12.4 times the usual one");
await say("It always says why. Here: 12 times the usual amount, late at night.");
await glide({ zoom: 1.45, left: 233, top: 180 }, 1);
await isInView(amount);
await moveTo(amount, 0.7, 0.9, 0.7);
await hold(1.6);
await isInView(receipt.getByText("It happened at 23:"));
await moveTo(receipt.getByText("It happened at 23:"), 0.5, 0.9, 0.7);
await hold(1.4);

await say("A transformer read this card's last 50 payments, in order.");
const tape = receipt.locator("svg").first();
await isTrue(receipt.getByRole("heading", { name: "This card's last 50 payments" }));
const tapeAt = await tape.evaluate((drawing) => drawing.getBoundingClientRect().top + scrollY);
await glide({ zoom: 1.45, left: 233, top: 40, scroll: tapeAt - 160 }, 1);
await isInView(tape);
await moveTo(tape, 0.6, 0.3, 0.8);
const box = await tape.boundingBox();
const steps = Math.round(1.7 * FPS);
for (let i = 0; i <= steps; i++) {
  state.x = box.x + box.width * (0.3 + (0.66 * i) / steps);
  await desk.mouse.move(state.x, state.y);
  await look();
  await hold(1.7 / (steps + 1));
}
await hold(1.4);

await say("When the model is not sure, a person decides.");
await glide({ zoom: 1, left: 0, top: 0, scroll: 0 }, 1);
await click(desk.getByRole("region", { name: "A person checks" }).getByRole("button", { name: "₹99,943.20" }));
await isTrue(receipt.getByRole("heading", { name: "₹99,943.20" }));
await isInView(stamp("A person checks"));
await look();
await hold(3);
await say("The reasons and the history are right there.");
await glide({ zoom: 1.3, left: 173, top: 20, scroll: 330 }, 1.4);
await hold(2);
await say("The answer is a stub at the end of the receipt.");
const end = await desk.evaluate(() => document.documentElement.scrollHeight - innerHeight);
await glide({ zoom: 1.3, left: 173, top: 90, scroll: end }, 0.9);
await isInView(button("No, mark as fraud"));
await click(receipt.getByLabel("Note (optional)"));
for (const letter of "Called the owner, not their payment") {
  await desk.keyboard.type(letter);
  await look();
  await hold(1.4 / 30);
}
await hold(0.4);
await click(button("No, mark as fraud"));
await isTrue(receipt.getByText("Marked as fraud by you"));
await desk.waitForTimeout(150);
await isInView(receipt.getByText("Marked as fraud by you"));
await look();
await say("Saved once, and nobody can change it later.");
await hold(3.4);

await card(
  paper(
    "Try it yourself",
    "The review desk is on this page.<br />In the test months FraudShield found 95% of the fraud, and wrongly stopped fewer than 1 of every 1,000 honest payments.",
  ),
  5.5,
);
await browser.close();

if (time < 50 || time > 60) throw new Error(`The film must take 50 to 60 seconds, not ${time.toFixed(1)}`);
const list = frames.map(([file, seconds]) => `file '${file}'\nduration ${seconds.toFixed(5)}`).join("\n");
writeFileSync(join(FRAMES, "list.txt"), `${list}\nfile '${frames.at(-1)[0]}'\n`); // ffmpeg needs the last one twice
const quiet = ["-loglevel", "error", "-y"];
const input = ["-f", "concat", "-safe", "0", "-i", join(FRAMES, "list.txt")];
const video = ["-vf", `fps=30,scale=1920:1080,format=yuv420p`, "-c:v", "libx264", "-preset", "slow", "-crf", "23"];
execFileSync("ffmpeg", [...quiet, ...input, ...video, "-t", time.toFixed(2), "-movflags", "+faststart", join(OUT, "demo.mp4")]);
rmSync(FRAMES, { recursive: true, force: true });

console.log(`${time.toFixed(1)} seconds, ${frames.length} pictures`);
