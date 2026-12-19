/* GBM Present Console.
   Installs updates to present.gbmfamily.org from a .gbmp file, straight into the GitHub
   repository from this browser, with a fine-grained key kept in this browser only.
   One install = one commit. Same design as the church site and hymns site consoles. */
(function () {
  'use strict';
  var CFG = window.GBMP_CONFIG;
  var P = CFG.prefix || 'gbmpadmin.';
  var API = CFG.api || 'https://api.github.com';
  var FORMAT = 'gbm-present-update';
  var app = document.getElementById('app');

  var ls = {
    get: function (k) { try { return localStorage.getItem(P + k); } catch (e) { return null; } },
    set: function (k, v) { try { localStorage.setItem(P + k, v); } catch (e) { /* ignore */ } },
    del: function (k) { try { localStorage.removeItem(P + k); } catch (e) { /* ignore */ } }
  };
  function repoCfg() {
    var o = {}; try { o = JSON.parse(ls.get('repo') || '{}'); } catch (e) { o = {}; }
    return { owner: o.owner || CFG.owner, repo: o.repo || CFG.repo, branch: o.branch || CFG.branch };
  }
  var S = { token: ls.get('token'), repo: repoCfg(), tree: {}, version: null };
  var U = null;

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function toast(msg, kind) {
    var t = document.createElement('div'); t.className = 'toast' + (kind ? ' toast--' + kind : ''); t.textContent = msg;
    document.body.appendChild(t); setTimeout(function () { t.classList.add('out'); }, 5000); setTimeout(function () { t.remove(); }, 5500);
  }
  function busy(on, msg) {
    var b = $('#busy');
    if (!on) { if (b) b.remove(); return; }
    if (!b) { b = document.createElement('div'); b.id = 'busy'; document.body.appendChild(b); }
    b.innerHTML = '<div class="busy-card"><span class="spin"></span><p>' + esc(msg || 'Working…') + '</p></div>';
  }
  var LOGO = '<div class="brand"><img src="../icons/icon-192.png" alt=""><h1>GBM Present <span>Console</span></h1></div>';

  /* ── GitHub ─────────────────────────────────────────── */
  function gh(method, path, body) {
    var url = path.indexOf('http') === 0 ? path : API + '/repos/' + S.repo.owner + '/' + S.repo.repo + path;
    return fetch(url, {
      method: method,
      headers: { Authorization: 'Bearer ' + S.token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined
    }).then(function (r) {
      if (r.status === 204) return null;
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok) { var e = new Error(j.message || ('GitHub said ' + r.status)); e.status = r.status; throw e; }
        return j;
      });
    });
  }
  function b64ToText(b64) {
    var bin = atob(b64.replace(/\n/g, '')), bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder('utf-8').decode(bytes);
  }
  function bufToB64(buf) {
    var bytes = new Uint8Array(buf), s = '', CH = 0x8000;
    for (var i = 0; i < bytes.length; i += CH) s += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
    return btoa(s);
  }
  function textToB64(t) { return bufToB64(new TextEncoder().encode(t)); }
  function friendly(e) {
    if (e.status === 401) return 'GitHub did not accept the key. It may be mistyped or expired. Make a new one and paste it again.';
    if (e.status === 403) return 'The key is not allowed to do this. Check it has Contents: Read and write for ' + S.repo.repo + '.';
    if (e.status === 404) return 'Repository ' + S.repo.owner + '/' + S.repo.repo + ' was not found. Check the name, and that the key has this repository selected.';
    if (e.status === 422) return 'GitHub refused the change: ' + e.message;
    if (e.message === 'Failed to fetch') return 'Could not reach GitHub. Check the internet connection.';
    return e.message || String(e);
  }
  function loadRepo() {
    return gh('GET', '/git/ref/heads/' + encodeURIComponent(S.repo.branch)).then(function (ref) {
      return gh('GET', '/git/commits/' + ref.object.sha);
    }).then(function (c) {
      return gh('GET', '/git/trees/' + c.tree.sha + '?recursive=1');
    }).then(function (tree) {
      var map = {}; tree.tree.forEach(function (t) { if (t.type === 'blob') map[t.path] = t.sha; });
      S.tree = map;
      if (!map['site-version.json']) { S.version = { version: '0.0.0', installed: [] }; return; }
      return gh('GET', '/git/blobs/' + map['site-version.json']).then(function (b) {
        try { S.version = JSON.parse(b64ToText(b.content)); } catch (e) { S.version = { version: '0.0.0', installed: [] }; }
      });
    });
  }
  /* blobs -> tree -> commit -> move the branch */
  function commitFiles(files, message, deletions) {
    return gh('GET', '/git/ref/heads/' + encodeURIComponent(S.repo.branch)).then(function (ref) {
      var parent = ref.object.sha;
      return gh('GET', '/git/commits/' + parent).then(function (pc) {
        var entries = [], chain = Promise.resolve(), n = 0;
        files.forEach(function (f) {
          chain = chain.then(function () {
            n++;
            if (f.base64 || f.content.length > 400000) {
              busy(true, 'Uploading ' + n + ' of ' + files.length + ': ' + f.path);
              var body = f.base64 ? { content: f.base64, encoding: 'base64' } : { content: f.content, encoding: 'utf-8' };
              return gh('POST', '/git/blobs', body).then(function (b) { entries.push({ path: f.path, mode: f.mode || '100644', type: 'blob', sha: b.sha }); });
            }
            entries.push({ path: f.path, mode: f.mode || '100644', type: 'blob', content: f.content });
          });
        });
        return chain.then(function () {
          busy(true, 'Saving the change…');
          (deletions || []).forEach(function (p) { entries.push({ path: p, mode: '100644', type: 'blob', sha: null }); });
          return gh('POST', '/git/trees', { base_tree: pc.tree.sha, tree: entries });
        }).then(function (tree) {
          return gh('POST', '/git/commits', { message: message, tree: tree.sha, parents: [parent] });
        }).then(function (commit) {
          return gh('PATCH', '/git/refs/heads/' + encodeURIComponent(S.repo.branch), { sha: commit.sha });
        });
      });
    });
  }

  /* ── Connect ────────────────────────────────────────── */
  function viewConnect(err) {
    var r = S.repo;
    app.innerHTML = '<div class="wrap"><div class="card">' + LOGO +
      '<p class="muted">Install updates to ' + esc(CFG.siteUrl.replace(/^https?:\/\//, '')) + '. The services, songs and settings on the media laptops are not here: they stay on each laptop.</p>' +
      (err ? '<p class="alert alert--bad">' + esc(err) + '</p>' : '') +
      '<form id="cf"><label>GitHub key<input id="tok" type="password" autocomplete="off" placeholder="github_pat_…" required></label>' +
      '<p class="help">A fine-grained personal access token, owner <b>' + esc(r.owner) + '</b>. For the <b>first setup</b>: All repositories, with <b>Administration</b>, <b>Contents</b> and <b>Pages</b> set to Read and write, so the console can create <b>' + esc(r.repo) + '</b> for you. For updates later, <b>Contents: Read and write</b> on ' + esc(r.repo) + ' is enough. The key is kept only in this browser. <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">Make a key</a></p>' +
      '<details><summary>Repository settings</summary><div class="grid3">' +
      '<label>Owner<input id="ro" value="' + esc(r.owner) + '"></label><label>Repository<input id="rr" value="' + esc(r.repo) + '"></label><label>Branch<input id="rb" value="' + esc(r.branch) + '"></label></div></details>' +
      '<button class="btn btn--red btn--wide" type="submit">Connect</button></form></div>' +
      '<p class="help" style="text-align:center"><a href="' + esc(CFG.siteUrl) + '/">Open GBM Present</a></p></div>';
    $('#cf').addEventListener('submit', function (e) {
      e.preventDefault();
      S.token = $('#tok').value.trim();
      var nr = { owner: $('#ro').value.trim(), repo: $('#rr').value.trim(), branch: $('#rb').value.trim() || 'main' };
      if (nr.owner !== CFG.owner || nr.repo !== CFG.repo || nr.branch !== CFG.branch) ls.set('repo', JSON.stringify(nr)); else ls.del('repo');
      S.repo = nr;
      connect(true);
    });
  }
  function startRepo() {
    return gh('GET', '/git/ref/heads/' + encodeURIComponent(S.repo.branch)).catch(function (e) {
      if (e.status !== 409 && e.status !== 404) throw e;
      busy(true, 'Starting the empty repository…');
      return gh('PUT', '/contents/site-version.json', { message: 'Start repository', content: textToB64(JSON.stringify({ version: '0.0.0', installed: [] }, null, 2) + '\n'), branch: S.repo.branch });
    });
  }
  function connect(fresh) {
    busy(true, 'Connecting to GitHub…');
    gh('GET', '').then(function (repo) {
      if (!repo.permissions || !repo.permissions.push) throw new Error('This key can read the repository but not change it. Give it Contents: Read and write.');
      if (fresh) ls.set('token', S.token);
      return startRepo().then(loadRepo).then(function () {
        busy(true, 'Checking the website settings…');
        return ensurePages().catch(function (e) { S.pages = { error: e.status || 1 }; });
      }).then(function () { busy(false); viewUpdates(); });
    }).catch(function (e) {
      busy(false);
      if (e.status === 401) { ls.del('token'); S.token = null; viewConnect(friendly(e)); return; }
      if (e.status === 404) {
        return gh('GET', API + '/user').then(function () { if (fresh) ls.set('token', S.token); viewSetup(); }, function (e2) { viewConnect(friendly(e2)); });
      }
      viewConnect(friendly(e));
    });
  }

  /* ── GitHub Pages and the web address ───────────────── */
  function siteHost() { return CFG.siteUrl.replace(/^https?:\/\//, '').replace(/\/.*$/, ''); }
  function ensurePages() {
    var host = siteHost(), custom = host && !/\.github\.io$/i.test(host);
    return gh('GET', '/pages').catch(function (e) {
      if (e.status !== 404) throw e;
      return gh('POST', '/pages', { build_type: 'legacy', source: { branch: S.repo.branch, path: '/' } });
    }).then(function (p) {
      if (custom && (p.cname || '').toLowerCase() !== host.toLowerCase()) return gh('PUT', '/pages', { cname: host }).then(function () { return gh('GET', '/pages'); });
      return p;
    }).then(function (p) {
      S.pages = p;
      var cert = p.https_certificate && p.https_certificate.state;
      if (!p.https_enforced && p.cname && /approved|issued/.test(cert || '')) {
        return gh('PUT', '/pages', { https_enforced: true }).then(function () { p.https_enforced = true; }, function () { /* GitHub is not ready yet: try next time */ });
      }
    }).then(function () { return S.pages; });
  }
  function pagesLine() {
    var p = S.pages, host = siteHost(), gio = S.repo.owner.toLowerCase() + '.github.io';
    if (!p) return '';
    if (p.error) return '<p class="muted small">This key cannot read the GitHub Pages settings. That is fine for updates. To check the website, open the repository on GitHub → Settings → Pages.</p>';
    var url = (p.https_enforced ? 'https://' : 'http://') + (p.cname || host);
    return '<p class="muted small">Website: <a href="' + esc(url) + '/" target="_blank" rel="noopener">' + esc(p.cname || host) + '</a>' +
      (p.https_enforced ? ' · secure (https) ✓' : ' · <b>https</b> turns on by itself once the DNS record <code>CNAME ' + esc(host.split('.')[0]) + ' → ' + esc(gio) + '</code> is in place and GitHub has made the certificate (minutes to a day). Open this console again later to switch it on.') + '</p>';
  }

  /* ── First setup: create the repository and install ─── */
  function createRepo() {
    var body = { name: S.repo.repo, description: 'GBM Present: worship presentation app for Grace Bible Mission', homepage: CFG.siteUrl, private: false, has_wiki: false, has_projects: false, auto_init: false };
    return gh('GET', API + '/users/' + encodeURIComponent(S.repo.owner)).then(function (o) {
      if (o.type === 'Organization') return gh('POST', API + '/orgs/' + encodeURIComponent(S.repo.owner) + '/repos', body);
      return gh('GET', API + '/user').then(function (me) {
        if (String(me.login).toLowerCase() !== S.repo.owner.toLowerCase()) throw new Error('This key belongs to ' + me.login + ', so it can only create repositories there. Make the key with Resource owner set to ' + S.repo.owner + '.');
        return gh('POST', API + '/user/repos', body);
      });
    }).catch(function (e) {
      if (e.status === 422) e.message = 'GitHub already has a repository called ' + S.repo.owner + '/' + S.repo.repo + ', but this key cannot see it. Edit the key on GitHub and give it All repositories (or select ' + S.repo.repo + ').';
      else if (e.status === 403 || e.status === 404) e.message = 'This key is not allowed to create repositories in ' + S.repo.owner + '. Edit the key: Repository access “All repositories”, and Administration: Read and write. (' + e.message + ')';
      throw e;
    });
  }
  function waitForRepo(n) {
    return gh('GET', '').catch(function (e) {
      if (e.status !== 404 || n <= 0) throw e;
      return new Promise(function (r) { setTimeout(r, 1500); }).then(function () { return waitForRepo(n - 1); });
    });
  }
  function readPkg(file) {
    return file.text().then(function (t) {
      var pkg; try { pkg = JSON.parse(t); } catch (e) { throw new Error('This is not an update file (it is not valid JSON).'); }
      if (!pkg || pkg.format !== FORMAT || !pkg.files || typeof pkg.files !== 'object') throw new Error('This is not a GBM Present update file' + (pkg && pkg.format ? ' (it is a “' + pkg.format + '” file, for another site)' : '') + '.');
      return pkg;
    });
  }
  function viewSetup(err) {
    var r = S.repo, host = siteHost();
    app.innerHTML = '<div class="wrap"><div class="card">' + LOGO +
      '<h2>Set up GBM Present</h2>' +
      '<p>There is no <b>' + esc(r.owner + '/' + r.repo) + '</b> on GitHub yet. Choose the install file and press <b>Set up</b>. The console then does everything in one go:</p>' +
      '<ol class="setup-steps" id="ss"><li>Create the repository ' + esc(r.owner + '/' + r.repo) + '</li><li>Put the app in it</li><li>Turn on GitHub Pages</li><li>Set the address ' + esc(host) + '</li></ol>' +
      (err ? '<p class="alert alert--bad">' + esc(err) + '</p>' : '') +
      '<label class="filepick"><input type="file" id="sfile" accept=".gbmp,.json"><span class="btn btn--navy">Choose the install file…</span><span id="sname" class="muted">gbm-present-install-…gbmp</span></label>' +
      '<div class="row"><button class="btn btn--red" id="sgo" disabled>Set up</button><button class="btn btn--ghost" id="sout">Use another key</button></div>' +
      '<p class="help">It takes a few minutes (the Bibles are large). Keep this page open until it says Done.</p></div></div>';
    var pkg = null;
    $('#sout').addEventListener('click', disconnect);
    $('#sfile').addEventListener('change', function () {
      var f = $('#sfile').files[0]; if (!f) return;
      $('#sname').textContent = f.name;
      readPkg(f).then(function (p) {
        if (!p.full) throw new Error('This is an update, not the install file. Choose gbm-present-install-' + (p.version || '') + '.gbmp (the whole app).');
        pkg = p; $('#sgo').disabled = false;
      }).catch(function (e) { pkg = null; $('#sgo').disabled = true; toast(e.message, 'bad'); });
    });
    $('#sgo').addEventListener('click', function () { if (pkg) runSetup(pkg); });
  }
  function runSetup(pkg) {
    var li = $$('#ss li');
    function mark(i, st) { li.forEach(function (x, k) { x.className = k < i ? 'done' : k === i ? st || 'doing' : ''; }); }
    $('#sgo').disabled = true; $('#sfile').disabled = true;
    mark(0); busy(true, 'Creating the repository…');
    createRepo().then(function () { return waitForRepo(8); }).then(function () {
      mark(1); return startRepo();
    }).then(loadRepo).then(function () {
      busy(true, 'Checking ' + Object.keys(pkg.files).length + ' files…');
      return analyse(pkg);
    }).then(function (rows) {
      return installRows(pkg, rows.filter(function (x) { return x.pick; }));
    }).then(function () {
      mark(2); busy(true, 'Turning on GitHub Pages…');
      return ensurePages().catch(function (e) { S.pages = { error: e.status || 1 }; });
    }).then(function () {
      mark(4); busy(false); viewSetupDone();
    }).catch(function (e) {
      busy(false);
      viewSetup(friendly(e) + ' Nothing is lost: fix this and press Set up again, it carries on where it stopped.');
    });
  }
  function viewSetupDone() {
    var host = siteHost(), gio = S.repo.owner.toLowerCase() + '.github.io', pagesOk = S.pages && !S.pages.error;
    app.innerHTML = '<div class="wrap"><div class="card">' + LOGO + '<h2>Done: GBM Present ' + esc((S.version || {}).version || '') + ' is on GitHub</h2>' +
      '<ol class="setup-steps"><li class="done">Repository ready</li><li class="done">App uploaded</li>' +
      (pagesOk ? '<li class="done">GitHub Pages turned on</li><li class="done">Address set to ' + esc(host) + '</li>' : '<li class="bad">GitHub Pages: this key could not turn it on. On GitHub open the repository → Settings → Pages → Deploy from a branch, <b>main</b>, <b>/ (root)</b>, and set the custom domain ' + esc(host) + '.</li>') +
      '</ol><h2>One last step for you</h2><p>At the company that manages <b>gbmfamily.org</b> (where you set up hymns.gbmfamily.org), add one DNS record:</p>' +
      '<table class="dns"><tr><th>Type</th><th>Name</th><th>Value</th></tr><tr><td>CNAME</td><td>' + esc(host.split('.')[0]) + '</td><td>' + esc(gio) + '</td></tr></table>' +
      '<p class="muted">After that, ' + esc(host) + ' opens within an hour or so. Secure https follows when GitHub has made the certificate: open this console again then, and it switches it on.</p>' +
      '<div class="row"><a class="btn btn--navy" href="https://github.com/' + esc(S.repo.owner + '/' + S.repo.repo) + '/actions" target="_blank" rel="noopener">Build status</a><button class="btn btn--red" id="udone">Done</button></div></div></div>';
    $('#udone').addEventListener('click', viewUpdates);
  }
  function disconnect() { ls.del('token'); S.token = null; viewConnect(); }

  /* ── Updates ────────────────────────────────────────── */
  function bytesOf(f) {
    if (f.encoding === 'base64') { var bin = atob(f.content), u = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; }
    return new TextEncoder().encode(f.content);
  }
  function blobSha(bytes) {            // same as `git hash-object`
    var head = new TextEncoder().encode('blob ' + bytes.length + '\0');
    var all = new Uint8Array(head.length + bytes.length); all.set(head); all.set(bytes, head.length);
    return crypto.subtle.digest('SHA-1', all).then(function (b) {
      return Array.prototype.map.call(new Uint8Array(b), function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
    });
  }
  function cmpVer(a, b) {
    a = String(a || '0').split('.').map(Number); b = String(b || '0').split('.').map(Number);
    for (var i = 0; i < 3; i++) if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) - (b[i] || 0);
    return 0;
  }
  function md(s) {
    var out = [], list = false;
    String(s || '').split(/\n/).forEach(function (line) {
      var t = esc(line).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`(.+?)`/g, '<code>$1</code>');
      if (/^\s*[-*] /.test(line)) { if (!list) { out.push('<ul>'); list = true; } out.push('<li>' + t.replace(/^\s*[-*] /, '') + '</li>'); return; }
      if (list) { out.push('</ul>'); list = false; }
      if (/^#{1,3} /.test(line)) out.push('<h4>' + t.replace(/^#+ /, '') + '</h4>');
      else if (line.trim()) out.push('<p>' + t + '</p>');
    });
    if (list) out.push('</ul>');
    return out.join('');
  }
  var STATUS = { 'new': ['New', true], same: ['Already up to date', false], update: ['Update', true], conflict: ['You changed this since (kept unless you tick it)', false], remove: ['Remove', true] };

  function analyse(pkg) {
    return Promise.all(Object.keys(pkg.files).map(function (p) {
      var f = pkg.files[p];
      return blobSha(bytesOf(f)).then(function (sha) {
        var cur = S.tree[p];
        var st = cur === undefined ? 'new' : cur === sha ? 'same' : (f.base && cur !== f.base ? 'conflict' : 'update');
        return { path: p, status: st, pick: STATUS[st][1] };
      });
    })).then(function (rows) {
      (pkg.delete || []).forEach(function (p) { if (S.tree[p] !== undefined) rows.push({ path: p, status: 'remove', pick: true }); });
      rows.sort(function (a, b) { return a.path < b.path ? -1 : 1; });
      return rows;
    });
  }

  function viewUpdates() {
    var v = S.version || { version: '0.0.0', installed: [] };
    var none = cmpVer(v.version, '0.0.0') === 0;
    var gh_ = 'https://github.com/' + esc(S.repo.owner + '/' + S.repo.repo);
    app.innerHTML = '<div class="wrap"><div class="card">' +
      '<div class="top">' + LOGO + '<div class="links"><a href="' + esc(CFG.siteUrl) + '/" target="_blank" rel="noopener">Open the app</a><a href="' + gh_ + '/actions" target="_blank" rel="noopener">Build status</a><button id="out">Disconnect</button></div></div>' +
      pagesLine() +
      '<h2>Updates</h2>' +
      '<p class="muted">' + (none ? 'Nothing installed yet. Choose the install file (<code>gbm-present-install-1.0.0.gbmp</code>) to put the whole app in place.' : 'Installed version <b>' + esc(v.version) + '</b>.') + '</p>' +
      '<label class="filepick"><input type="file" id="ufile" accept=".gbmp,.json"><span class="btn btn--navy">' + (none ? 'Choose the install file…' : 'Open an update file…') + '</span><span id="uname" class="muted"></span></label>' +
      '<div id="upkg"></div>' +
      (v.installed && v.installed.length ? '<h2>History</h2><ul class="hist">' + v.installed.slice().reverse().map(function (i) {
        return '<li><b>' + esc(i.version) + '</b> ' + esc(i.title || '') + '<small>' + esc(new Date(i.installedAt).toLocaleString()) + ' · ' + (i.files || 0) + ' file' + (i.files === 1 ? '' : 's') + '</small></li>';
      }).join('') + '</ul>' : '') +
      '</div></div>';
    $('#out').addEventListener('click', disconnect);
    var inp = $('#ufile');
    inp.addEventListener('change', function () {
      var file = inp.files[0]; if (!file) return;
      $('#uname').textContent = file.name;
      busy(true, 'Reading ' + file.name + '…');
      readPkg(file).then(function (pkg) {
        busy(true, 'Checking ' + Object.keys(pkg.files).length + ' files…');
        return analyse(pkg).then(function (rows) { busy(false); U = { pkg: pkg, rows: rows }; showPkg(); });
      }).catch(function (e) { busy(false); $('#upkg').innerHTML = '<p class="alert alert--bad">' + esc(e.message) + '</p>'; });
    });
  }

  function showPkg() {
    var pkg = U.pkg, v = S.version || { version: '0.0.0' };
    var installed = cmpVer(v.version, '0.0.0') > 0;
    var older = installed && !pkg.full && cmpVer(pkg.version, v.version) <= 0;
    var needs = pkg.requires && cmpVer(v.version, pkg.requires) < 0 && !pkg.full;
    var box = $('#upkg');
    box.innerHTML = '<div class="upkg"><div class="upkg-head"><span class="ver">' + esc(pkg.version) + '</span><div><b>' + esc(pkg.title || 'Update') + '</b><small>' + (pkg.full ? 'Whole app · ' : '') + 'made ' + esc(pkg.created ? new Date(pkg.created).toLocaleString() : '') + '</small></div></div>' +
      (pkg.notes ? '<div class="notes">' + md(pkg.notes) + '</div>' : '') +
      (needs ? '<p class="alert alert--bad">This update needs version ' + esc(pkg.requires) + ' or later first. Install the updates in between, in order.</p>' : '') +
      (older ? '<p class="alert alert--warn">This is not newer than what is installed (' + esc(v.version) + '). You may already have it. Installing again is safe and can repair files.</p>' : '') +
      '<ul class="ufiles">' + U.rows.map(function (r, i) {
        return '<li class="st-' + r.status + '"><label><input type="checkbox" data-ui="' + i + '"' + (r.pick ? ' checked' : '') + (r.status === 'same' ? ' disabled' : '') + '><code>' + esc(r.path) + '</code><span class="ust">' + STATUS[r.status][0] + '</span></label></li>';
      }).join('') + '</ul>' +
      '<div class="row"><button class="btn btn--red" id="ugo"' + (needs ? ' disabled' : '') + '>Install</button><span class="muted" id="ucount"></span></div></div>';
    function count() { var n = U.rows.filter(function (r) { return r.pick; }).length; $('#ucount').textContent = n + ' file' + (n === 1 ? '' : 's') + ' will change'; }
    count();
    $$('[data-ui]', box).forEach(function (c) { c.addEventListener('change', function () { U.rows[+c.dataset.ui].pick = c.checked; count(); }); });
    $('#ugo').addEventListener('click', install);
  }

  function installRows(pkg, picked) {
    var v = S.version || { version: '0.0.0', installed: [] };
    var nv = { version: cmpVer(pkg.version, v.version) > 0 ? pkg.version : v.version, installed: (v.installed || []).concat([{ version: pkg.version, title: pkg.title || '', installedAt: new Date().toISOString(), files: picked.length }]) };
    var files = picked.filter(function (r) { return r.status !== 'remove'; }).map(function (r) {
      var f = pkg.files[r.path];
      return f.encoding === 'base64' ? { path: r.path, base64: f.content, mode: f.mode } : { path: r.path, content: f.content, mode: f.mode };
    });
    files.push({ path: 'site-version.json', content: JSON.stringify(nv, null, 2) + '\n' });
    var dels = picked.filter(function (r) { return r.status === 'remove'; }).map(function (r) { return r.path; });
    busy(true, 'Installing ' + pkg.version + ' (' + picked.length + ' files)…');
    return commitFiles(files, 'Install update ' + pkg.version + ': ' + (pkg.title || ''), dels).then(loadRepo).then(function () { return nv; });
  }
  function install() {
    var pkg = U.pkg, picked = U.rows.filter(function (r) { return r.pick; });
    installRows(pkg, picked).then(function (nv) {
      U = null;
      var first = nv.installed.length === 1;
      if (!first) return nv;
      busy(true, 'Turning on GitHub Pages…');
      return ensurePages().catch(function (e) { S.pages = { error: e.status || 1 }; }).then(function () { return nv; });
    }).then(function (nv) {
      busy(false);
      var first = nv.installed.length === 1;
      if (first) { viewSetupDone(); return; }
      app.innerHTML = '<div class="wrap"><div class="card">' + LOGO + '<h2>Installed ' + esc(nv.version) + '</h2><p>The change is on GitHub. GitHub Pages publishes it now.</p><ol class="steps">' +
        '<li>Open <b>Build status</b> and wait for the green tick (about a minute).</li>' +
        '<li>The media laptops pick up the new version by themselves the next time they open GBM Present with internet. They show “A new version is ready”: click <b>Restart now</b>.</li></ol>' +
        '<div class="row"><a class="btn btn--navy" href="https://github.com/' + esc(S.repo.owner + '/' + S.repo.repo) + '/actions" target="_blank" rel="noopener">Build status</a><button class="btn btn--red" id="udone">Done</button></div></div></div>';
      $('#udone').addEventListener('click', viewUpdates);
    }).catch(function (e) {
      busy(false);
      toast('Not installed: ' + friendly(e), 'bad');
    });
  }

  if (S.token) connect(false); else viewConnect();
})();
