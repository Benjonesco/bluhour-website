/* The other end of seal() in bluhour-remote.py: opens a unit's live status, or a report carried by a phone, with the owner's key.
   Needs open_pin.js. For the units page (browser) and node. seed, pub: as for openPin.
     openLive(seed, pub, board, box, label) -> Promise of the object the unit sealed; rejects when it is not for this key or
     board, or was changed. label: "bluhour-live-v1" (when left out) or "bluhour-report-v1". */
(function (root) {
  const pinLib = typeof module !== 'undefined' ? require('./open_pin.js').openPin : root.openPin, enc = new TextEncoder(), S = () => (root.crypto || globalThis.crypto).subtle;
  const un64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  let known = [];                              /* the last few keys: a unit makes a new one once an hour, and working one out is slow */
  const be = (n, len) => { const o = new Uint8Array(len); for (let i = len - 1; i >= 0; i--) { o[i] = n % 256; n = Math.floor(n / 256); } return o; };
  async function openLive(seed, pub, board, box, label) {
    if (!box || box.v !== 1 || !Number.isSafeInteger(box.n) || box.n < 0) throw new Error('This is not a status.');
    const { x25519, hmac, join } = pinLib, epk = un64(box.epk), ct = un64(box.ct), tag = un64(box.tag), name = (label || 'bluhour-live-v1') + '\n' + board.toUpperCase() + '\n', id = name + box.epk;
    let k = (known.find(x => x.id === id && x.seed === seed) || {}).k;
    if (!k) {
      const a = new Uint8Array(await S().digest('SHA-512', seed)).slice(0, 32);
      k = await hmac('SHA-512', x25519(a, epk), join(enc.encode(name), epk, pub));
    }
    const num = be(box.n, 8), want = await hmac('SHA-256', k, join(enc.encode('mac'), num, ct)); let bad = want.length ^ tag.length; want.forEach((x, i) => { bad |= x ^ tag[i]; });
    if (bad) throw new Error('This status was not made for your key.');
    known = [{ id, seed, k }].concat(known.filter(x => x.id !== id)).slice(0, 40);
    const key = await S().importKey('raw', k, { name: 'HMAC', hash: 'SHA-512' }, false, ['sign']), out = new Uint8Array(ct.length), head = join(enc.encode('text'), num);
    const parts = await Promise.all(Array.from({ length: Math.ceil(ct.length / 64) }, (_, i) => S().sign('HMAC', key, join(head, be(i, 4)))));
    parts.forEach((p, i) => new Uint8Array(p).forEach((x, j) => { const at = i * 64 + j; if (at < ct.length) out[at] = ct[at] ^ x; }));
    return JSON.parse(new TextDecoder().decode(out));
  }
  openLive.forget = () => { known = []; };     /* on Lock */
  root.openLive = openLive; if (typeof module !== 'undefined') module.exports = { openLive };
})(typeof window !== 'undefined' ? window : globalThis);
