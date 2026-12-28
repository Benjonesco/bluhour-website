/* The other end of seal_login() in bluhour-remote.py: opens boards/<board>/login.json with the owner's key. Needs open_pin.js.
   For the units page (browser) and node. seed, pub: as for openPin.
     openLogin(seed, pub, board, record) -> Promise of [{user, password, at, state}], newest first. More than one when a change was
     cut short: then one of them is the password. Rejects when a record is not for this key or board, or was changed. */
(function (root) {
  const pinLib = typeof module !== 'undefined' ? require('./open_pin.js').openPin : root.openPin, enc = new TextEncoder();
  const un64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  async function one(a, pub, board, r) {
    if (!r || r.v !== 1 || String(r.serial) !== board.toUpperCase()) throw new Error('This is not the password of ' + board + '.');
    const { x25519, hmac, join } = pinLib, epk = un64(r.epk), ct = un64(r.ct), tag = un64(r.tag);
    const k = await hmac('SHA-512', x25519(a, epk), join(enc.encode('bluhour-login-v1\n' + board.toUpperCase() + '\n' + r.user + '\n'), epk, pub));
    const want = await hmac('SHA-256', k, join(enc.encode('mac'), ct)); let bad = want.length ^ tag.length | ct.length ^ 128; want.forEach((x, i) => { bad |= x ^ tag[i]; });
    if (bad) throw new Error('This password was not filed for your key.');
    const stream = join(await hmac('SHA-512', k, join(enc.encode('text'), Uint8Array.of(0))), await hmac('SHA-512', k, join(enc.encode('text'), Uint8Array.of(1))));
    return { user: r.user, password: new TextDecoder().decode(ct.map((x, i) => x ^ stream[i])).replace(/\0+$/, ''), at: String(r.at || ''), state: r.state };
  }
  async function openLogin(seed, pub, board, r) {
    const a = new Uint8Array(await crypto.subtle.digest('SHA-512', seed)).slice(0, 32), out = [];
    for (let n = 0; r && r.v === 1 && n < 5; n++, r = r.before) out.push(await one(a, pub, board, r));
    if (!out.length) throw new Error('No password is filed for ' + board + '.');
    return out;
  }
  root.openLogin = openLogin; if (typeof module !== 'undefined') module.exports = { openLogin };
})(typeof window !== 'undefined' ? window : globalThis);
