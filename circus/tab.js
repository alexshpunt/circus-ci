// The half in a chat of Circus: a tab of the side panel with the page, for a chat that works on Circus as a whole or on this tool.
const FOLDER = /(^|\/)circus((\/|-)ci(\/.*)?)?\/?$/;
const ICON = `<svg xmlns="http://www.w3.org/2000/svg" class="color-icon" viewBox="1 1 14 14" aria-hidden="true"><defs><linearGradient id="speed-dial" x1="2" y1="2" x2="13" y2="14" gradientUnits="userSpaceOnUse"><stop stop-color="#ffc36b"/><stop offset="1" stop-color="#d9731a"/></linearGradient></defs><path fill="url(#speed-dial)" d="M8 2.5a6.5 6.5 0 0 0-5.3 10.3c.3.4.7.7 1.2.7h8.2c.5 0 .9-.3 1.2-.7A6.5 6.5 0 0 0 8 2.5z"/><path fill="none" stroke="#fff" stroke-width="1.5" stroke-linecap="round" d="M8 9.8l2.6-3.4"/><circle cx="8" cy="9.8" r="1.3" fill="#fff"/></svg>`;
const STYLES = `
.speed-tab {display:flex;flex-direction:column}
.speed-tab>.speed-note {display:grid;gap:8px;justify-items:center;padding:24px;text-align:center}
.speed-tab [hidden] {display:none}
`;

export default function showSpeed(circus) {
  const {webPages, chat} = circus;
  let tab, place, note, words, again;
  let openServer, server, address, page, isWanted = false, isCovered = false;

  function addTab() {
    if (tab || !FOLDER.test(chat.folder ?? '')) return;
    circus.addStyles(STYLES);
    tab = circus.addTab({name: 'Speed', icon: ICON, open});
    [place, note, words, again] = ['div', 'div', 'span', 'button'].map(name => document.createElement(name));
    tab.box.classList.add('speed-tab');
    note.className = 'speed-note';
    Object.assign(again, {type: 'button', className: 'minibtn', textContent: 'Try again', title: 'Try again'});
    again.addEventListener('click', start);
    note.append(words, again);
    tab.box.append(note, place);
  }
  /** Without a text the page shows. canRetry: the user can do something about it. */
  function tell(text, canRetry = false) {
    isCovered = !!text;
    note.hidden = !text;
    words.textContent = text ?? '';
    again.hidden = !canRetry;
  }

  function open() {
    tab.open();
    isWanted = true;
    if (!page) start();
  }
  function start() {
    if (!webPages) return tell('The page shows only in the Windows app of Circus.');
    tell('Starting the server of the page…');
    // After a restart of Circus the tab is there before the half in the window.
    if (!openServer) return;
    server?.close();
    server = openServer((next, error) => {
      // The user closed the tab before the page was there.
      if (!tab.isOpen()) return stop();
      if (error) return tell('The server of the page did not start. ' + error.message, true);
      address = next;
      load();
    });
  }
  function load() {
    page ??= webPages.connect(place, {
      // The user can comment and draw on the page.
      comments: {tab},
      aside: () => isCovered,
      onState({loading, failed}) {
        if (!loading) failed ? tell('The server of the page does not answer.', true) : tell();
      },
      // The tab left the document, and the page went with it.
      onClose: stop
    });
    page.go(`${address}/?theme=${document.documentElement.dataset.theme === 'ink' ? 'dark' : 'light'}`);
  }
  function stop() {
    server?.close();
    server = page = undefined;
    isWanted = false;
  }

  circus.fromWindow(value => {
    openServer = value.openServer;
    if (isWanted && !server) start();
  });
  addTab();
  // The user can choose the folder of a new chat until the first message, and the side panel comes with it.
  circus.on('answers', addTab);
}
