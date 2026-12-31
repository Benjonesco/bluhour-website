/* BluHour email layouts. buildEmail(d) turns the composer's fields into one finished HTML email:
   tables and inline styles only, because that is all mail programs agree on. Used by mail.js and by
   tools that need the same email outside the browser (it also loads in Node). */
(function (root) {
  'use strict';
  var SITE = 'https://bluhourdmx.com';
  var ART = SITE + '/assets/email/';
  var FONT = "'Helvetica Neue',Helvetica,Arial,sans-serif";
  var MARK_H = 30;   /* the footer mark, assets/email/mark.png, at 26 wide */
  var MONO = "'SFMono-Regular',Menlo,Consolas,'Courier New',monospace";
  var C = { night: '#07111D', navy: '#0B1A2B', panel: '#10253C', line: '#1E3A59', blue: '#3F7DFF', gold: '#F5A623', text: '#EAF1FB', soft: '#C3D1E6', muted: '#93A7C1' };

  var HEROES = [
    { id: 'hero-home', name: 'Home screen' }, { id: 'hero-3d', name: '3D view' }, { id: 'hero-design', name: 'Design' },
    { id: 'hero-sound', name: 'Sound' }, { id: 'hero-lab', name: 'Lab' }, { id: 'hero-faders', name: 'Faders' },
    { id: 'hero-overrides', name: 'Overrides' }, { id: 'hero-beams', name: 'Beams' }, { id: 'hero-sunset', name: 'Sunset' }
  ];

  /* What each kind of email starts with. Every field can be changed in the composer. */
  var TYPES = {
    product: { label: 'New product', topics: ['products'], eyebrow: 'New from BluHour', hero: 'hero-home',
      subject: 'Meet the new BluHour', headline: 'Meet the new BluHour.',
      body: 'Say what it is and who it is for in a sentence or two.\n\nThen one short paragraph on why it matters to a venue, church, studio or gym.',
      bulletsTitle: 'What you get', bullets: 'First highlight\nSecond highlight\nThird highlight',
      btnLabel: 'See what it does', btnUrl: SITE + '/features.html' },
    sale: { label: 'Sale', topics: ['sales'], eyebrow: 'Limited time', hero: 'hero-sunset',
      subject: 'A BluHour offer, this week only', headline: 'Light up your space for less.',
      body: 'Say what is on offer and who it is for.',
      offerBig: '15% off', offerSmall: 'every BluHour panel', offerCode: '', offerEnds: '',
      btnLabel: 'Book a demo', btnUrl: SITE + '/contact.html' },
    update: { label: 'Software update', topics: ['updates'], eyebrow: 'Software update', hero: 'hero-lab',
      subject: 'BluHour software update', headline: 'Your panel just got better.',
      body: 'One or two sentences on the headline change in this version.',
      bulletsTitle: 'What is new', bullets: 'First change\nSecond change\nThird change',
      btnLabel: 'Try it in the live demo', btnUrl: SITE + '/live-demo.html' },
    news: { label: 'News', topics: ['products', 'sales', 'updates'], eyebrow: 'BluHour news', hero: 'hero-beams',
      subject: 'News from BluHour', headline: 'What is new at BluHour.',
      body: 'Write your news here. Leave an empty line between paragraphs.',
      btnLabel: 'Visit the website', btnUrl: SITE + '/' },
    confirm: { label: 'Confirmation email', topics: [], eyebrow: 'One more step', hero: '',
      subject: 'Please confirm your BluHour subscription', headline: 'Confirm your email address.',
      body: 'Thanks for signing up for BluHour news. Press the button to confirm this is your address, and you are on the list.\n\nIf you did not ask for this, ignore this email and nothing more will arrive.',
      btnLabel: 'Yes, subscribe me', btnUrl: '{{ params.DOIurl }}' }
  };

  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function safeUrl(u) {
    u = String(u || '').trim();
    if (/^\{\{\s*[\w.]+\s*\}\}$/.test(u)) return u;                 /* a Brevo placeholder */
    return /^(https?:\/\/|mailto:)[^\s"<>]+$/i.test(u) ? u.replace(/&/g, '&amp;') : '';
  }
  /* **bold** and [words](https://link) are the only formatting. Everything else is shown as typed. */
  function inline(s) {
    return esc(s)
      .replace(/\*\*([^*]+)\*\*/g, '<strong style="color:' + C.text + '">$1</strong>')
      .replace(/\[([^\]]+)\]\(((?:https?:\/\/|mailto:)[^\s)]+)\)/g, function (m, t, u) { return '<a href="' + u + '" style="color:' + C.gold + ';text-decoration:underline">' + t + '</a>'; });
  }
  function paragraphs(s) {
    return String(s || '').replace(/\r/g, '').split(/\n\s*\n/).map(function (p) { return p.trim(); }).filter(Boolean)
      .map(function (p) { return '<p style="margin:0 0 16px;font:400 16px/1.6 ' + FONT + ';color:' + C.soft + '">' + inline(p).replace(/\n/g, '<br>') + '</p>'; }).join('\n');
  }
  function lines(s) { return String(s || '').split('\n').map(function (x) { return x.replace(/^\s*[-*•]\s+/, '').trim(); }).filter(Boolean); }
  function heroUrl(h) {
    h = String(h || '').trim();
    if (!h) return '';
    if (HEROES.some(function (x) { return x.id === h; })) return ART + h + '.jpg';
    return safeUrl(h);
  }
  /* Gmail on iPhone flips the colors of every email in dark mode, dark ones included. Two things hold
     the look there, and both are switched on for Gmail only (the "u + .body" rules in buildEmail), so
     every other mail app shows the email exactly as written. Backgrounds are repeated as a one-color
     gradient, which Gmail leaves alone. Text sits in a pair of blend layers that turn Gmail's darkened
     text light again. Where Gmail drops the rules, the email falls back to Gmail's own light version. */
  function g(html) { return '<div class="gs"><div class="gd">' + html + '</div></div>'; }
  function row(html, pad) { return '<tr><td style="padding:' + pad + '">' + html + '</td></tr>'; }

  function button(label, url) {
    if (!label || !url) return '';
    var w = Math.max(160, Math.min(420, 54 + String(label).length * 10));
    return '<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td align="center" bgcolor="' + C.gold + '" style="border-radius:12px">' +
      '<!--[if mso]><v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" href="' + url + '" style="height:50px;v-text-anchor:middle;width:' + w + 'px" arcsize="24%" stroke="f" fillcolor="' + C.gold + '"><w:anchorlock/><center style="color:#1A1203;font-family:Arial,sans-serif;font-size:16px;font-weight:bold">' + esc(label) + '</center></v:roundrect><![endif]-->' +
      '<!--[if !mso]><!-- --><a href="' + url + '" style="display:inline-block;padding:15px 28px;font:700 16px/20px ' + FONT + ';color:#1A1203;text-decoration:none;border-radius:12px">' + esc(label) + '</a><!--<![endif]-->' +
      '</td></tr></table>';
  }

  function buildEmail(d) {
    d = d || {};
    var isConfirm = d.type === 'confirm';
    var hero = heroUrl(d.hero), btn = safeUrl(d.btnUrl), out = [];

    if (d.eyebrow) out.push(row(g('<p style="margin:0;font:500 12px/1.4 ' + MONO + ';letter-spacing:1.5px;text-transform:uppercase;color:' + C.gold + '">' + esc(d.eyebrow) + '</p>'), '0 0 12px'));
    if (d.headline) out.push(row(g('<h1 style="margin:0;font:800 32px/1.12 ' + FONT + ';letter-spacing:-0.6px;color:' + C.text + '">' + esc(d.headline) + '</h1>'), '0 0 18px'));
    if (d.body) out.push(row(g(paragraphs(d.body)), '0 0 4px'));

    if (d.offerBig) {
      var extra = '';
      if (d.offerSmall) extra += '<p style="margin:6px 0 0;font:600 17px/1.4 ' + FONT + ';color:' + C.text + '">' + esc(d.offerSmall) + '</p>';
      if (d.offerCode) extra += '<p style="margin:18px 0 0;font:400 13px/1.4 ' + FONT + ';color:' + C.muted + '">Use this code</p><p style="margin:6px 0 0"><span style="display:inline-block;padding:9px 18px;border:2px dashed ' + C.gold + ';border-radius:10px;font:700 20px/1.2 ' + MONO + ';letter-spacing:3px;color:' + C.gold + '">' + esc(d.offerCode) + '</span></p>';
      if (d.offerEnds) extra += '<p style="margin:16px 0 0;font:400 14px/1.4 ' + FONT + ';color:' + C.muted + '">Ends ' + esc(d.offerEnds) + '</p>';
      out.push(row('<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td class="gp" align="center" bgcolor="' + C.panel + '" style="padding:30px 20px;border:1px solid ' + C.gold + ';border-radius:18px">' +
        g('<p style="margin:0;font:800 54px/1 ' + FONT + ';letter-spacing:-1.5px;color:' + C.gold + '">' + esc(d.offerBig) + '</p>' + extra) + '</td></tr></table>', '8px 0 24px'));
    }

    var items = lines(d.bullets);
    if (items.length) {
      var list = (d.bulletsTitle ? g('<p style="margin:0 0 12px;font:700 18px/1.3 ' + FONT + ';color:' + C.text + '">' + esc(d.bulletsTitle) + '</p>') : '') +
        '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">' + items.map(function (t) {
          return '<tr><td width="22" valign="top" style="padding:7px 0 0"><div class="gg" style="width:8px;height:8px;border-radius:8px;background:' + C.gold + ';font-size:0;line-height:0">&nbsp;</div></td>' +
            '<td style="padding:0 0 10px;font:400 16px/1.5 ' + FONT + ';color:' + C.soft + '">' + g(inline(t)) + '</td></tr>';
        }).join('') + '</table>';
      out.push(row('<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td class="gp gb" bgcolor="' + C.panel + '" style="padding:22px 24px 12px;border:1px solid ' + C.line + ';border-radius:16px">' + list + '</td></tr></table>', '8px 0 24px'));
    }

    if (d.note) out.push(row(g('<p style="margin:0;font:400 14px/1.6 ' + FONT + ';color:' + C.muted + '">' + inline(d.note) + '</p>'), '0 0 20px'));
    var b = button(d.btnLabel, btn);
    if (b) out.push(row(b, '4px 0 8px'));

    /* The footer: the mark, why the reader got this, the three links on one line, then who sends it and from
       where. Each link and each line of the address stays whole, so nothing breaks mid-phrase on a phone. */
    var addr = lines(d.address).map(function (l) { return '<span style="white-space:nowrap">' + esc(l) + '</span>'; }).join('<br>');
    var link = function (href, words) { return '<a href="' + href + '" style="color:' + C.soft + ';text-decoration:underline;white-space:nowrap">' + words + '</a>'; };
    var dot = ' <span style="color:' + C.line + '">&nbsp;&bull;&nbsp;</span> ';
    var foot = isConfirm
      ? '<p style="margin:0 0 14px;color:' + C.soft + '">This address was entered at ' + link(SITE, 'bluhourdmx.com') + '.</p>'
      : '<p style="margin:0 0 12px;color:' + C.soft + '">You subscribed at ' + link(SITE, 'bluhourdmx.com') + '.</p>' +
        '<p style="margin:0 0 18px">' + link('{{ update_profile }}', 'Change topics') + dot + link('{{ unsubscribe }}', 'Unsubscribe') + dot + link('{{ mirror }}', 'View in browser') + '</p>';
    foot += '<p style="margin:0;font-size:12px;line-height:1.7"><strong style="font-weight:600;color:' + C.soft + '">BluHour</strong> is made by Ben Jones Co' + (addr ? '<br>' + addr : '') + '</p>';

    return '<!DOCTYPE html>\n<html lang="en" xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<meta name="x-apple-disable-message-reformatting">\n<meta name="color-scheme" content="dark">\n<meta name="supported-color-schemes" content="dark">\n' +
      '<title>' + esc(d.subject) + '</title>\n<!--[if mso]><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml><![endif]-->\n' +
      '<style>:root{color-scheme:dark}body{margin:0;padding:0}img{border:0;display:block}a{color:' + C.gold + '}@media (max-width:620px){.wrap{width:100%!important}.pad{padding-left:22px!important;padding-right:22px!important}h1{font-size:27px!important}.hero{height:auto!important}}</style>\n' +
      '<style>u + .body .gn{background-image:linear-gradient(' + C.night + ',' + C.night + ')!important}u + .body .gv{background-image:linear-gradient(' + C.navy + ',' + C.navy + ')!important}u + .body .gp{background-image:linear-gradient(' + C.panel + ',' + C.panel + ')!important}u + .body .gg{background-image:linear-gradient(' + C.gold + ',' + C.gold + ')!important}u + .body .gb{border-color:transparent!important}u + .body .gs{background:#000;mix-blend-mode:screen}u + .body .gd{background:#000;mix-blend-mode:difference}</style>\n</head>\n' +
      '<body class="body" bgcolor="' + C.night + '" style="margin:0;padding:0;background:' + C.night + ';-webkit-text-size-adjust:100%">\n' +
      (d.preview ? '<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:' + C.night + '">' + esc(d.preview) + '</div>\n' : '') +
      '<table role="presentation" class="gn" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="' + C.night + '"><tr><td align="center" style="padding:24px 10px">\n' +
      '<table role="presentation" class="wrap" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px;max-width:600px">\n' +
      '<tr><td class="pad" align="center" style="padding:2px 36px 16px"><a href="' + SITE + '" style="text-decoration:none"><img src="' + ART + 'logo.png" width="116" height="26" alt="BluHour" style="width:116px;height:26px;margin:0 auto"></a></td></tr>\n' +
      '<tr><td class="gv gb" bgcolor="' + C.navy + '" style="background:' + C.navy + ';border:1px solid ' + C.line + ';border-radius:22px">\n' +
      '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">\n' +
      (hero ? '<tr><td>' + (btn ? '<a href="' + btn + '">' : '') + '<img class="hero" src="' + hero + '" width="598" alt="' + esc(d.heroAlt || '') + '" style="width:100%;max-width:598px;height:auto;border-radius:21px 21px 0 0">' + (btn ? '</a>' : '') + '</td></tr>\n' : '') +
      '<tr><td class="pad" style="padding:34px 36px 34px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">\n' + out.join('\n') + '\n</table></td></tr>\n' +
      '</table>\n</td></tr>\n' +
      '<tr><td align="center" style="padding:30px 36px 0"><a href="' + SITE + '" style="text-decoration:none"><img src="' + ART + 'mark.png" width="26" height="' + MARK_H + '" alt="" style="width:26px;height:' + MARK_H + 'px;margin:0 auto"></a></td></tr>\n' +
      '<tr><td align="center" style="padding:14px 36px 0"><div class="gg" style="width:36px;height:2px;border-radius:2px;background:' + C.gold + ';font-size:0;line-height:0;margin:0 auto">&nbsp;</div></td></tr>\n' +
      '<tr><td class="pad" align="center" style="padding:16px 36px 14px;font:400 13px/1.6 ' + FONT + ';color:' + C.muted + '">' + g(foot) + '</td></tr>\n' +
      '</table>\n</td></tr></table>\n</body>\n</html>\n';
  }

  /* Why an email cannot go out yet, as a list of plain sentences. Empty means it is ready. */
  function problems(d) {
    var p = [];
    if (!String(d.subject || '').trim()) p.push('Add a subject line.');
    if (!String(d.headline || '').trim()) p.push('Add a headline.');
    if (d.btnLabel && !safeUrl(d.btnUrl)) p.push('The button needs a link that starts with https://');
    if (d.hero && !heroUrl(d.hero)) p.push('The picture link must start with https://');
    return p;
  }

  /* Things worth a second look before a real send. They never block one. */
  function reminders(d) {
    var r = [];
    if (d.type !== 'confirm' && !lines(d.address).length) r.push('No postal address is set, so this email goes out without one. US law (CAN-SPAM) asks for a postal address on marketing email to subscribers.');
    return r;
  }

  var api = { buildEmail: buildEmail, problems: problems, reminders: reminders, TYPES: TYPES, HEROES: HEROES, ART: ART };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.BluHourMail = api;
})(this);
