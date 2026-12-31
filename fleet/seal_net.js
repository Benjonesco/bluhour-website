/* The other end of net_open() in bluhour-remote.py: a network change (a Wi-Fi password may be in it) encrypted for one unit.
   For the units page (browser) and node. Needs open_pin.js first. key: the unit's own public key, from its report (32 bytes).
     sealNet(key, board, change) -> Promise of the text that goes in the signed command. Only that unit can open it. */
(function (root) {
  const { x25519, hmac, join } = typeof module !== 'undefined' ? require('./open_pin.js').openPin : root.openPin, enc = new TextEncoder();
  async function sealNet(key, board, change) {
    const e = (root.crypto || globalThis.crypto).getRandomValues(new Uint8Array(32)), nine = new Uint8Array(32); nine[0] = 9;
    const epk = x25519(e, nine), shared = x25519(e, key);
    if (key.length !== 32 || !shared.some(x => x)) throw new Error('This unit sent a key that cannot be used.');
    const text = enc.encode(JSON.stringify(change)); if (text.length > 256) throw new Error('That is too long.');
    const plain = new Uint8Array(256).fill(32); plain.set(text);
    const k = await hmac('SHA-512', shared, join(enc.encode('bluhour-net-v1\n' + board.toUpperCase() + '\n'), epk, key));
    const stream = join(...await Promise.all([0, 1, 2, 3].map(i => hmac('SHA-512', k, join(enc.encode('text'), Uint8Array.of(i))))));
    const ct = plain.map((x, i) => x ^ stream[i]), tag = (await hmac('SHA-256', k, join(enc.encode('mac'), ct))).slice(0, 16);
    return btoa(String.fromCharCode(...join(epk, tag, ct))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  root.sealNet = sealNet; if (typeof module !== 'undefined') module.exports = { sealNet };
})(typeof window !== 'undefined' ? window : globalThis);
