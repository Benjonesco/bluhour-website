/* The other end of seal_pin() in bluhour-remote.py: opens boards/<board>/factory-pin.json with the owner's key.
   For the units page (browser) and node. seed, pub: the 32-byte Ed25519 seed the page makes from the passphrase, and its public key (ADMIN_KEY).
     openPin(seed, pub, board, record) -> Promise of the 6 digits; rejects when it is not for this key or board, or was changed. */
(function (root) {
  const P = 2n ** 255n - 19n, S = () => (root.crypto || globalThis.crypto).subtle, enc = new TextEncoder();
  const mod = x => ((x % P) + P) % P, un64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const pow = (b, e) => { let r = 1n; for (b = mod(b); e; e >>= 1n, b = b * b % P) if (e & 1n) r = r * b % P; return r; };
  const num = b => b.reduceRight((n, x) => n << 8n | BigInt(x), 0n);
  const bytes = n => Uint8Array.from({ length: 32 }, (_, i) => Number(n >> BigInt(8 * i) & 255n));
  const join = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };
  function x25519(k, u) {                                   /* RFC 7748 */
    const s = Uint8Array.from(k); s[0] &= 248; s[31] = s[31] & 127 | 64; const n = num(s), x1 = num(u) & (1n << 255n) - 1n;
    let x2 = 1n, z2 = 0n, x3 = x1, z3 = 1n;
    for (let t = 254n; t >= 0n; t--) {
      const bit = n >> t & 1n; if (bit) [x2, z2, x3, z3] = [x3, z3, x2, z2];
      const A = x2 + z2, B = mod(x2 - z2), AA = A * A % P, BB = B * B % P, E = mod(AA - BB), DA = mod(x3 - z3) * A % P, CB = (x3 + z3) * B % P;
      x3 = (DA + CB) ** 2n % P; z3 = x1 * (mod(DA - CB) ** 2n % P) % P; x2 = AA * BB % P; z2 = E * (AA + 121665n * E) % P;
      if (bit) [x2, z2, x3, z3] = [x3, z3, x2, z2];
    }
    return bytes(x2 * pow(z2, P - 2n) % P);
  }
  const hmac = async (hash, key, data) => new Uint8Array(await S().sign('HMAC', await S().importKey('raw', key, { name: 'HMAC', hash }, false, ['sign']), data));
  async function openPin(seed, pub, board, r) {
    if (!r || r.v !== 1 || String(r.serial) !== board.toUpperCase()) throw new Error('This is not the PIN of ' + board + '.');
    const epk = un64(r.epk), ct = un64(r.ct), tag = un64(r.tag);
    const a = new Uint8Array(await S().digest('SHA-512', seed)).slice(0, 32);
    const k = await hmac('SHA-512', x25519(a, epk), join(enc.encode('bluhour-sticker-pin-v1\n' + board.toUpperCase() + '\n'), epk, pub));
    const want = await hmac('SHA-256', k.slice(32), ct); let bad = want.length ^ tag.length; want.forEach((x, i) => { bad |= x ^ tag[i]; });
    const pin = new TextDecoder().decode(ct.map((x, i) => x ^ k[i])).replace(/\0+$/, '');
    if (bad || !/^\d{6}$/.test(pin)) throw new Error('This PIN was not made for your key.');
    return pin;
  }
  openPin.x25519 = x25519; openPin.hmac = hmac; openPin.join = join;      /* seal_net.js uses them too */
  root.openPin = openPin; if (typeof module !== 'undefined') module.exports = { openPin, x25519 };
})(typeof window !== 'undefined' ? window : globalThis);
