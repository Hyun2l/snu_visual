// 화면을 HTML 문자열로 만든 뒤, 이미 있는 DOM과 비교해 바뀐 곳만 고친다.
// 요소를 통째로 갈아 끼우지 않으므로 지도·이미지·애니메이션이 깜빡이지 않는다.
// data-k 가 있는 요소는 같은 키끼리 맞춘다 (화면이 바뀌면 새로 만들어 애니메이션을 다시 튼다).
(function () {
  const H = []; // 이번 렌더에서 쓰는 이벤트 함수
  let bound = [];

  // 이벤트 연결: ev({ click: fn, mouseenter: fn }) → data-ev="click:0|mouseenter:1"
  function ev(map) {
    const parts = [];
    for (const type in map) { if (typeof map[type] === 'function') { H.push(map[type]); parts.push(type + ':' + (H.length - 1)); } }
    return parts.length ? ' data-ev="' + parts.join('|') + '"' : '';
  }

  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ESC[c]); }

  function keyOf(n) { return n.nodeType === 1 ? n.getAttribute('data-k') : null; }

  function syncAttrs(a, b) {
    const ba = b.attributes;
    for (let i = a.attributes.length - 1; i >= 0; i--) {
      const name = a.attributes[i].name;
      if (!b.hasAttribute(name)) a.removeAttribute(name);
    }
    for (let i = 0; i < ba.length; i++) {
      const { name, value } = ba[i];
      if (a.getAttribute(name) !== value) a.setAttribute(name, value);
    }
    if (a.tagName === 'INPUT') {
      const v = b.getAttribute('value') || '';
      if (a.value !== v) a.value = v;
    }
  }

  function morph(a, b) {
    if (a.nodeType !== b.nodeType || a.nodeName !== b.nodeName || keyOf(a) !== keyOf(b)) {
      a.parentNode.replaceChild(b, a);
      return;
    }
    if (a.nodeType === 3 || a.nodeType === 8) { if (a.nodeValue !== b.nodeValue) a.nodeValue = b.nodeValue; return; }
    syncAttrs(a, b);
    morphKids(a, b);
  }

  function morphKids(a, b) {
    const olds = Array.from(a.childNodes);
    const keyed = new Map();
    olds.forEach((n) => { const k = keyOf(n); if (k != null) keyed.set(k, n); });
    const used = new Set();
    let p = 0;
    const news = Array.from(b.childNodes);
    news.forEach((nb, i) => {
      const k = keyOf(nb);
      let cand = null;
      if (k != null) cand = keyed.get(k) || null;
      else {
        while (p < olds.length && (used.has(olds[p]) || keyOf(olds[p]) != null)) p++;
        if (p < olds.length) cand = olds[p++];
      }
      const at = a.childNodes[i] || null;
      if (cand && !used.has(cand)) {
        used.add(cand);
        if (cand !== at) a.insertBefore(cand, at);
        morph(cand, nb);
      } else {
        a.insertBefore(nb, at);
      }
    });
    while (a.childNodes.length > news.length) a.removeChild(a.lastChild);
  }

  function bind(root) {
    bound.forEach((el) => { if (!el.isConnected || !el.hasAttribute('data-ev')) { (el._evt || []).forEach((t) => { el['on' + t] = null; }); el._evt = []; } });
    const now = [];
    root.querySelectorAll('[data-ev]').forEach((el) => {
      const types = [];
      el.getAttribute('data-ev').split('|').forEach((pair) => {
        const [t, i] = pair.split(':');
        el['on' + t] = H[+i];
        types.push(t);
      });
      (el._evt || []).forEach((t) => { if (types.indexOf(t) < 0) el['on' + t] = null; });
      el._evt = types;
      now.push(el);
    });
    bound = now;
  }

  const tpl = document.createElement('template');
  function patch(root, build) {
    H.length = 0;
    tpl.innerHTML = build();
    morphKids(root, tpl.content);
    bind(root);
  }

  window.UI = { ev, esc, patch };
})();
