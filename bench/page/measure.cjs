// Measures the page of one commit in Chromium. It runs in the checkout of this commit and uses the stand-in of its own checks:
// node measure.cjs. Prints the values as JSON. With PROFILE=<file> it also saves the processor profile.
const {writeFileSync} = require('node:fs');
const {createRequire} = require('node:module');
const {join} = require('node:path');
const own = createRequire(join(process.cwd(), 'checks/lib/index.cjs'));
const {chromium} = own('./browser.cjs');
const {createDisk, openWithDisks, openChat} = own('./disk-app.cjs');

const FOLDER = '/home/ada/shop';
/** The agent host gives a chat in pages of this size. */
const PAGE = 100;
/** Between two samples of the profiler, in microseconds. */
const INTERVAL = 200;
const MESSAGES = 600, STEPS = 150;
const time = '2026-01-05T10:00:00.000Z';
const PARAGRAPH = 'The **shop** keeps `each order` in a [file](src/pay.js:3), so nothing is lost when *the lamp* goes out.\n\n';
const answerOf = number => `## Part ${number}\n\n${PARAGRAPH.repeat(3)}- one\n- two\n\n| Lamp | Price |\n| --- | --- |\n| Desk | ${number} |\n\n\`\`\`js\nconst part = ${number};\nif (part) send({part, name: 'lamp'});\n\`\`\`\n\n`;
const talk = Array.from({length: MESSAGES}, (_, at) => at % 2 ? {from_user: false, text: answerOf(at), time} : {from_user: true, text: 'Go on with part ' + (at + 1), time});
const STREAMED = Array.from({length: 12}, (_, at) => answerOf(at)).join('').match(/[\s\S]{1,24}/g);

/** Ends the profile. Each function gets the text of its line. */
async function readProfile(client) {
  const {profile} = await client.send('Profiler.stop'), scripts = new Map();
  client.on('Debugger.scriptParsed', ({scriptId, startLine}) => scripts.set(scriptId, {startLine}));
  await client.send('Debugger.enable');
  for (const {callFrame} of profile.nodes) {
    const script = scripts.get(callFrame.scriptId);
    if (!script) continue;
    script.lines ??= (await client.send('Debugger.getScriptSource', {scriptId: callFrame.scriptId})).scriptSource.split('\n');
    callFrame.line = script.lines[callFrame.lineNumber - script.startLine];
  }
  return profile;
}

(async () => {
  const browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH}), result = {};
  try {
    const page = await browser.newPage({viewport: {width: 1400, height: 900}});
    page.setDefaultTimeout(60_000);
    page.on('pageerror', error => console.error('The page failed: ' + error.message));
    await openWithDisks(page, {disks: {'': createDisk(FOLDER, {'src/pay.js': 'pay();\n'.repeat(20)})}, part: PAGE,
      talks: {long: talk, other: [{from_user: true, text: 'Hi', time}, {from_user: false, text: 'Hello from the lamp', time}]}});
    const client = await page.context().newCDPSession(page);
    await client.send('Performance.enable');
    if (process.env.PROFILE) {
      await client.send('Profiler.enable');
      await client.send('Profiler.setSamplingInterval', {interval: INTERVAL});
      await client.send('Profiler.start');
    }
    const metric = async name => (await client.send('Performance.getMetrics')).metrics.find(metric => metric.name === name).value;

    /** Runs the work and adds how busy the page was, in ms. */
    async function measure(name, work) {
      const before = await metric('TaskDuration');
      await work();
      result[`processor to ${name}, ms`] = 1000 * (await metric('TaskDuration') - before);
    }
    /** Opens a chat, and resolves with the ms until its last text is on the screen. */
    async function open(session, text) {
      const start = performance.now();
      await openChat(page, {title: session, session, folder: FOLDER});
      await page.frameLocator('iframe:visible').locator('.response', {hasText: text}).last().waitFor();
      await page.evaluate(() => new Promise(done => requestAnimationFrame(() => setTimeout(done))));
      return performance.now() - start;
    }
    const last = 'const part = ' + (MESSAGES - 1);

    await measure('open a long chat', async () => {
      result['open a long chat, ms'] = await open('long', last);
    });
    await measure('open another chat and come back', async () => {
      await open('other', 'Hello from the lamp');
      result['come back to a long chat, ms'] = await open('long', last);
    });

    // Runs in the chat: moves a bit with each frame, up to the first message and down again, and gives the time of each frame.
    const scroll = () => page.frameLocator('iframe:visible').locator('#chat').evaluate(async (box, first) => {
      const frames = [], next = () => new Promise(requestAnimationFrame);
      let before = await next();
      const step = async by => {
        box.scrollTop += by;
        const now = await next();
        frames.push(now - before);
        before = now;
      };
      for (let still = 0; still < 60;) {
        await step(-700);
        still = box.scrollTop > 0 ? 0 : still + 1;
      }
      if (!box.textContent.includes(first)) throw new Error('The first message of the chat did not come.');
      while (box.scrollTop + box.clientHeight < box.scrollHeight - 2) await step(1400);
      return frames;
    }, 'Go on with part 1');
    const tellFrames = (name, frames) => {
      frames.sort((one, other) => one - other);
      result[`frame while ${name}, 95 of 100, ms`] = frames[Math.floor(frames.length * 0.95)];
      result[`longest frame while ${name}, ms`] = frames.at(-1);
    };
    await measure('scroll a long chat', async () => tellFrames('scrolling', await scroll()));

    const tell = update => page.evaluate(update => tell('long', update), update);
    await tell({sessionUpdate: 'user_message', messageId: 'more', content: [{type: 'text', text: 'More'}]});
    await tell({sessionUpdate: 'state_update', state: 'running'});
    await measure(`show ${STEPS} steps of an agent`, () => page.evaluate(async count => {
      for (let at = 0; at < count; at++) {
        const id = {sessionUpdate: 'tool_call_update', toolCallId: 'step' + at};
        tell('long', {...id, title: 'Run', kind: 'execute', status: 'in_progress', rawInput: {command: 'npm test ' + at}});
        await new Promise(resolve => setTimeout(resolve, 8));
        tell('long', {...id, status: 'completed', content: [{type: 'content', content: {type: 'text', text: 'ok\n'.repeat(40)}}]});
        await new Promise(resolve => setTimeout(resolve, 8));
      }
    }, STEPS));
    await measure('stream an answer', async () => tellFrames('streaming', await page.evaluate(async parts => {
      const frames = [];
      let isOver = false, before = performance.now();
      requestAnimationFrame(function look(now) {
        frames.push(now - before);
        before = now;
        if (!isOver) requestAnimationFrame(look);
      });
      for (const text of parts) {
        tell('long', {sessionUpdate: 'agent_message_chunk', messageId: 'streamed', content: {type: 'text', text}});
        await new Promise(resolve => setTimeout(resolve, 16));
      }
      isOver = true;
      return frames;
    }, STREAMED)));
    if (process.env.PROFILE) writeFileSync(process.env.PROFILE, JSON.stringify({...await readProfile(client), interval: INTERVAL}));
    await client.send('HeapProfiler.collectGarbage');
    result['memory of the scripts, MB'] = await metric('JSHeapUsedSize') / 1e6;
    result['elements of the page'] = await metric('Nodes');
  } finally {
    await browser.close();
  }
  console.log(JSON.stringify(result, null, 2));
})().catch(error => {
  console.error(error);
  process.exit(1);
});
