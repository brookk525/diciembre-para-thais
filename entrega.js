'use strict';
window.brookPlayer = new Audio();
const frame = document.querySelector('iframe');
const notice = document.querySelector('#aviso');
const retry = document.querySelector('#retry');
const invitation = location.hash.slice(1);
const encoder = new TextEncoder();
const decoder = new TextDecoder();
let calendar;
let parcel;
let firstHandoff = true;

async function download(file) {
  const response = await fetch(file, {credentials: 'omit', referrerPolicy: 'no-referrer'});
  if (!response.ok) throw new Error('Entrega interrumpida');
  return response.arrayBuffer();
}

async function unpack(bytes, credential) {
  const master = await crypto.subtle.importKey('raw', encoder.encode(credential), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey({
    name: 'PBKDF2', salt: bytes.slice(0, 16), iterations: 600000, hash: 'SHA-256'
  }, master, {name: 'AES-GCM', length: 256}, false, ['decrypt']);
  const plain = await crypto.subtle.decrypt({name: 'AES-GCM', iv: bytes.slice(16, 28)}, key, bytes.slice(28));
  return JSON.parse(decoder.decode(plain));
}

function prepare(files) {
  const urls = new Map();
  function asset(name) {
    if (urls.has(name)) return urls.get(name);
    const file = files[name];
    if (!file) return name;
    let data;
    if (file.base64 !== undefined) data = Uint8Array.from(atob(file.base64), c => c.charCodeAt(0));
    else if (file.type === 'text/css') {
      data = file.text.replace(/url\("(?!data:)([^"]+)"\)/g, (_, path) => 'url("' + asset(path) + '")');
    } else data = file.text;
    const url = URL.createObjectURL(new Blob([data], {type: file.type}));
    urls.set(name, url);
    return url;
  }
  function page(name, handoff = false) {
    const html = files[name].text.replace(/\b(src|href)="([^"]+)"/g, (original, attr, path) => {
      if (!files[path] || path.endsWith('.html')) return original;
      return attr + '="' + asset(path) + '"';
    });
    const bridge = '<meta name="referrer" content="no-referrer"><script>window.brookPlayer = parent.brookPlayer; window.calendarAsset = parent.calendarAsset; window.signedDelivery = ' + handoff + ';<\/script>';
    frame.srcdoc = html.replace('<head>', '<head>' + bridge);
    frame.hidden = false;
  }
  return {asset, page};
}

function showCalendar(page) {
  // A visit saved in browser history must also respect the puzzle's opening day.
  if (page === 'puzle.html' && Date.now() < new Date(2026, 11, 3).getTime()) page = 'index.html';
  calendar.page(page, page === 'index.html' && firstHandoff);
  if (page === 'index.html') firstHandoff = false;
}
window.signDelivery = async password => {
  if (!parcel) parcel = await download('sobre.bin');
  const files = await unpack(parcel, invitation + '\0' + password);
  calendar = prepare(files);
  window.calendarAsset = calendar.asset;
  showCalendar('index.html');
};
frame.addEventListener('load', () => {
  if (!calendar || !frame.contentDocument) return;
  frame.contentDocument.addEventListener('click', event => {
    const link = event.target.closest('a[href]');
    if (!link || link.hasAttribute('download')) return;
    const href = link.getAttribute('href');
    if (href === 'puzle.html' || href === 'index.html') {
      event.preventDefault();
      history.pushState({page: href}, '');
      showCalendar(href);
    } else if (/^https?:/i.test(href)) {
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
    }
  });
});
window.addEventListener('popstate', event => {
  if (calendar) showCalendar(event.state?.page === 'puzle.html' ? 'puzle.html' : 'index.html');
});
async function start() {
  retry.hidden = true;
  if (!/^[\w-]{43}$/.test(invitation)) {
    notice.textContent = 'Abre el enlace completo de tu invitación para recibir el sobre.';
    return;
  }
  try {
    const arrival = prepare(await unpack(await download('llegada.bin'), invitation));
    window.calendarAsset = arrival.asset;
    arrival.page('index.html');
  } catch {
    notice.textContent = 'No se ha podido abrir la entrega. Comprueba el enlace y la conexión.';
    retry.hidden = false;
  }
}
retry.onclick = start;
start();
window.addEventListener('hashchange', () => {
  if (location.hash.slice(1) !== invitation) location.reload();
});
