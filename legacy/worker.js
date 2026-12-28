// Worker for the old asterism.adityapandya.com address.
// Marketing pages redirect to the Plainhand site. The browser editor stays
// served here because drafts live in localStorage, which is per origin, so
// people using the old address must keep reaching their saved drafts.
const NEW_ORIGIN = 'https://plainhand.adityapandya.com';
const NOTICE_JS_PATH = '/app/moved-notice.js';
const NOTICE_CSS_PATH = '/app/moved-notice.css';

const NOTICE_CSS = `
.moved-notice{position:fixed;left:12px;right:12px;bottom:12px;z-index:2147483000;display:flex;gap:12px;align-items:flex-start;max-width:640px;margin:0 auto;padding:12px 14px;border:1px solid #8886;border-radius:10px;background:#fffdf8;color:#1d1d1b;font:14px/1.45 system-ui,-apple-system,sans-serif;box-shadow:0 6px 24px #0003}
.moved-notice a{color:inherit;text-decoration:underline}
.moved-notice button{flex:none;margin-left:auto;padding:4px 10px;border:1px solid #8886;border-radius:6px;background:transparent;color:inherit;font:inherit;cursor:pointer}
@media (prefers-color-scheme:dark){.moved-notice{background:#222220;color:#f1efe8}}
/* On a phone the formatting tools are at the bottom. The notice goes on top there, and the editor moves down instead of being covered. */
@media (max-width:639px) and (hover:none),(max-width:639px) and (pointer:coarse){
body:has(>.moved-notice){display:flex;flex-direction:column}
body:has(>.moved-notice)>#app{flex:1;min-height:0}
body:has(>.moved-notice)>.moved-notice{position:static;z-index:auto;order:-1;flex:none;margin:8px}
}
/* The keyboard leaves room for the editor alone. The notice is back when the keyboard closes. */
@media (max-width:639px) and (max-height:480px) and (hover:none),(max-width:639px) and (max-height:480px) and (pointer:coarse){
.moved-notice{display:none}
}
`;

const NOTICE_JS = `(function () {
  var KEY = 'plainhand.movedNoticeDismissed';
  try { if (localStorage.getItem(KEY) === '1') return; } catch (e) {}
  var box = document.createElement('div');
  box.className = 'moved-notice';
  box.setAttribute('role', 'status');
  var text = document.createElement('p');
  text.style.margin = '0';
  text.appendChild(document.createTextNode('Asterism is now Plainhand and has moved to '));
  var link = document.createElement('a');
  link.href = 'https://plainhand.adityapandya.com/app/';
  link.textContent = 'plainhand.adityapandya.com';
  text.appendChild(link);
  text.appendChild(document.createTextNode('. Drafts saved in this browser stay at this address until you copy them across.'));
  var close = document.createElement('button');
  close.type = 'button';
  close.textContent = 'Dismiss';
  close.addEventListener('click', function () {
    try { localStorage.setItem(KEY, '1'); } catch (e) {}
    box.remove();
  });
  box.appendChild(text);
  box.appendChild(close);
  document.body.appendChild(box);
})();
`;

function isApp(pathname) {
  return pathname === '/app' || pathname.startsWith('/app/');
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (!isApp(url.pathname)) {
      return Response.redirect(NEW_ORIGIN + url.pathname + url.search, 301);
    }
    if (url.pathname === NOTICE_JS_PATH) {
      return new Response(NOTICE_JS, { headers: { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-cache' } });
    }
    if (url.pathname === NOTICE_CSS_PATH) {
      return new Response(NOTICE_CSS, { headers: { 'content-type': 'text/css; charset=utf-8', 'cache-control': 'no-cache' } });
    }

    const response = await env.ASSETS.fetch(request);
    const type = response.headers.get('content-type') || '';
    if (!type.includes('text/html')) return response;
    return new HTMLRewriter()
      .on('head', { element(el) { el.append('<link rel="stylesheet" href="' + NOTICE_CSS_PATH + '">', { html: true }); } })
      .on('body', { element(el) { el.append('<script src="' + NOTICE_JS_PATH + '"></script>', { html: true }); } })
      .transform(response);
  },
};
