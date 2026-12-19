/* 성훈 & 영아 유럽 여행 — GitHub Pages 버전
 * 일정 데이터는 비밀번호(PBKDF2-SHA256, 60만 회) → AES-256-GCM 으로 암호화되어 data.enc.json 에 들어 있다.
 * 저장하면 브라우저에서 다시 암호화해서 GitHub Contents API 로 data.enc.json 을 커밋한다.
 * 고치면 자동으로 저장된다. GitHub에 연결이 안 되는 네트워크(회사망 등)에서는 이 기기에 임시 보관한다.
 * 사진: 직접 고른 사진(images) + 위키미디어 커먼즈 자동 검색(브라우저에서 실행, 기기별 캐시).
 */
'use strict';
{
const ITER = 600000;
const DATA_FILE = 'data.enc.json';
const LS = { remember: 'trip.remember', draft: 'trip.draft', me: 'trip.me', tab: 'trip.tab', session: 'trip.session', day: 'trip.day', repo: 'trip.repo' };
const enc = new TextEncoder();
const dec = new TextDecoder();
const store = {
  get(k, s = false) { try { return (s ? sessionStorage : localStorage).getItem(k); } catch { return null; } },
  set(k, v, s = false) { try { (s ? sessionStorage : localStorage).setItem(k, v); } catch { /* 저장 불가 환경 */ } },
  del(k, s = false) { try { (s ? sessionStorage : localStorage).removeItem(k); } catch { /* 무시 */ } },
};

const S = {
  env: null, key: null, salt: null, payload: null, sha: null, assets: undefined,
  dirty: 0, saving: false, net: 'unknown',
  tab: store.get(LS.tab) || 'days', day: store.get(LS.day, true) || null, city: '전체',
  me: store.get(LS.me) || '',
  viewClick: null, viewChange: null, lastErr: null,
};

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const T = () => S.payload.trip;

/* ---------------- 유틸 ---------------- */
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const safeUrl = (u) => (/^https:\/\//i.test(String(u || '').trim()) ? String(u).trim() : '');
const mapUrl = (q) => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(q);
const uid = (p = 'x') => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const won = (n) => (Math.round(Number(n) || 0)).toLocaleString('ko-KR') + '원';
const WD = ['일', '월', '화', '수', '목', '금', '토'];
const parseD = (s) => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1); };
const mdw = (s) => { if (!s) return ''; const d = parseD(s); return `${d.getMonth() + 1}/${d.getDate()} (${WD[d.getDay()]})`; };
const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const daysBetween = (a, b) => Math.round((parseD(b) - parseD(a)) / 86400000);
const ago = (iso) => {
  if (!iso) return '';
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return '방금';
  if (s < 3600) return `${Math.floor(s / 60)}분 전에`;
  if (s < 86400) return `${Math.floor(s / 3600)}시간 전에`;
  return `${Math.floor(s / 86400)}일 전에`;
};
// 받침 있으면 '이', 없으면 '가'
const iga = (w) => { const c = String(w || '').trim().slice(-1).charCodeAt(0); return c >= 0xAC00 && c <= 0xD7A3 && (c - 0xAC00) % 28 ? '이' : '가'; };
const hash = (s) => { let h = 2166136261; for (const ch of String(s)) h = Math.imul(h ^ ch.codePointAt(0), 16777619); return h >>> 0; };

const CITY = {
  '리스본': { c: '#E9A23B', en: 'Lisboa', alt: ['lisboa', 'lisbon'] },
  '신트라': { c: '#8E7CF0', en: 'Sintra', alt: ['sintra'] },
  '세비야': { c: '#F07C3E', en: 'Sevilla', alt: ['sevilla', 'seville'] },
  '론다': { c: '#5FA05A', en: 'Ronda', alt: ['ronda'] },
  '그라나다': { c: '#E5527A', en: 'Granada', alt: ['granada'] },
  '바르셀로나': { c: '#19A7A0', en: 'Barcelona', alt: ['barcelona'] },
};
const city = (n) => CITY[n] || { c: '#2F6BF4', en: n || '', alt: [] };

// 응답이 없으면 ms 뒤에 포기 (회사망처럼 GitHub가 막힌 곳에서 화면이 멈추지 않게)
async function fetchT(url, opts = {}, ms = 6000) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), ms);
  try { return await fetch(url, { ...opts, signal: ac.signal }); } finally { clearTimeout(timer); }
}
function b64e(buf) {
  const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
  return btoa(s);
}
function b64d(str) {
  const s = atob(String(str).replace(/\s/g, ''));
  const b = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
  return b;
}
let toastTimer;
function toast(msg, ms = 2600) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), ms);
}

/* ---------------- 암호화 ---------------- */
async function deriveKey(password, salt, iter = ITER) {
  const base = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter },
    base, { name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
}
async function decryptEnv(env, key) {
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64d(env.iv) }, key, b64d(env.ct));
  return JSON.parse(dec.decode(pt));
}
async function encryptPayload(payload, key = S.key, salt = S.salt) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(payload)));
  return { v: 1, alg: 'AES-GCM', kdf: 'PBKDF2-SHA256', iter: ITER, salt: b64e(salt), iv: b64e(iv), ct: b64e(ct) };
}
async function keyRecord() {
  const raw = await crypto.subtle.exportKey('raw', S.key);
  return JSON.stringify({ k: b64e(raw), salt: b64e(S.salt) });
}
async function importRawKey(b64) {
  return crypto.subtle.importKey('raw', b64d(b64), { name: 'AES-GCM' }, true, ['encrypt', 'decrypt']);
}



/* ---------------- GitHub 저장소 ---------------- */
function ghDefaults() {
  const gh = S.payload.gh || (S.payload.gh = {});
  const host = location.hostname;
  if (!gh.owner && host.endsWith('.github.io')) gh.owner = host.split('.')[0];
  if (!gh.repo && host.endsWith('.github.io')) {
    const seg = location.pathname.split('/').filter(Boolean)[0];
    gh.repo = seg && !seg.includes('.') ? seg : host;
  }
  gh.branch = gh.branch || 'main';
  gh.path = gh.path || DATA_FILE;
  return gh;
}
const ghReady = () => { const g = S.payload?.gh || {}; return !!(g.owner && g.repo && g.token); };
const enc1 = (p) => p.split('/').map(encodeURIComponent).join('/');
const ghUrl = (g, path = g.path) => `https://api.github.com/repos/${encodeURIComponent(g.owner)}/${encodeURIComponent(g.repo)}/contents/${enc1(path)}`;
async function ghFetch(g, { method = 'GET', body, path, ms = 8000 } = {}) {
  const url = ghUrl(g, path) + (method === 'GET' ? `?ref=${encodeURIComponent(g.branch || 'main')}&t=${Date.now()}` : '');
  // 토큰 없는 읽기는 헤더를 붙이지 않는다 (사전 요청 없이 바로 가도록)
  const headers = {};
  if (g.token) { headers.Authorization = `Bearer ${g.token}`; headers.Accept = 'application/vnd.github+json'; }
  if (body) headers['Content-Type'] = 'application/json';
  let res;
  try { res = await fetchT(url, { method, cache: 'no-store', body: body ? JSON.stringify(body) : undefined, headers }, ms); }
  catch { const e = new Error('network'); e.status = 0; e.net = true; throw e; }
  let data = null;
  try { data = await res.json(); } catch { /* 빈 응답 */ }
  if (!res.ok) { const e = new Error((data && data.message) || `HTTP ${res.status}`); e.status = res.status; throw e; }
  return data;
}
async function ghGet(g = S.payload.gh, ms) {
  const d = await ghFetch(g, { ms });
  return { sha: d.sha, env: JSON.parse(dec.decode(b64d(d.content))) };
}
function ghErrMsg(e) {
  if (e && e.net) return '지금 네트워크에서 GitHub에 연결이 안 돼요 (회사망 등). 휴대폰 데이터나 집 와이파이에서 열면 저장돼요.';
  if (e.status === 401) return '저장 열쇠(토큰)가 맞지 않거나 만료됐어요. 정보 탭의 저장 연결에서 새로 넣어주세요.';
  if (e.status === 403) return '저장 열쇠에 이 저장소 쓰기 권한이 없어요.';
  if (e.status === 404) return '저장소를 찾지 못했어요.';
  if (e.status === 409 || e.status === 422) return '다른 사람이 먼저 저장했어요.';
  return '저장하지 못했어요: ' + e.message;
}
// 사진: 저장소 photos/ 폴더에 커밋 (공개 저장소라 사진은 공개됨)
function assetsApi() {
  if (!ghReady()) { S.assets = null; return null; }
  const g = S.payload.gh;
  S.assets = {
    async upload(blob) {
      const buf = new Uint8Array(await blob.arrayBuffer());
      const path = `photos/${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}.jpg`;
      await ghFetch(g, { method: 'PUT', path, ms: 30000, body: { message: `사진 추가 — ${S.me || '?'}`, content: b64e(buf), branch: g.branch } });
      return { id: path, url: `https://raw.githubusercontent.com/${g.owner}/${g.repo}/${g.branch}/${enc1(path)}` };
    },
    async delete(path) {
      const d = await ghFetch(g, { path });
      await ghFetch(g, { method: 'DELETE', path, body: { message: `사진 삭제 — ${S.me || '?'}`, sha: d.sha, branch: g.branch } });
    },
  };
  return S.assets;
}
function repoCoords() {
  const saved = JSON.parse(store.get(LS.repo) || 'null');
  if (saved && saved.owner && saved.repo) return saved;
  const host = location.hostname;
  if (!host.endsWith('.github.io')) return null;
  const seg = location.pathname.split('/').filter(Boolean)[0];
  return { owner: host.split('.')[0], repo: seg && !seg.includes('.') ? seg : host, branch: 'main', path: DATA_FILE };
}
function saveRepoCoords() {
  const g = S.payload?.gh;
  if (g && g.owner && g.repo) store.set(LS.repo, JSON.stringify({ owner: g.owner, repo: g.repo, branch: g.branch, path: g.path }));
}

/* ---------------- 시작 / 로그인 ---------------- */
async function boot() {
  bindStatic();
  const rc = repoCoords();
  if (rc) {
    try { const r = await ghGet(rc, 4000); S.env = r.env; S.sha = r.sha; S.net = 'ok'; }
    catch (e) { if (e.net) S.net = 'blocked'; }
  }
  if (!S.env) {
    try { const res = await fetchT(`${DATA_FILE}?t=${Date.now()}`, { cache: 'no-store' }, 15000); if (!res.ok) throw 0; S.env = await res.json(); }
    catch { $('#login').hidden = false; $('#loginErr').textContent = '데이터를 불러오지 못했어요. 새로고침해 주세요.'; return; }
  }
  for (const rec of [store.get(LS.session, true), store.get(LS.remember)]) {
    const r = JSON.parse(rec || 'null');
    if (!r || r.salt !== S.env.salt) continue;
    try { const key = await importRawKey(r.k); return enter(key, await decryptEnv(S.env, key)); } catch { /* 다음 */ }
  }
  store.del(LS.remember);
  $('#login').hidden = false;
  $('#pw').focus();
}

async function onLogin(ev) {
  ev.preventDefault();
  const btn = $('#loginBtn');
  btn.disabled = true; btn.textContent = '여는 중…';
  $('#loginErr').textContent = '';
  try {
    const key = await deriveKey($('#pw').value, b64d(S.env.salt), S.env.iter || ITER);
    const payload = await decryptEnv(S.env, key);
    await enter(key, payload);
    if ($('#remember').checked) store.set(LS.remember, await keyRecord());
  } catch {
    $('#loginErr').textContent = '비밀번호가 맞지 않아요.';
    btn.disabled = false; btn.textContent = '들어가기';
  }
}

async function enter(key, payload) {
  S.key = key; S.salt = b64d(S.env.salt); S.payload = payload;
  ghDefaults(); saveRepoCoords(); assetsApi();
  store.set(LS.session, await keyRecord(), true);
  $('#login').hidden = true; $('#app').hidden = false;
  await checkDraft();
  render();
  if (!S.me) askWho();
  syncRemote(true);
}

function logout() { store.del(LS.remember); store.del(LS.session, true); location.reload(); }

/* ---------------- 동기화 / 저장 ---------------- */
async function syncRemote(silent = false) {
  if (!ghReady() || S.saving) return;
  try {
    const { sha, env } = await ghGet();
    S.net = 'ok';
    if (env.salt !== b64e(S.salt)) { toast('비밀번호가 바뀌었어요. 다시 로그인해 주세요.', 4000); setTimeout(logout, 2500); return; }
    const remote = await decryptEnv(env, S.key);
    if (S.dirty) { if (sha !== S.sha) S.remoteChanged = true; renderSaveState(); if (!silent) toast('저장 안 된 내용이 있어서 최신본은 저장한 뒤에 맞춰요'); return; }
    S.sha = sha;
    if ((remote.trip?.meta?.updatedAt || '') !== (T().meta.updatedAt || '')) { S.payload = remote; ghDefaults(); render(); if (!silent) toast('최신 내용으로 바꿨어요'); }
    else if (!silent) toast('이미 최신이에요');
    renderSaveState();
  } catch (e) { if (e.net) S.net = 'blocked'; renderSaveState(); if (!silent) toast(ghErrMsg(e), 4000); }
}

let saveTimer = null;
function markDirty() {
  S.dirty++;
  saveDraft();
  clearTimeout(saveTimer);
  if (ghReady()) saveTimer = setTimeout(() => save(), 1200);
  renderSaveState();
}
async function saveDraft() {
  try { store.set(LS.draft, JSON.stringify({ env: await encryptPayload(S.payload), at: new Date().toISOString(), base: T().meta.updatedAt })); } catch { /* 무시 */ }
}
async function checkDraft() {
  const d = JSON.parse(store.get(LS.draft) || 'null');
  if (!d || d.env?.salt !== S.env.salt) return;
  try {
    const p = await decryptEnv(d.env, S.key);
    if (JSON.stringify(p.trip) === JSON.stringify(T())) { store.del(LS.draft); return; }
    $('#banner').innerHTML = `<div class="notice"><div><b>이 기기에 저장 안 된 내용이 있어요</b><p>${esc(ago(d.at))} 고친 내용이에요. 이어서 저장할까요?</p></div>
      <div class="notice-btns"><button class="btn sm" id="draftDrop" type="button">버리기</button><button class="btn sm primary" id="draftUse" type="button">이어서 저장</button></div></div>`;
    $('#draftUse').onclick = () => { S.payload = p; ghDefaults(); $('#banner').innerHTML = ''; S.dirty = Math.max(S.dirty, 1); render(); if (ghReady()) save(); else renderSaveState(); };
    $('#draftDrop').onclick = () => { store.del(LS.draft); $('#banner').innerHTML = ''; };
  } catch { store.del(LS.draft); }
}

// 저장: 성공하면 {ok:true}, 실패하면 {ok:false, err}
async function saveNow(force = false) {
  const g = S.payload.gh;
  let remote = null;
  try { remote = await ghGet(g); } catch (e) { if (e.status !== 404) throw e; }
  if (remote && S.sha && remote.sha !== S.sha && !force) return { ok: false, conflict: remote };
  const startDirty = S.dirty;
  T().meta.updatedAt = new Date().toISOString();
  T().meta.updatedBy = S.me || '?';
  const env = await encryptPayload(S.payload);
  const body = { message: `일정 수정 — ${S.me || '?'}`, content: btoa(JSON.stringify(env) + '\n'), branch: g.branch };
  if (remote) body.sha = remote.sha;
  const res = await ghFetch(g, { method: 'PUT', body, ms: 15000 });
  S.sha = res.content.sha; S.env = env; S.net = 'ok'; S.remoteChanged = false;
  S.dirty = Math.max(0, S.dirty - startDirty);
  if (!S.dirty) store.del(LS.draft);
  saveRepoCoords();
  store.set(LS.session, await keyRecord(), true);
  if (store.get(LS.remember)) store.set(LS.remember, await keyRecord());
  return { ok: true };
}
async function save(force = false) {
  if (!ghReady()) { openConnect(); return false; }
  if (S.saving) { S.again = true; return false; }
  clearTimeout(saveTimer);
  S.saving = true; S.lastErr = null; renderSaveState();
  try {
    const r = await saveNow(force);
    if (r.conflict) { S.saving = false; renderSaveState(); conflict(r.conflict); return false; }
    renderHeader(T());
    return true;
  } catch (e) {
    S.lastErr = e;
    if (e.net) S.net = 'blocked';
    else toast(ghErrMsg(e), 4500);
    return false;
  } finally {
    S.saving = false; renderSaveState();
    if (S.again && S.dirty && S.net !== 'blocked') { S.again = false; saveTimer = setTimeout(() => save(), 400); }
  }
}
async function conflict(remote) {
  try {
    const p = await decryptEnv(remote.env, S.key);
    const who = p.trip?.meta?.updatedBy || '상대방';
    const c = await ask(`${esc(who)}${iga(who)} ${esc(ago(p.trip?.meta?.updatedAt))} 먼저 저장했어요`,
      '<p>최신본을 불러오면 방금 내가 고친 내용은 사라져요. 내 것으로 덮어쓰면 상대방이 고친 내용이 사라져요.</p>',
      [{ id: 'force', label: '내 것으로 덮어쓰기' }, { id: 'load', label: '최신본 불러오기', cls: 'primary' }]);
    if (c === 'load') { S.payload = p; S.sha = remote.sha; S.dirty = 0; ghDefaults(); store.del(LS.draft); render(); toast('최신본으로 바꿨어요'); }
    if (c === 'force') { S.sha = remote.sha; save(true); }
  } catch { toast('최신본을 읽지 못했어요'); }
}

/* 저장 상태 (머리말 오른쪽 + 아래 안내줄) */
function renderSaveState() {
  const el = $('#saveState');
  if (!el || !S.payload) return;
  let cls = '', txt = '';
  if (!ghReady()) { cls = S.dirty ? 'warn' : 'off'; txt = S.dirty ? '저장 안 됨' : '저장 연결하기'; }
  else if (S.saving) { cls = 'busy'; txt = '저장 중…'; }
  else if (S.net === 'blocked' && S.dirty) { cls = 'warn'; txt = '저장 대기'; }
  else if (S.dirty) { cls = 'busy'; txt = '저장 대기…'; }
  else { cls = 'ok'; txt = '저장됨'; }
  el.className = 'save-state ' + cls;
  el.textContent = txt;
  const bar = $('#savebar');
  const showBar = S.dirty > 0 && (!ghReady() || (S.net === 'blocked' && !S.saving));
  bar.hidden = !showBar;
  if (showBar) {
    $('#saveMsg').textContent = !ghReady() ? `고친 내용 ${S.dirty}건이 아직 이 기기에만 있어요` : '이 네트워크에선 GitHub에 저장이 안 돼요. 이 기기에 보관 중이에요';
    $('#saveBtn').textContent = !ghReady() ? '저장 연결하기' : '다시 시도';
  }
}

/* ---------------- 저장 연결 (토큰 한 번 등록) ---------------- */
function tokenUrl(g) {
  return 'https://github.com/settings/personal-access-tokens/new?' + new URLSearchParams({
    name: `trip-save-${g.repo}`.slice(0, 40), description: '여행 페이지에서 일정을 저장할 때 씀', target_name: g.owner, expires_in: '180', contents: 'write',
  });
}
function openConnect() {
  const g = ghDefaults();
  openModal(`<div class="sheet-m" role="dialog" aria-modal="true" aria-label="저장 연결하기">
    <h3>저장 연결하기</h3>
    <p class="lead">둘이 같이 고치려면 이 페이지가 GitHub 저장소(${esc(g.owner)}/${esc(g.repo)})에 저장할 수 있어야 해요. 한 사람이 한 번만 하면 되고, 열쇠는 비밀번호로 잠긴 데이터 안에 보관돼요.</p>
    <ol class="steps">
      <li><b>열쇠 만들기 화면 열기</b><span>이름과 권한은 미리 채워져 있어요.</span>
        <a class="btn sm" href="${esc(tokenUrl(g))}" target="_blank" rel="noopener">GitHub에서 열쇠 만들기</a></li>
      <li><b>저장소 고르고 만들기</b><span>Repository access에서 <em>Only select repositories</em>를 누르고 <em>${esc(g.repo)}</em>를 고른 뒤, 맨 아래 <em>Generate token</em>을 눌러요. 나온 열쇠(github_pat_…)를 복사해요.</span></li>
      <li><b>여기에 붙여넣기</b>
        <input id="tokIn" class="input" type="password" placeholder="github_pat_…" autocomplete="off" spellcheck="false" aria-label="GitHub 열쇠">
        <p class="err" id="tokErr" role="alert"></p>
        <button class="btn primary wide" id="tokGo" type="button">연결하고 저장</button></li>
    </ol>
    <p class="hint">회사망처럼 GitHub가 막힌 곳에서는 연결이 안 돼요. 휴대폰 데이터나 집 와이파이에서 해 주세요.</p>
    <div class="actions"><button class="btn" data-x type="button">닫기</button></div></div>`,
  async (e) => {
    if (e.target === $('#modal') || e.target.closest('[data-x]')) return closeModal();
    if (e.target.closest('#tokGo')) connectWith($('#tokIn').value, e.target.closest('#tokGo'), $('#tokErr'));
  });
}
async function connectWith(token, btn, errEl) {
  const g = ghDefaults();
  const tok = String(token || '').trim();
  errEl.textContent = '';
  if (!/^(github_pat_|ghp_)[A-Za-z0-9_]{20,}$/.test(tok)) { errEl.textContent = '열쇠는 github_pat_ 로 시작해요. 다시 복사해서 붙여넣어 주세요.'; return; }
  btn.disabled = true; btn.textContent = '확인하는 중…';
  const prev = g.token;
  try {
    let remote = null;
    try { remote = await ghGet({ ...g, token: tok }); } catch (e) { if (e.status !== 404) throw e; }
    if (remote && remote.env.salt !== b64e(S.salt)) throw Object.assign(new Error('저장소의 데이터가 다른 비밀번호로 잠겨 있어요.'), { status: -1 });
    g.token = tok;
    S.sha = remote ? remote.sha : null;
    S.dirty = Math.max(S.dirty, 1);
    const r = await saveNow(true);
    if (!r.ok) throw new Error('저장하지 못했어요');
    closeModal(); assetsApi(); render();
    toast('연결됐어요! 이제 고치면 바로 저장돼요', 3500);
  } catch (e) {
    g.token = prev;
    errEl.textContent = e.net ? '지금 네트워크에서 GitHub에 연결이 안 돼요. 휴대폰 데이터나 집 와이파이에서 다시 해 주세요.'
      : e.status === 401 ? '열쇠가 맞지 않거나 만료됐어요. 새로 만들어서 붙여넣어 주세요.'
        : e.status === 403 || e.status === 404 ? `이 열쇠로는 ${g.repo}에 저장할 수 없어요. 2번에서 ${g.repo}를 골랐는지 확인하고 열쇠를 새로 만들어 주세요.`
          : e.message;
  } finally { btn.disabled = false; btn.textContent = '연결하고 저장'; renderSaveState(); }
}


/* ---------------- 모달 ---------------- */
function openModal(html, onClick) {
  const m = $('#modal');
  m.innerHTML = html;
  m.hidden = false;
  document.body.style.overflow = 'hidden';
  m.onclick = onClick;
  requestAnimationFrame(() => m.classList.add('in'));
}
function closeModal() {
  const m = $('#modal');
  m.classList.remove('in');
  m.hidden = true; m.innerHTML = ''; m.onclick = null;
  document.body.style.overflow = '';
}
function ask(title, html, buttons) {
  return new Promise((resolve) => {
    openModal(`<div class="sheet-m small" role="dialog" aria-modal="true" aria-label="${esc(title)}"><h3>${title}</h3>${html}
      <div class="actions">${buttons.map((b) => `<button class="btn ${b.cls || ''}" data-id="${esc(b.id)}" type="button">${esc(b.label)}</button>`).join('')}</div></div>`,
    (e) => {
      if (e.target === $('#modal')) { closeModal(); return resolve(null); }
      const b = e.target.closest('[data-id]');
      if (b) { closeModal(); resolve(b.dataset.id); }
    });
  });
}

function fieldHtml(f, v) {
  const id = 'f_' + f.key;
  const val = v ?? '';
  const ph = f.placeholder ? ` placeholder="${esc(f.placeholder)}"` : '';
  const help = f.help ? `<small>${esc(f.help)}</small>` : '';
  if (f.type === 'textarea') return `<label class="field full"><span>${esc(f.label)}</span><textarea id="${id}" rows="${f.rows || 3}"${ph}>${esc(val)}</textarea>${help}</label>`;
  if (f.type === 'checkbox') return `<label class="field toggle full"><input type="checkbox" id="${id}" ${val ? 'checked' : ''}><span>${esc(f.label)}</span></label>`;
  if (f.type === 'select') {
    const opts = (typeof f.options === 'function' ? f.options() : f.options);
    return `<label class="field ${f.full ? 'full' : ''}"><span>${esc(f.label)}</span><select id="${id}">${opts.map((o) => {
      const [ov, ol] = Array.isArray(o) ? o : [o, o];
      return `<option value="${esc(ov)}" ${String(ov) === String(val) ? 'selected' : ''}>${esc(ol)}</option>`;
    }).join('')}</select>${help}</label>`;
  }
  const mode = f.type === 'number' ? (f.decimal ? ' inputmode="decimal" step="any"' : ' inputmode="numeric"') : '';
  return `<label class="field ${f.full ? 'full' : ''}"><span>${esc(f.label)}</span><input id="${id}" type="${f.type || 'text'}" value="${esc(val)}"${ph}${mode}>${help}</label>`;
}

// 기본 칸만 먼저 보이고, 나머지는 "자세히"를 눌러야 보인다
function openForm({ title, fields, value = {}, onSave, onDelete, extra = '', onExtra, saveLabel = '저장', validate }) {
  const main = fields.filter((f) => !f.more);
  const more = fields.filter((f) => f.more);
  openModal(`<div class="sheet-m" role="dialog" aria-modal="true" aria-label="${esc(title)}">
    <div class="sheet-hd"><h3>${esc(title)}</h3><button class="x" data-a="cancel" type="button" aria-label="닫기">닫기</button></div>
    <div class="form">${main.map((f) => fieldHtml(f, value[f.key])).join('')}</div>
    ${extra}
    ${more.length ? `<details class="more"><summary>자세히 (지도·링크·사진 등)</summary><div class="form">${more.map((f) => fieldHtml(f, value[f.key])).join('')}</div></details>` : ''}
    <div class="actions">
      ${onDelete ? '<button class="btn ghost danger" data-a="del" type="button">지우기</button><span class="grow"></span>' : ''}
      <button class="btn" data-a="cancel" type="button">취소</button>
      <button class="btn primary" data-a="ok" type="button">${esc(saveLabel)}</button>
    </div></div>`,
  async (e) => {
    if (e.target === $('#modal')) return closeModal();
    if (onExtra && onExtra(e) === true) return;
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'cancel') closeModal();
    if (a === 'del') {
      closeModal();
      const c = await ask('정말 지울까요?', '<p>지우면 되돌릴 수 없어요.</p>', [{ id: 'n', label: '아니요' }, { id: 'y', label: '지우기', cls: 'danger' }]);
      if (c === 'y') { onDelete(); markDirty(); render(); toast('지웠어요'); } else openForm({ title, fields, value, onSave, onDelete, extra, onExtra, saveLabel, validate });
    }
    if (a === 'ok') {
      const out = { ...value };
      for (const f of fields) {
        const el = $('#f_' + f.key);
        if (!el) continue;
        out[f.key] = f.type === 'checkbox' ? el.checked : f.type === 'number' ? Number(String(el.value).replace(/[^\d.-]/g, '') || 0) : el.value.trim();
      }
      const bad = validate && validate(out);
      if (bad) { toast(bad); return; }
      closeModal(); onSave(out); markDirty(); render();
    }
  });
  const first = $('#modal .form input, #modal .form textarea');
  if (first && !('ontouchstart' in window)) first.focus();
}

/* ---------------- 스키마 ---------------- */
const TYPES = [['sight', '구경'], ['ticket', '입장권'], ['food', '식사'], ['move', '이동'], ['flight', '비행기'], ['tour', '투어'], ['view', '전망'], ['show', '공연'], ['rest', '휴식'], ['note', '메모']];
const TYPE_LABEL = Object.fromEntries(TYPES);
const KIND_TAG = { ticket: '입장권', show: '공연', tour: '투어', flight: '비행기' };
const AUTO_TYPES = new Set(['sight', 'ticket', 'view', 'show', 'tour']);
// 경비 분류: 기본 목록 + 예전 예산 분류 + 이미 적은 분류 (적어둔 내역의 분류가 사라지지 않게)
const EXP_CATS = ['항공', '숙박', '투어', '입장·공연', '식비', '교통', '쇼핑', '기타'];
const expCats = () => [...new Set([...EXP_CATS, ...(T().budget || []).map((b) => b.category), ...(T().expenses || []).map((e) => e.category)].filter(Boolean))];
const payerOpts = () => [...new Set([...(T().meta.travelers || []), '같이', ...(T().expenses || []).map((e) => e.payer)].filter(Boolean))];
const cityOpts = () => [...new Set([...T().days.map((d) => d.city), ...T().food.map((f) => f.city)])];
const dayOpts = () => [['', '(날짜 안 정함)'], ...T().days.map((d) => [d.date, `${mdw(d.date)} ${d.city}`])];
const PHOTO_FIELDS = [
  { key: 'imagesText', label: '사진 주소', type: 'textarea', rows: 2, placeholder: 'https://… (한 줄에 하나)', more: true },
  { key: 'photoQuery', label: '자동 사진 검색어', placeholder: '예: Puente Nuevo Ronda', full: true, more: true, help: '사진을 못 찾거나 엉뚱하면 현지어·영어 이름으로 바꿔보세요' },
  { key: 'noPhoto', label: '자동 사진 안 보기', type: 'checkbox', more: true },
];
const F = {
  day: [{ key: 'date', label: '날짜', type: 'date' }, { key: 'city', label: '도시' }, { key: 'title', label: '제목', full: true }, { key: 'summary', label: '한 줄 설명', type: 'textarea', rows: 2 }, { key: 'option', label: '아직 고민 중인 날', type: 'checkbox' }],
  item: [
    { key: 'time', label: '시간', type: 'time' }, { key: 'type', label: '종류', type: 'select', options: TYPES },
    { key: 'title', label: '할 일', full: true, placeholder: '예: 알함브라 궁전' },
    { key: 'desc', label: '메모', type: 'textarea', rows: 3, placeholder: '예약 시간, 가는 법, 꿀팁 등' },
    { key: 'map', label: '지도에서 찾을 이름', full: true, placeholder: '장소 이름, 도시', more: true },
    { key: 'link', label: '링크', full: true, placeholder: 'https://…', more: true },
    ...PHOTO_FIELDS,
    { key: 'cover', label: '이 사진을 그날 맨 위 사진으로', type: 'checkbox', more: true },
  ],
  food: [
    { key: 'name', label: '이름', full: true }, { key: 'kind', label: '종류', placeholder: '타파스' }, { key: 'price', label: '가격대', type: 'select', options: [['€', '€ 저렴'], ['€€', '€€ 보통'], ['€€€', '€€€ 비쌈']] },
    { key: 'day', label: '가는 날', type: 'select', options: dayOpts, full: true }, { key: 'menu', label: '먹을 것', full: true }, { key: 'desc', label: '메모', type: 'textarea', rows: 2 },
    { key: 'tried', label: '가봤어요', type: 'checkbox' },
    { key: 'local', label: '현지 이름', more: true }, { key: 'city', label: '도시', more: true }, { key: 'addr', label: '주소', full: true, more: true }, { key: 'hours', label: '영업시간', full: true, more: true },
    { key: 'site', label: '웹사이트', full: true, more: true }, { key: 'insta', label: '인스타그램', full: true, more: true }, { key: 'map', label: '지도에서 찾을 이름', full: true, more: true },
    ...PHOTO_FIELDS,
  ],
  check: [
    { key: 'title', label: '할 일', full: true }, { key: 'due', label: '언제까지', type: 'date' }, { key: 'category', label: '분류', type: 'select', options: ['항공', '숙소', '입장권', '투어', '공연·식당', '준비물', '기타'] },
    { key: 'note', label: '메모', type: 'textarea', rows: 2 }, { key: 'done', label: '끝냈어요', type: 'checkbox' }, { key: 'important', label: '중요해요', type: 'checkbox' },
    { key: 'link', label: '예약 페이지 링크', full: true, more: true },
  ],
  expense: [
    { key: 'label', label: '내용', full: true, placeholder: '예: 엘 링콘시요 저녁' },
    { key: 'amount', label: '금액', type: 'number', decimal: true },
    { key: 'currency', label: '단위', type: 'select', options: [['EUR', '유로 (€)'], ['KRW', '원']] },
    { key: 'category', label: '분류', type: 'select', options: () => expCats() },
    { key: 'payer', label: '누가 냈어요', type: 'select', options: () => payerOpts() },
    { key: 'date', label: '날짜', type: 'date' },
  ],
  flight: [
    { key: 'date', label: '날짜', type: 'date' }, { key: 'status', label: '상태', type: 'select', options: ['미예약', '예약완료', '발권완료'] },
    { key: 'dep', label: '출발 시각' }, { key: 'arr', label: '도착 시각' }, { key: 'booking', label: '예약번호', full: true }, { key: 'note', label: '메모', type: 'textarea', rows: 2 },
    { key: 'label', label: '구분', more: true }, { key: 'airline', label: '항공사', more: true }, { key: 'flightNo', label: '편명', more: true }, { key: 'aircraft', label: '기종', more: true },
    { key: 'from', label: '출발 공항', more: true }, { key: 'to', label: '도착 공항', more: true }, { key: 'duration', label: '비행시간', more: true }, { key: 'terminal', label: '터미널', more: true },
    { key: 'baggage', label: '수하물', full: true, more: true }, { key: 'link', label: '링크', full: true, more: true },
    { key: 'photoQuery', label: '기종 사진 검색어', full: true, more: true }, { key: 'noPhoto', label: '기종 사진 안 보기', type: 'checkbox', more: true },
  ],
  hotel: [
    { key: 'name', label: '숙소 이름', full: true }, { key: 'status', label: '상태', type: 'select', options: ['미예약', '예약완료', '결제완료'] }, { key: 'price', label: '가격' },
    { key: 'checkIn', label: '체크인', type: 'date' }, { key: 'checkOut', label: '체크아웃', type: 'date' }, { key: 'note', label: '메모', type: 'textarea', rows: 2 },
    { key: 'city', label: '도시', more: true }, { key: 'area', label: '위치', full: true, more: true }, { key: 'link', label: '예약 링크', full: true, more: true },
    { key: 'imagesText', label: '사진 주소', type: 'textarea', rows: 2, placeholder: 'https://… (한 줄에 하나)', more: true },
  ],
  note: [{ key: 'title', label: '제목', full: true }, { key: 'body', label: '내용', type: 'textarea', rows: 6 }],
};

function crud(list, schema, title, item, opts = {}) {
  const isNew = !item;
  const hasImg = F[schema].some((f) => f.key === 'imagesText');
  const base = item || opts.defaults || {};
  const value = hasImg ? { ...base, imagesText: extImgs(base.images).map((im) => im.src).join('\n') } : base;
  openForm({
    title: isNew ? `${title} 추가` : `${title} 고치기`,
    fields: F[schema],
    value,
    extra: opts.extra || '',
    onExtra: opts.onExtra,
    saveLabel: isNew ? '추가' : '저장',
    onSave: (v) => {
      if (hasImg) {
        const prev = extImgs(base.images);
        v.images = String(v.imagesText || '').split(/\s+/).map((x) => x.trim()).filter(safeUrl)
          .map((src) => prev.find((im) => im.src === src) || { src, credit: '', link: '' });
        delete v.imagesText;
      }
      if (isNew) list.splice(opts.index ?? list.length, 0, { id: uid(schema[0]), ...v });
      else Object.assign(item, v);
      if (opts.after) opts.after();
    },
    onDelete: isNew ? null : () => { const i = list.indexOf(item); if (i >= 0) list.splice(i, 1); },
    validate: opts.validate,
  });
}
// 시간 순서대로 (시간 없는 메모는 맨 뒤)
const sortByTime = (items) => items.sort((a, b) => (a.time || '99:99').localeCompare(b.time || '99:99'));
const linksHtml = (o) => {
  const out = [];
  const site = safeUrl(o.site || o.link);
  if (site) out.push(`<a class="lk" href="${esc(site)}" target="_blank" rel="noopener">${esc(o.linkLabel || '웹사이트')}</a>`);
  const insta = safeUrl(o.insta);
  if (insta) out.push(`<a class="lk" href="${esc(insta)}" target="_blank" rel="noopener">인스타그램</a>`);
  if (o.map) out.push(`<a class="lk" href="${mapUrl(o.map)}" target="_blank" rel="noopener">지도</a>`);
  return out.length ? `<div class="links">${out.join('')}</div>` : '';
};



/* ---------------- 사진 ---------------- */
const photoSrc = (p) => (p && (p.url || '')) || '';
const extImgs = (list) => (list || []).filter((im) => im && safeUrl(im.src));
// 직접 고른 사진 + 저장소에 올린 사진
const allImgs = (o) => [...extImgs(o.images), ...(o.photos || []).filter(photoSrc).map((p, i) => ({ src: photoSrc(p), credit: '직접 올린 사진', link: '', up: i }))];
// 위키미디어 썸네일은 표준 너비(330·960)로만 요청
function sized(src, w) {
  const s = String(src || '');
  if (/commons\.wikimedia\.org\/wiki\/Special:FilePath\//.test(s)) return /[?&]width=\d+/.test(s) ? s.replace(/([?&])width=\d+/, `$1width=${w}`) : s + (s.includes('?') ? '&' : '?') + 'width=' + w;
  if (/upload\.wikimedia\.org\/.+\/thumb\//.test(s)) return s.replace(/\/\d+px-([^/]+)$/, `/${w}px-$1`);
  return s;
}
const firstChar = (s) => { const m = String(s || '').replace(/^[(\s—-]+/, '').match(/[가-힣A-Za-z0-9]/); return m ? m[0] : '·'; };

// 사진 한 장 (못 불러오면 글자 칸으로 바뀜)
function imgTag(im, { cls = '', w = 960, zoom = true, alt = '', letter = '', cityName = '' } = {}) {
  const z = zoom ? ` data-zoom="${esc(sized(im.src, 960))}" data-credit="${esc(im.credit || '')}" data-link="${esc(safeUrl(im.link))}"` : '';
  return `<img class="ph ${cls}" src="${esc(sized(im.src, w))}" alt="${esc(alt)}" loading="lazy" decoding="async" referrerpolicy="no-referrer" data-letter="${esc(letter)}" data-city="${esc(cityName)}"${z}>`;
}
function letterTag(text, cityName, cls = '') {
  return `<span class="ph ph-letter ${cls}" style="--c:${city(cityName).c}" aria-hidden="true">${esc(firstChar(text))}</span>`;
}

/* ---------------- 위키미디어 커먼즈 자동 사진 ----------------
 * 장소 이름으로 커먼즈를 검색해서, 이름이 실제로 파일 제목·설명에 들어 있는 사진만 고른다.
 * 결과는 이 기기에 30일 캐시 (못 찾은 건 3일 뒤 다시 시도).
 */
const GENERIC = new Set(('de del la las el los da do dos das d l the of y e i a en em al san sant santa sao st plaza placa praca calle carrer rua avenida avinguda passeig paseo ' +
  'barrio barri bairro museo museu museum casa palacio palau palace iglesia esglesia igreja church catedral cathedral castillo castell castelo castle torre tower parque parc park ' +
  'mercado mercat market mirador miradouro view vista bar restaurante restaurant cafe bodega bodegas taberna tasca cerveceria cervejaria cerveseria granja confiteria fonda ' +
  'jardin jardins garden puerta porta gate puente pont ponte bridge centro sevilla seville lisboa lisbon granada ronda sintra barcelona montserrat spain espana portugal ' +
  'noche night interior exterior city old new airlines airline air airways cuevas cueva').split(' '));
const BAD = /\b(map|mapa|plano|plan|planol|logo|escudo|coat of arms|flag|bandera|bandeira|diagram|signature|firma|poster|cartel|stamp|sello|selo|coin|moneda|ticket|billete|bilhete|drawing|dibujo|engraving|grabado|lithograph|litografia|postcard|postal|aerial|satellite)\b/;
const norm = (s) => String(s || '').replace(/<[^>]*>/g, ' ').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const has = (hay, w) => (' ' + hay + ' ').includes(' ' + w + ' ');

async function commonsSearch(q, { kind = 'sight', cityName = '' } = {}) {
  const url = 'https://commons.wikimedia.org/w/api.php?' + new URLSearchParams({
    action: 'query', format: 'json', formatversion: '2', origin: '*',
    generator: 'search', gsrsearch: q + ' filetype:bitmap', gsrnamespace: '6', gsrlimit: '15',
    prop: 'imageinfo', iiprop: 'url|size|mime|extmetadata', iiurlwidth: '960',
    iiextmetadatafilter: 'Artist|LicenseShortName|ImageDescription',
  });
  const res = await fetchT(url, {}, 8000);
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const j = await res.json();
  const cityW = city(cityName).alt || [];
  const toks = norm(q).split(' ').filter(Boolean);
  const strong = toks.filter((w) => !GENERIC.has(w) && (w.length >= 4 || /\d{3}/.test(w)));
  const pt = toks.filter((w) => !cityW.includes(w));
  const phrase = pt.length >= 2 ? pt.join(' ') : '';
  const out = [];
  for (const p of (j.query && j.query.pages) || []) {
    const ii = p.imageinfo && p.imageinfo[0];
    if (!ii || !ii.thumburl || !/^image\/(jpeg|png|webp)$/.test(ii.mime || '')) continue;
    if (ii.width < 800 || ii.height < 450) continue;
    const ratio = ii.width / ii.height;
    if (ratio < 0.55 || ratio > 2.4) continue;
    const md = ii.extmetadata || {};
    const title = norm(String(p.title || '').replace(/^File:/i, '').replace(/\.[a-z0-9]+$/i, ''));
    if (BAD.test(title)) continue;
    const hay = title + ' ' + norm(md.ImageDescription && md.ImageDescription.value).slice(0, 500);
    const sm = strong.filter((w) => has(hay, w)).length;
    const ph = !!phrase && (' ' + hay + ' ').includes(' ' + phrase + ' ');
    const cm = cityW.some((w) => has(hay, w));
    const ok = kind === 'food' ? (ph || (sm >= 1 && cm) || sm >= 2)
      : kind === 'plane' ? sm >= 2
        : (ph || sm >= 2 || (sm >= 1 && (cm || strong.length === 1)));
    if (!ok) continue;
    const artist = md.Artist ? String(md.Artist.value).replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim().slice(0, 40) : '';
    const lic = md.LicenseShortName ? String(md.LicenseShortName.value).replace(/<[^>]*>/g, '').trim() : '';
    out.push({ src: ii.thumburl, link: ii.descriptionurl || '', credit: [artist, lic].filter(Boolean).join(', ') + ' / Wikimedia Commons', score: (ph ? 3 : 0) + sm + (cm ? 1 : 0), i: p.index || 99 });
  }
  out.sort((a, b) => b.score - a.score || a.i - b.i);
  return out.slice(0, 4).map(({ src, link, credit }) => ({ src, link, credit }));
}

const PIC = {
  KEY: 'trip.pics.v2', mem: null, pending: new Map(), queue: [], active: 0, failAt: {},
  all() {
    if (!this.mem) { try { this.mem = JSON.parse(store.get(this.KEY) || '{}') || {}; } catch { this.mem = {}; } }
    return this.mem;
  },
  get(q) {
    const r = this.all()[q];
    if (!r || !Array.isArray(r.r)) return null;
    const age = Date.now() - r.t;
    if (age > 30 * 864e5 || (!r.r.length && age > 3 * 864e5)) return null;
    return r.r;
  },
  put(q, r) {
    const m = this.all();
    m[q] = { t: Date.now(), r };
    const ks = Object.keys(m);
    if (ks.length > 300) ks.sort((a, b) => m[a].t - m[b].t).slice(0, ks.length - 300).forEach((k) => delete m[k]);
    store.set(this.KEY, JSON.stringify(m));
  },
  load(q, opt) {
    const hit = this.get(q);
    if (hit) return Promise.resolve(hit);
    if (Date.now() - (this.failAt[q] || 0) < 60000) return Promise.resolve([]);
    if (this.pending.has(q)) return this.pending.get(q);
    const p = new Promise((resolve) => this.queue.push({ q, opt, resolve }));
    this.pending.set(q, p);
    this.pump();
    return p;
  },
  pump() {
    while (this.active < 2 && this.queue.length) {
      const job = this.queue.shift();
      this.active++;
      commonsSearch(job.q, job.opt)
        .then((r) => { this.put(job.q, r); job.resolve(r); })
        .catch(() => { this.failAt[job.q] = Date.now(); job.resolve([]); })
        .finally(() => { this.active--; this.pending.delete(job.q); this.pump(); });
    }
  },
};

function refObj(ref) {
  const [kind, a, b] = String(ref || '').split(':');
  const t = T();
  if (kind === 'item') { const d = t.days.find((x) => x.id === a); return d && d.items.find((x) => x.id === b); }
  const list = { food: t.food, flight: t.flights, hotel: t.hotels }[kind];
  return list && list.find((x) => x.id === a);
}

/* variant — thumb: 목록의 작은 사진(못 찾으면 글자 칸) · cover: 그날 맨 위 큰 사진(못 찾으면 없음) · card: 맛집 가로 카드 */
function autoPick(res, ref) {
  const obj = refObj(ref) || {};
  return res[Math.abs(Number(obj.autoIdx) || 0) % res.length];
}
function autoBlock(ref, q, { kind = 'sight', cityName = '', variant = 'thumb', letter = '' } = {}) {
  const attrs = `data-ref="${esc(ref)}" data-q="${esc(q)}" data-kind="${kind}" data-city="${esc(cityName)}" data-variant="${variant}" data-letter="${esc(letter)}"`;
  const hit = PIC.get(q);
  const inner = (res) => res && res.length ? imgTag(autoPick(res, ref), { cls: 'v-' + variant, w: variant === 'cover' ? 960 : 330, zoom: variant !== 'card', letter, cityName })
    : variant === 'cover' ? '' : letterTag(letter, cityName, 'v-' + variant);
  if (hit) return `<span class="auto v-${variant}" ${attrs} data-done="1">${inner(hit)}</span>`;
  return `<span class="auto v-${variant}" ${attrs}>${inner(null)}</span>`;
}
let autoIO = null;
function observeAutos(root) {
  if (autoIO) autoIO.disconnect();
  const els = $$('.auto:not([data-done])', root);
  if (!els.length) return;
  if (!('IntersectionObserver' in window)) { els.forEach(fillAuto); return; }
  autoIO = new IntersectionObserver((ents) => ents.forEach((e) => {
    if (e.isIntersecting) { autoIO.unobserve(e.target); fillAuto(e.target); }
  }), { rootMargin: '600px 0px' });
  els.forEach((el) => autoIO.observe(el));
}
async function fillAuto(el) {
  if (el.dataset.done) return;
  el.dataset.done = '1';
  const d = el.dataset;
  const res = await PIC.load(d.q, { kind: d.kind, cityName: d.city });
  if (!el.isConnected || !res.length) return;
  el.innerHTML = imgTag(autoPick(res, d.ref), { cls: 'v-' + d.variant, w: d.variant === 'cover' ? 960 : 330, zoom: d.variant !== 'card', letter: d.letter, cityName: d.city });
  el.closest('.has-cover-slot')?.classList.add('has-cover');
}
// 사진 고르기 (고치기 화면 안에서): 다른 사진 / 이 사진 고정 / 안 보기
function photoTools(o, ref, q) {
  if (!q) return '';
  const mine = allImgs(o).length;
  const res = PIC.get(q) || [];
  if (mine) return '';
  return `<div class="ptools"><span>자동으로 찾은 사진</span>
    ${res.length > 1 ? `<button class="btn sm" data-pa="next" data-ref="${esc(ref)}" type="button">다른 사진</button>` : ''}
    ${res.length ? `<button class="btn sm" data-pa="pin" data-ref="${esc(ref)}" data-q="${esc(q)}" type="button">이 사진으로 고정</button>` : ''}
    <button class="btn sm" data-pa="hide" data-ref="${esc(ref)}" type="button">${o.noPhoto ? '다시 보이기' : '사진 안 보기'}</button></div>`;
}
function photoAction(b) {
  const obj = refObj(b.dataset.ref);
  if (!obj) return false;
  const pa = b.dataset.pa;
  if (pa === 'next') { obj.autoIdx = (Number(obj.autoIdx) || 0) + 1; toast('다른 사진으로 바꿨어요'); }
  if (pa === 'hide') { obj.noPhoto = !obj.noPhoto; toast(obj.noPhoto ? '사진을 안 보이게 했어요' : '사진을 다시 보여줘요'); }
  if (pa === 'pin') {
    const res = PIC.get(b.dataset.q) || [];
    const im = res.length ? autoPick(res, b.dataset.ref) : null;
    if (!im) return false;
    obj.images = [{ ...im }];
    delete obj.autoIdx;
    toast('이 사진으로 고정했어요');
  }
  closeModal(); markDirty(); render();
  return true;
}

/* 저장소에 사진 올리기 (맛집·항공·숙소) */
async function resizeImage(file) {
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    return await new Promise((r) => c.toBlob((b) => r(b || file), 'image/jpeg', 0.85));
  } catch { return file; }
}
function pickPhotos(ref) {
  const obj = refObj(ref);
  if (!obj) return;
  if (!S.assets) { closeModal(); return openConnect(); }
  const inp = document.createElement('input');
  inp.type = 'file'; inp.accept = 'image/*'; inp.multiple = true;
  inp.onchange = async () => {
    const files = [...inp.files].slice(0, 6);
    if (!files.length) return;
    closeModal();
    toast(`사진 ${files.length}장 올리는 중…`, 8000);
    obj.photos = obj.photos || [];
    let ok = 0;
    for (const f of files) {
      try { const r = await S.assets.upload(await resizeImage(f)); obj.photos.push({ id: r.id, url: r.url }); ok++; } catch { /* 다음 파일 */ }
    }
    if (ok) { markDirty(); render(); toast(`사진 ${ok}장 추가했어요`); } else toast('사진을 올리지 못했어요');
  };
  inp.click();
}
function uploadTools(o, ref) {
  const ups = (o.photos || []).filter(photoSrc);
  return `<div class="ptools"><span>직접 올린 사진 ${ups.length}장</span><button class="btn sm" data-up="${esc(ref)}" type="button">사진 올리기</button>
    ${ups.map((p, i) => `<button class="btn sm ghost danger" data-delphoto="${esc(ref)}:${i}" type="button">${i + 1}번 지우기</button>`).join('')}</div>`;
}
async function delPhoto(b) {
  const parts = b.dataset.delphoto.split(':');
  const i = Number(parts.pop());
  const obj = refObj(parts.join(':'));
  if (!obj || !obj.photos) return;
  closeModal();
  const c = await ask('이 사진을 지울까요?', '', [{ id: 'n', label: '아니요' }, { id: 'y', label: '지우기', cls: 'danger' }]);
  if (c !== 'y') return;
  const [p] = obj.photos.splice(i, 1);
  if (p && p.id && S.assets) { try { await S.assets.delete(p.id); } catch { /* 이미 없음 */ } }
  markDirty(); render();
}

function lightbox(src, credit, link) {
  const l = safeUrl(link);
  openModal(`<div class="lightbox" role="dialog" aria-modal="true" aria-label="사진 크게 보기">
      <img src="${esc(src)}" alt="" referrerpolicy="no-referrer">
      <p>${credit ? (l ? `<a href="${esc(l)}" target="_blank" rel="noopener">사진: ${esc(credit)}</a>` : `사진: ${esc(credit)}`) : ''}</p>
      <button class="btn" type="button">닫기</button></div>`,
  (e) => { if (!e.target.closest('a')) closeModal(); });
}

// 깨진 사진은 글자 칸으로 (큰 사진은 그냥 숨김)
document.addEventListener('error', (e) => {
  const im = e.target;
  if (!(im instanceof HTMLImageElement) || !im.classList.contains('ph')) return;
  if (im.classList.contains('v-cover') || im.closest('.cover')) {
    const cov = im.closest('.cover');
    if (cov) cov.classList.remove('has-cover');
    im.remove();
    return;
  }
  const s = document.createElement('span');
  s.className = 'ph ph-letter ' + [...im.classList].filter((c) => c.startsWith('v-')).join(' ');
  s.style.setProperty('--c', city(im.dataset.city || '').c);
  s.textContent = firstChar(im.dataset.letter || '');
  im.replaceWith(s);
}, true);



/* ---------------- 렌더링 ---------------- */
function render() {
  const t = T();
  renderHeader(t);
  $('#whoBtn').textContent = S.me || '누구세요?';
  $$('#tabs button').forEach((b) => { const on = b.dataset.tab === S.tab; b.classList.toggle('on', on); b.setAttribute('aria-current', on ? 'page' : 'false'); });
  const v = $('#view');
  S.viewClick = null; S.viewChange = null;
  ({ days: viewDays, check: viewCheck, food: viewFood, money: viewMoney, info: viewInfo }[S.tab] || viewDays)(v);
  observeAutos(v);
  renderSaveState();
}

function citySegments(t) {
  const segs = [];
  t.days.forEach((d) => { const l = segs[segs.length - 1]; if (l && l.city === d.city) l.to = d.date; else segs.push({ city: d.city, from: d.date, to: d.date }); });
  return segs;
}
function renderHeader(t) {
  const today = todayStr();
  const dleft = daysBetween(today, t.meta.start);
  $('#dday').textContent = dleft > 0 ? `D-${dleft}` : today <= t.meta.end ? `여행 ${1 - dleft}일째` : '다녀왔어요';
  $('#heroTitle').textContent = t.meta.title;
  const s = parseD(t.meta.start), e = parseD(t.meta.end);
  const nights = t.hotels.reduce((n, h) => n + Math.max(0, daysBetween(h.checkIn, h.checkOut)), 0) || Math.max(0, t.days.length - 1);
  $('#heroSub').textContent = `${s.getMonth() + 1}월 ${s.getDate()}일 ~ ${e.getMonth() + 1}월 ${e.getDate()}일, ${nights}박 ${daysBetween(t.meta.start, t.meta.end) + 1}일`;
  $('#route').innerHTML = citySegments(t).map((g) => `<span class="rt" style="--c:${city(g.city).c}">${esc(g.city)}</span>`).join('<span class="rt-arrow" aria-hidden="true"></span>');
  const who = t.meta.updatedBy || '';
  $('#updated').textContent = t.meta.updatedAt ? `마지막 수정: ${who}${who ? iga(who) : ''} ${ago(t.meta.updatedAt)}` : '';
}

/* ---------------- 일정 ---------------- */
function coverOf(d) {
  const withImg = (d.items || []).filter((i) => allImgs(i).length);
  const pick = withImg.find((i) => i.cover) || withImg.find((i) => i.type === 'ticket') || withImg.find((i) => AUTO_TYPES.has(i.type)) || withImg[0];
  return pick ? { item: pick, im: allImgs(pick)[0] } : null;
}
const autoQ = (i) => (i.noPhoto || !AUTO_TYPES.has(i.type)) ? '' : String(i.photoQuery || i.map || '').replace(/[,()]/g, ' ').replace(/\s+/g, ' ').trim();
const foodQ = (f) => (f.noPhoto ? '' : String(f.photoQuery || `${f.local || f.name} ${city(f.city).en}`).replace(/[,()]/g, ' ').replace(/\s+/g, ' ').trim());

function viewDays(v) {
  const t = T();
  const today = todayStr();
  if (!S.day || (S.day !== 'all' && !t.days.some((d) => d.id === S.day))) S.day = t.days.find((d) => d.date === today)?.id || t.days[0]?.id || 'all';
  const dates = t.days.map((d) => {
    const dt = parseD(d.date);
    const wd = dt.getDay();
    const on = S.day === d.id;
    return `<button class="dt ${on ? 'on' : ''} ${wd === 0 ? 'sun' : wd === 6 ? 'sat' : ''}" data-day="${d.id}" style="--c:${city(d.city).c}" aria-pressed="${on}" type="button"
      aria-label="${dt.getMonth() + 1}월 ${dt.getDate()}일 ${WD[wd]}요일 ${esc(d.city)}${d.option ? ', 고민 중' : ''}">
      <span class="dt-w">${WD[wd]}</span><span class="dt-d">${dt.getDate()}</span><span class="dt-c">${esc(d.city)}</span>${d.option ? '<span class="dt-q">고민</span>' : ''}</button>`;
  }).join('');
  const list = S.day === 'all' ? t.days : t.days.filter((d) => d.id === S.day);
  v.innerHTML = `<div class="dates" id="dates">${dates}<button class="dt all ${S.day === 'all' ? 'on' : ''}" data-day="all" aria-pressed="${S.day === 'all'}" type="button"><span class="dt-d">전체</span><span class="dt-c">한눈에</span></button></div>
    ${list.map(dayPage).join('')}
    <button class="add-line" data-act="addDay" type="button">+ 날짜 추가</button>`;
  const on = $('.dt.on', v);
  if (on) { const box = $('#dates'); box.scrollLeft = on.offsetLeft - box.clientWidth / 2 + on.offsetWidth / 2; }

  S.viewClick = (e) => {
    const c = e.target.closest('.dt');
    if (c) { S.day = c.dataset.day; store.set(LS.day, S.day, true); render(); return; }
    if (e.target.closest('a')) return;
    const b = e.target.closest('[data-act], [data-edit]');
    if (!b) return;
    const act = b.dataset.act;
    if (act === 'addDay') return crud(t.days, 'day', '날짜', null, { defaults: { date: t.days.at(-1)?.date || t.meta.start, city: t.days.at(-1)?.city || '', items: [] }, after: () => { t.days.forEach((d) => { d.items = d.items || []; }); t.days.sort((a, c2) => a.date.localeCompare(c2.date)); } });
    const day = t.days.find((d) => d.id === b.dataset.day);
    if (act === 'editDay' && day) return crud(t.days, 'day', '날짜', day, { after: () => t.days.sort((a, c2) => a.date.localeCompare(c2.date)) });
    if (act === 'addItem' && day) return crud(day.items, 'item', '일정', null, { defaults: { type: 'sight', time: '' }, after: () => sortByTime(day.items) });
    if (b.dataset.edit) {
      const [, did, iid] = b.dataset.edit.split(':');
      const d2 = t.days.find((d) => d.id === did);
      const item = d2?.items.find((i) => i.id === iid);
      if (!item) return;
      const ref = `item:${did}:${iid}`;
      crud(d2.items, 'item', '일정', item, {
        after: () => sortByTime(d2.items),
        extra: photoTools(item, ref, autoQ({ ...item, noPhoto: false })),
        onExtra: (ev) => { const pb = ev.target.closest('[data-pa]'); return pb ? photoAction(pb) : false; },
      });
    }
  };
}

function dayPage(d) {
  const t = T();
  const dt = parseD(d.date);
  const ci = city(d.city);
  const idx = t.days.indexOf(d) + 1;
  const stay = t.hotels.find((h) => h.checkIn <= d.date && d.date < h.checkOut);
  const foods = t.food.filter((f) => f.day === d.date);
  const cov = coverOf(d);
  let coverImg = '';
  if (cov) coverImg = imgTag(cov.im, { cls: 'v-cover', alt: cov.item.title, letter: cov.item.title, cityName: d.city });
  else {
    const first = (d.items || []).find((i) => autoQ(i));
    if (first) coverImg = autoBlock(`item:${d.id}:${first.id}`, autoQ(first), { cityName: d.city, variant: 'cover', letter: first.title });
  }
  const hasCover = !!cov || (coverImg && /<img/.test(coverImg));
  const stayName = stay ? (/미정/.test(stay.name) ? '아직 안 정했어요' : stay.name) : '';
  return `<section class="day" style="--c:${ci.c}" aria-label="${dt.getMonth() + 1}월 ${dt.getDate()}일">
    <div class="cover has-cover-slot ${hasCover ? 'has-cover' : ''}">
      ${coverImg}
      <div class="cover-txt">
        <p class="cover-k"><span>Day ${idx}</span><span>${dt.getMonth() + 1}월 ${dt.getDate()}일 ${WD[dt.getDay()]}요일</span><span class="city-tag">${esc(d.city)}</span></p>
        <h2>${esc(d.title)}${d.option ? ' <span class="badge warn">고민 중</span>' : ''}</h2>
      </div>
    </div>
    ${d.summary ? `<p class="day-sum">${esc(d.summary)}</p>` : ''}
    <div class="day-meta">
      ${stay ? `<p class="stay"><span>오늘 밤 숙소</span><b>${esc(stayName)}</b>${stay.status && stay.status !== '미예약' ? `<span class="badge ok">${esc(stay.status)}</span>` : ''}</p>` : '<span></span>'}
      <button class="link-btn" data-act="editDay" data-day="${d.id}" type="button">날짜 정보 고치기</button>
    </div>
    <ol class="card rows">${(d.items || []).map((i) => row(d, i, cov)).join('')}
      <li class="row-add"><button class="add-line in" data-act="addItem" data-day="${d.id}" type="button">+ 일정 추가</button></li></ol>
    ${foods.length ? `<h3 class="sec">이 날의 맛집</h3><div class="hscroll">${foods.map((f) => `
      <a class="fcard" href="${mapUrl(f.map || f.name + ', ' + f.city)}" target="_blank" rel="noopener">
        ${allImgs(f).length ? imgTag(allImgs(f)[0], { cls: 'v-card', w: 330, zoom: false, letter: f.name, cityName: f.city }) : foodQ(f) ? autoBlock('food:' + f.id, foodQ(f), { kind: 'food', cityName: f.city, variant: 'card', letter: f.name }) : letterTag(f.name, f.city, 'v-card')}
        <b>${esc(f.name)}</b><small>${esc(f.kind || '')} ${esc(f.price || '')}</small></a>`).join('')}</div>` : ''}
  </section>`;
}

function row(d, i, cov) {
  const k = `item:${d.id}:${i.id}`;
  if (i.type === 'note') {
    return `<li class="row note" data-edit="${k}" tabindex="0" role="button" aria-label="${esc(i.title)} 고치기">
      <span class="row-time">${esc(i.time || '메모')}</span>
      <div class="row-main"><p class="row-title">${esc(i.title)}</p>${i.desc ? `<p class="row-desc">${esc(i.desc)}</p>` : ''}</div></li>`;
  }
  const tag = KIND_TAG[i.type];
  let imgs = allImgs(i);
  if (cov && cov.item === i) imgs = imgs.slice(1);
  let ph = '';
  if (imgs.length) ph = imgTag(imgs[0], { cls: 'v-thumb', w: 330, alt: i.title, letter: i.title, cityName: d.city });
  else if (!(cov && cov.item === i) && autoQ(i)) ph = autoBlock(k, autoQ(i), { cityName: d.city, variant: 'thumb', letter: i.title });
  return `<li class="row t-${esc(i.type)}" data-edit="${k}" tabindex="0" role="button" aria-label="${esc(i.time || '')} ${esc(i.title)} 고치기">
    <span class="row-time">${esc(i.time || '')}</span>
    <div class="row-main">
      <p class="row-title">${esc(i.title)}${tag ? ` <span class="tag tg-${esc(i.type)}">${tag}</span>` : ''}</p>
      ${i.desc ? `<p class="row-desc">${esc(i.desc)}</p>` : ''}
      ${linksHtml({ link: i.link, map: i.map })}
    </div>
    ${ph ? `<div class="row-ph">${ph}</div>` : ''}</li>`;
}

/* ---------------- 예약 체크리스트 ---------------- */
function viewCheck(v) {
  const t = T();
  const done = t.checklist.filter((c) => c.done).length;
  const pct = t.checklist.length ? Math.round((done / t.checklist.length) * 100) : 0;
  const cats = [...new Set(t.checklist.map((c) => c.category))];
  const today = todayStr();
  v.innerHTML = `<div class="card pad prog">
      <div class="prog-top"><b>${t.checklist.length}개 중 ${done}개 끝냈어요</b><span>${pct}%</span></div>
      <div class="pbar" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><i style="width:${pct}%"></i></div>
      <p class="hint">동그라미를 누르면 체크돼요. 글자를 누르면 고칠 수 있어요.</p>
    </div>
    ${cats.map((c) => `<h3 class="sec">${esc(c)}</h3><div class="card rows">${t.checklist.filter((x) => x.category === c)
      .sort((a, b) => (a.done - b.done) || ((b.important ? 1 : 0) - (a.important ? 1 : 0)) || String(a.due).localeCompare(String(b.due)))
      .map((x) => {
        const left = x.due ? daysBetween(today, x.due) : null;
        const cls = left === null || x.done ? '' : left < 0 ? 'late' : left <= 14 ? 'soon' : '';
        const u = safeUrl(x.link);
        const dd = x.due ? parseD(x.due) : null;
        return `<div class="ck ${x.done ? 'done' : ''}">
          <label class="ck-box"><input type="checkbox" data-ck="${x.id}" ${x.done ? 'checked' : ''} aria-label="${esc(x.title)} 끝냄"><span></span></label>
          <div class="ck-main" data-edit="check:${x.id}" tabindex="0" role="button" aria-label="${esc(x.title)} 고치기">
            <p class="ck-title">${esc(x.title)}${x.important && !x.done ? ' <span class="badge warn">중요</span>' : ''}</p>
            <p class="ck-meta">${dd ? `<span>${dd.getMonth() + 1}월 ${dd.getDate()}일까지</span>` : ''}${!x.done && left !== null ? `<span class="dd ${cls}">${left < 0 ? `${-left}일 지남` : left === 0 ? '오늘까지' : `D-${left}`}</span>` : ''}</p>
            ${x.note ? `<p class="ck-note">${esc(x.note)}</p>` : ''}
            ${u ? `<div class="links"><a class="lk" href="${esc(u)}" target="_blank" rel="noopener">예약 페이지</a></div>` : ''}
          </div></div>`;
      }).join('')}</div>`).join('')}
    <button class="add-line" data-act="add" type="button">+ 할 일 추가</button>`;
  S.viewChange = (e) => {
    const cb = e.target.closest('[data-ck]');
    if (!cb) return;
    const x = t.checklist.find((c) => c.id === cb.dataset.ck);
    x.done = cb.checked;
    markDirty();
    setTimeout(render, 250);
  };
  S.viewClick = (e) => {
    if (e.target.closest('a, .ck-box')) return;
    const b = e.target.closest('[data-act], [data-edit]');
    if (!b) return;
    if (b.dataset.act === 'add') return crud(t.checklist, 'check', '할 일', null, { defaults: { category: '기타' } });
    const x = t.checklist.find((c) => `check:${c.id}` === b.dataset.edit);
    if (x) crud(t.checklist, 'check', '할 일', x);
  };
}

/* ---------------- 맛집 ---------------- */
function viewFood(v) {
  const t = T();
  const cities = ['전체', ...cityOpts().filter((c) => t.food.some((f) => f.city === c))];
  if (!cities.includes(S.city)) S.city = '전체';
  const list = t.food.filter((f) => S.city === '전체' || f.city === S.city);
  const tried = t.food.filter((f) => f.tried).length;
  const kv = (label, val) => val ? `<div><dt>${label}</dt><dd>${esc(val)}</dd></div>` : '';
  const price = (p) => { const n = Math.max(0, Math.min(3, String(p || '').length)); return n ? `<span class="price" aria-label="가격 ${n}단계">${'€'.repeat(n)}<i>${'€'.repeat(3 - n)}</i></span>` : ''; };
  v.innerHTML = `<div class="chips">${cities.map((c) => `<button class="chip ${S.city === c ? 'on' : ''}" data-city="${esc(c)}" type="button">${esc(c)}${c !== '전체' ? ` <i>${t.food.filter((f) => f.city === c).length}</i>` : ''}</button>`).join('')}</div>
    <p class="hint top">${t.food.length}곳 중 ${tried}곳 가봤어요. 카드를 누르면 고칠 수 있어요. 영업시간은 가기 전에 지도에서 한 번 더 확인해요.</p>
    ${list.map((f) => `<article class="card food ${f.tried ? 'tried' : ''}" data-edit="food:${f.id}" tabindex="0" role="button" aria-label="${esc(f.name)} 고치기">
      <div class="food-ph">${allImgs(f).length ? imgTag(allImgs(f)[0], { cls: 'v-thumb', w: 330, alt: f.name, letter: f.name, cityName: f.city }) : foodQ(f) ? autoBlock('food:' + f.id, foodQ(f), { kind: 'food', cityName: f.city, variant: 'thumb', letter: f.name }) : letterTag(f.name, f.city, 'v-thumb')}</div>
      <div class="food-main">
        <div class="food-top"><h3>${esc(f.name)}</h3><button class="tried-btn ${f.tried ? 'on' : ''}" data-tried="${f.id}" aria-pressed="${!!f.tried}" type="button">${f.tried ? '가봤어요' : '가볼 곳'}</button></div>
        ${f.local ? `<p class="food-local">${esc(f.local)}</p>` : ''}
        <p class="food-tags"><span class="city-tag" style="--c:${city(f.city).c}">${esc(f.city)}</span>${f.kind ? `<span>${esc(f.kind)}</span>` : ''}${price(f.price)}${f.day ? `<span>${esc(mdw(f.day))}</span>` : ''}</p>
      </div>
      <div class="food-more">
        ${f.desc ? `<p class="food-desc">${esc(f.desc)}</p>` : ''}
        <dl class="kv">${kv('메뉴', f.menu)}${kv('주소', f.addr)}${kv('영업', f.hours)}</dl>
        ${linksHtml({ site: f.site, insta: f.insta, map: f.map || `${f.name}, ${f.city}` })}
      </div>
    </article>`).join('') || '<p class="empty">아직 없어요</p>'}
    <button class="add-line" data-act="add" type="button">+ 맛집 추가</button>`;
  S.viewClick = (e) => {
    const cb = e.target.closest('[data-city]');
    if (cb) { S.city = cb.dataset.city; return render(); }
    const tb = e.target.closest('[data-tried]');
    if (tb) { const f = t.food.find((x) => x.id === tb.dataset.tried); f.tried = !f.tried; markDirty(); render(); return; }
    if (e.target.closest('a')) return;
    const b = e.target.closest('[data-act], [data-edit]');
    if (!b) return;
    if (b.dataset.act === 'add') return crud(t.food, 'food', '맛집', null, { defaults: { city: S.city === '전체' ? '' : S.city, price: '€€', photos: [] } });
    const f = t.food.find((x) => `food:${x.id}` === b.dataset.edit);
    if (!f) return;
    const ref = 'food:' + f.id;
    crud(t.food, 'food', '맛집', f, {
      extra: photoTools(f, ref, foodQ({ ...f, noPhoto: false })) + uploadTools(f, ref),
      onExtra: (ev) => photoExtra(ev),
    });
  };
}
function photoExtra(ev) {
  const pb = ev.target.closest('[data-pa]');
  if (pb) return photoAction(pb);
  const up = ev.target.closest('[data-up]');
  if (up) { pickPhotos(up.dataset.up); return true; }
  const dp = ev.target.closest('[data-delphoto]');
  if (dp) { delPhoto(dp); return true; }
  return false;
}

/* ---------------- 경비 ---------------- */
const CAT_COLOR = { '항공': '#2F6BF4', '숙박': '#8E7CF0', '투어': '#5FA05A', '입장·공연': '#E5527A', '식비': '#F07C3E', '교통': '#19A7A0', '쇼핑': '#E9A23B', '기타': '#8B95A1' };
const MORE_COLORS = ['#3B9AE1', '#C46BD6', '#7A8B3A', '#D9534F', '#4F6D7A'];
function catColor(c) {
  if (CAT_COLOR[c]) return CAT_COLOR[c];
  let h = 0;
  for (const ch of String(c)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return MORE_COLORS[h % MORE_COLORS.length];
}
const eur = (n) => '€' + (Number(n) || 0).toLocaleString('ko-KR', { maximumFractionDigits: 2 });
const amountOk = (o) => (Number(o.amount) > 0 ? '' : '금액을 적어주세요');

function viewMoney(v) {
  const t = T();
  t.expenses = t.expenses || [];
  const rate = Number(t.meta.rate) || 1700;
  const krw = (e) => (e.currency === 'EUR' ? (Number(e.amount) || 0) * rate : (Number(e.amount) || 0));
  const list = t.expenses;
  const total = list.reduce((s, e) => s + krw(e), 0);
  const eurSum = list.filter((e) => e.currency === 'EUR').reduce((s, e) => s + (Number(e.amount) || 0), 0);
  const wonSum = list.filter((e) => e.currency !== 'EUR').reduce((s, e) => s + (Number(e.amount) || 0), 0);
  const people = (t.meta.travelers || []).length || 2;
  // 분류별로 묶기 (많이 쓴 분류부터)
  const groups = [];
  for (const e of list) {
    const cat = e.category || '기타';
    let g = groups.find((x) => x.cat === cat);
    if (!g) groups.push((g = { cat, sum: 0, items: [] }));
    g.sum += krw(e);
    g.items.push(e);
  }
  groups.sort((a, b) => b.sum - a.sum);
  for (const g of groups) g.items.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  const share = (n) => (total > 0 ? (n / total) * 100 : 0);
  const shareLabel = (n) => { const x = share(n); return x > 0 && x < 1 ? '1% 미만' : Math.round(x) + '%'; };
  S.openCats = S.openCats || new Set();
  const inTrip = todayStr() >= t.meta.start && todayStr() <= t.meta.end;
  const cats = expCats();
  const payers = payerOpts();
  const f = S.exForm || {};
  const fCat = cats.includes(f.category) ? f.category : cats[0];
  const fPayer = payers.includes(f.payer) ? f.payer : (payers.includes(S.me) ? S.me : payers[0]);
  const fCur = f.currency || 'EUR';
  const fDate = f.date || (inTrip ? todayStr() : t.meta.start);

  v.innerHTML = `<div class="card pad money-sum">
      <p class="label">지금까지 쓴 돈</p><p class="big">${won(total)}</p>
      ${total > 0 ? `<div class="stack" role="img" aria-label="분류별 비율">${groups.map((g) => `<i style="width:${share(g.sum)}%;background:${catColor(g.cat)}"></i>`).join('')}</div>` : ''}
      <div class="money-grid"><div><span>1인당</span><b>${won(total / people)}</b></div><div><span>유로로 낸 돈</span><b>${eur(eurSum)}</b></div><div><span>원으로 낸 돈</span><b>${won(wonSum)}</b></div></div>
    </div>

    <h3 class="sec">쓴 돈 적기 <span class="sec-note">1유로 = ${rate.toLocaleString()}원 <button class="link-btn" data-act="rate" type="button">환율 바꾸기</button></span></h3>
    <div class="card pad">
      <div class="form">
        <label class="field full"><span>내용</span><input id="exLabel" placeholder="예: 엘 링콘시요 저녁"></label>
        <label class="field"><span>금액</span><input id="exAmt" type="number" inputmode="decimal" step="any" placeholder="0"></label>
        <label class="field"><span>단위</span><select id="exCur">${[['EUR', '유로 (€)'], ['KRW', '원']].map(([val, lb]) => `<option value="${val}" ${val === fCur ? 'selected' : ''}>${lb}</option>`).join('')}</select></label>
        <label class="field"><span>분류</span><select id="exCat">${cats.map((c) => `<option value="${esc(c)}" ${c === fCat ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>
        <label class="field"><span>누가 냈어요</span><select id="exPayer">${payers.map((p) => `<option value="${esc(p)}" ${p === fPayer ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select></label>
        <label class="field full"><span>날짜</span><input id="exDate" type="date" value="${esc(fDate)}"></label>
      </div>
      <button class="btn primary wide" data-act="addEx" type="button">적기</button>
    </div>

    <h3 class="sec">분류별 쓴 돈 <span class="sec-note">분류를 누르면 내역이 보이고, 내역을 누르면 고칠 수 있어요</span></h3>
    ${groups.length ? `<div class="card cats">${groups.map((g) => {
      const open = S.openCats.has(g.cat);
      return `<div class="cat${open ? ' open' : ''}">
        <button class="cat-hd" data-cat="${esc(g.cat)}" type="button" aria-expanded="${open}">
          <i class="dot" style="background:${catColor(g.cat)}"></i>
          <span class="cat-n">${esc(g.cat)}<small>${g.items.length}건</small></span>
          <span class="cat-a"><b>${won(g.sum)}</b><small>${shareLabel(g.sum)}</small></span>
          <span class="chev" aria-hidden="true"></span>
        </button>
        <div class="cat-bar"><i style="width:${share(g.sum)}%;background:${catColor(g.cat)}"></i></div>
        ${open ? `<div class="cat-list">${g.items.map((e) => `
          <div class="ex-row" data-edit="ex:${esc(e.id)}" tabindex="0" role="button" aria-label="${esc(e.label || g.cat)} 고치기">
            <span class="ex-d">${e.date ? esc(mdw(e.date)) : '날짜 없음'}</span>
            <span class="ex-l"><b>${esc(e.label || g.cat)}</b>${e.payer ? `<small>${esc(e.payer)}</small>` : ''}</span>
            <span class="ex-a">${e.currency === 'EUR' ? `${eur(e.amount)}<small>${won(krw(e))}</small>` : won(e.amount)}</span>
          </div>`).join('')}</div>` : ''}
      </div>`;
    }).join('')}</div>` : '<div class="card pad empty-money">아직 적은 돈이 없어요. 위에서 적으면 분류별로 묶여서 보여요.</div>'}`;

  S.viewClick = (e) => {
    const hd = e.target.closest('[data-cat]');
    if (hd) {
      const c = hd.dataset.cat;
      if (S.openCats.has(c)) S.openCats.delete(c); else S.openCats.add(c);
      render();
      return;
    }
    const row = e.target.closest('[data-edit^="ex:"]');
    if (row) {
      const x = t.expenses.find((y) => `ex:${y.id}` === row.dataset.edit);
      if (x) crud(t.expenses, 'expense', '쓴 돈', x, { validate: amountOk, after: () => S.openCats.add(x.category || '기타') });
      return;
    }
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const act = b.dataset.act;
    if (act === 'addEx') {
      const amt = Number($('#exAmt').value);
      if (!(amt > 0)) return toast('금액을 적어주세요');
      const cat = $('#exCat').value;
      const item = { id: uid('e'), date: $('#exDate').value, category: cat, label: $('#exLabel').value.trim() || cat, amount: amt, currency: $('#exCur').value, payer: $('#exPayer').value };
      t.expenses.push(item);
      S.exForm = { category: item.category, currency: item.currency, payer: item.payer, date: item.date };
      S.openCats.add(cat);
      markDirty(); render(); toast(`적었어요. ${cat}에 들어갔어요`);
      return;
    }
    if (act === 'rate') return openForm({ title: '환율 바꾸기', fields: [{ key: 'rate', label: '1유로는 몇 원?', type: 'number', full: true }], value: { rate }, validate: (o) => (o.rate > 0 ? '' : '환율을 적어주세요'), onSave: (o) => { t.meta.rate = o.rate; } });
  };
}



/* ---------------- 항공 · 숙소 · 메모 · 설정 ---------------- */
const iata = (s) => (String(s || '').match(/\b[A-Z]{3}\b/) || [''])[0];
const placeName = (s) => String(s || '').replace(/\b[A-Z]{3}\b/, '').replace(/\(([^)]*)\)/g, ' $1').replace(/\s+/g, ' ').trim();
const statusBadge = (s) => `<span class="badge ${!s || s === '미예약' ? 'warn' : 'ok'}">${esc(s || '미예약')}</span>`;

function viewInfo(v) {
  const t = T();
  const kv = (label, val) => val ? `<div><dt>${label}</dt><dd>${esc(val)}</dd></div>` : '';
  const g = S.payload.gh || {};
  v.innerHTML = `<h3 class="sec first">비행기</h3>
    ${t.flights.map((f) => {
      const d = f.date ? parseD(f.date) : null;
      const q = f.noPhoto ? '' : String(f.photoQuery || '').trim();
      const pic = allImgs(f).length ? imgTag(allImgs(f)[0], { cls: 'v-plane', w: 330, alt: f.aircraft, letter: f.airline }) : q ? autoBlock('flight:' + f.id, q, { kind: 'plane', variant: 'plane', letter: f.airline }) : '';
      return `<article class="card ticket" data-edit="flight:${f.id}" tabindex="0" role="button" aria-label="${esc(f.label)} ${esc(f.flightNo)} 고치기">
        <div class="tk-top"><span class="tk-label">${esc(f.label)}</span><span class="tk-air">${esc(f.airline)} ${esc(f.flightNo)}</span>${statusBadge(f.status)}</div>
        <div class="tk-route">
          <div><b>${esc(iata(f.from) || '—')}</b><span>${esc(placeName(f.from))}</span><em>${esc(f.dep)}</em></div>
          <div class="tk-mid"><span>${d ? `${d.getMonth() + 1}월 ${d.getDate()}일 ${WD[d.getDay()]}요일` : ''}</span><i></i><span>${esc(f.duration || '')}</span></div>
          <div class="r"><b>${esc(iata(f.to) || '—')}</b><span>${esc(placeName(f.to))}</span><em>${esc(f.arr)}</em></div>
        </div>
        <div class="tk-foot">
          <dl class="kv">${kv('기종', f.aircraft)}${kv('터미널', f.terminal)}${kv('수하물', f.baggage)}${kv('예약번호', f.booking)}${kv('메모', f.note)}</dl>
          ${pic ? `<div class="tk-pic">${pic}</div>` : ''}
        </div>
        ${linksHtml({ link: f.link, linkLabel: '항공사 웹사이트' })}
      </article>`;
    }).join('')}

    <h3 class="sec">숙소</h3>
    ${t.hotels.map((h) => {
      const imgs = allImgs(h);
      const n = daysBetween(h.checkIn, h.checkOut);
      return `<article class="card hotel" style="--c:${city(h.city).c}" data-edit="hotel:${h.id}" tabindex="0" role="button" aria-label="${esc(h.city)} 숙소 고치기">
        <div class="hotel-top"><div><p class="hotel-k"><span class="city-tag">${esc(h.city)}</span><span>${n}박</span><span>${esc(mdw(h.checkIn))} ~ ${esc(mdw(h.checkOut))}</span></p>
          <h4>${esc(/미정/.test(h.name) ? '숙소 아직 안 정했어요' : h.name)}</h4></div>${statusBadge(h.status)}</div>
        <dl class="kv">${kv('위치', h.area)}${kv('가격', h.price)}${kv('메모', h.note)}</dl>
        ${imgs.length ? `<div class="hotel-ph">${imgs.slice(0, 3).map((im) => imgTag(im, { cls: 'v-thumb', w: 330, letter: h.name, cityName: h.city })).join('')}</div>` : ''}
        ${linksHtml({ link: h.link, linkLabel: '예약 페이지' })}
      </article>`;
    }).join('')}
    <button class="add-line" data-act="addH" type="button">+ 숙소 추가</button>

    <h3 class="sec">알아둘 것</h3>
    <div class="notes">${t.notes.map((n) => `<article class="card note" data-edit="note:${n.id}" tabindex="0" role="button" aria-label="${esc(n.title)} 고치기"><h4>${esc(n.title)}</h4><p>${esc(n.body)}</p></article>`).join('')}</div>
    <button class="add-line" data-act="addN" type="button">+ 메모 추가</button>

    <h3 class="sec">설정</h3>
    <div class="card pad set">
      <div class="set-row"><div><b>저장 연결</b><p>${ghReady() ? `${esc(g.owner)}/${esc(g.repo)}에 저장하고 있어요.` : '아직 연결 안 됨. 연결해야 둘이 같이 고칠 수 있어요.'}</p></div>
        ${ghReady() ? '<span class="badge ok">연결됨</span>' : '<button class="btn sm primary" data-act="connect" type="button">연결하기</button>'}</div>
      ${ghReady() ? `<div class="set-row"><div><b>최신 내용 불러오기</b><p>상대방이 방금 고친 게 안 보이면 눌러요.</p></div><button class="btn sm" data-act="sync" type="button">불러오기</button></div>
        <div class="set-row"><div><b>저장 열쇠 바꾸기</b><p>열쇠가 만료됐거나 새로 만들었을 때.</p></div><button class="btn sm" data-act="connect" type="button">바꾸기</button></div>` : ''}
      <div class="set-row"><div><b>나는 누구?</b><p>저장할 때 이름이 같이 남아요.</p></div>
        <div class="seg">${t.meta.travelers.map((p) => `<button class="${S.me === p ? 'on' : ''}" data-me="${esc(p)}" type="button">${esc(p)}</button>`).join('')}</div></div>
      <details class="set-more"><summary>비밀번호 바꾸기</summary>
        <p class="hint">바꾸면 상대방도 새 비밀번호로 들어와야 해요. 길수록 안전해요.</p>
        <div class="form">
          <label class="field full"><span>새 비밀번호</span><input id="np1" type="password" autocomplete="new-password"></label>
          <label class="field full"><span>한 번 더</span><input id="np2" type="password" autocomplete="new-password"></label>
        </div><button class="btn wide" data-act="pw" type="button">비밀번호 바꾸기</button></details>
      <div class="set-row"><div><b>로그아웃</b><p>이 기기에서 비밀번호를 잊게 해요.</p></div><button class="btn sm" data-act="logout" type="button">로그아웃</button></div>
    </div>`;

  S.viewClick = (e) => {
    const me = e.target.closest('[data-me]');
    if (me) { S.me = me.dataset.me; store.set(LS.me, S.me); render(); return; }
    if (e.target.closest('a')) return;
    const b = e.target.closest('[data-act], [data-edit]');
    if (!b) return;
    switch (b.dataset.act) {
      case 'addH': return crud(t.hotels, 'hotel', '숙소', null, { defaults: { status: '미예약', photos: [] } });
      case 'addN': return crud(t.notes, 'note', '메모');
      case 'connect': return openConnect();
      case 'sync': return syncRemote(false);
      case 'pw': return changePassword(b);
      case 'logout': return logout();
    }
    const [kind, id] = String(b.dataset.edit || '').split(':');
    if (kind === 'flight') {
      const f = t.flights.find((x) => x.id === id);
      if (f) crud(t.flights, 'flight', '비행기', f, { extra: photoTools(f, 'flight:' + f.id, String(f.photoQuery || '').trim()) + uploadTools(f, 'flight:' + f.id), onExtra: photoExtra });
    }
    if (kind === 'hotel') { const h = t.hotels.find((x) => x.id === id); if (h) crud(t.hotels, 'hotel', '숙소', h, { extra: uploadTools(h, 'hotel:' + h.id), onExtra: photoExtra }); }
    if (kind === 'note') { const n = t.notes.find((x) => x.id === id); if (n) crud(t.notes, 'note', '메모', n); }
  };
}

async function changePassword(btn) {
  const p1 = $('#np1').value, p2 = $('#np2').value;
  if (p1.length < 4) return toast('4자 이상으로 해주세요');
  if (p1 !== p2) return toast('두 비밀번호가 달라요');
  if (!ghReady()) { toast('비밀번호는 저장 연결을 한 뒤에 바꿀 수 있어요', 3500); return openConnect(); }
  const c = await ask('비밀번호를 바꿀까요?', '<p>바로 적용돼요. 상대방에게 새 비밀번호를 꼭 알려주세요.</p>', [{ id: 'n', label: '취소' }, { id: 'y', label: '바꾸기', cls: 'primary' }]);
  if (c !== 'y') return;
  btn.disabled = true; btn.textContent = '바꾸는 중…';
  const old = { key: S.key, salt: S.salt };
  S.salt = crypto.getRandomValues(new Uint8Array(16));
  S.key = await deriveKey(p1, S.salt);
  S.dirty = Math.max(S.dirty, 1);
  const ok = await save(true);
  if (ok) toast('비밀번호를 바꿨어요');
  else { S.key = old.key; S.salt = old.salt; btn.disabled = false; btn.textContent = '비밀번호 바꾸기'; }
}

async function askWho() {
  const t = T();
  const c = await ask('누구세요?', '<p>고친 사람 이름이 같이 남아요. 정보 탭 설정에서 바꿀 수 있어요.</p>',
    t.meta.travelers.map((p, i) => ({ id: p, label: p, cls: i ? '' : 'primary' })));
  if (c) { S.me = c; store.set(LS.me, c); render(); }
}

/* ---------------- 이벤트 ---------------- */
function bindStatic() {
  $('#loginForm').addEventListener('submit', onLogin);
  $$('#tabs button').forEach((b) => b.onclick = () => {
    S.tab = b.dataset.tab; store.set(LS.tab, S.tab); render();
    const top = $('#tabs').getBoundingClientRect().top + window.scrollY;
    if (window.scrollY > top) window.scrollTo({ top });
  });
  $('#whoBtn').onclick = askWho;
  $('#saveBtn').onclick = () => (ghReady() ? save() : openConnect());
  $('#saveState').onclick = () => { if (!ghReady()) openConnect(); else if (S.dirty && !S.saving) save(); };
  const view = $('#view');
  view.addEventListener('click', (e) => {
    const z = e.target.closest('[data-zoom]');
    if (z) { e.preventDefault(); e.stopPropagation(); return lightbox(z.dataset.zoom, z.dataset.credit, z.dataset.link); }
    if (S.viewClick) S.viewClick(e);
  });
  view.addEventListener('change', (e) => { if (S.viewChange) S.viewChange(e); });
  view.addEventListener('keydown', (e) => {
    const el = e.target.closest('[data-edit][role=button]');
    if (el && e.target === el && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); el.click(); }
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#modal').hidden) closeModal(); });
  window.addEventListener('beforeunload', (e) => { if (S.dirty && ghReady() && S.net !== 'blocked') { e.preventDefault(); e.returnValue = ''; } });
  window.addEventListener('online', () => { if (S.payload && S.dirty && ghReady()) { S.net = 'unknown'; save(); } });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || !S.payload) return;
    if (S.dirty && ghReady()) save(); else syncRemote(true);
  });
}

boot();
}
