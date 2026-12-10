/* 성훈 ♥ 영아 유럽 여행 — GitHub Pages 버전
 * 일정 데이터는 비밀번호(PBKDF2-SHA256) → AES-GCM 으로 암호화되어 이 페이지 안(#enc)에 들어 있다.
 * 저장하면 다시 암호화한 새 페이지를 artifact.publish()로 게시하고, 열려 있는 모든 화면이 새 버전으로 다시 열린다.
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
  env: null, key: null, salt: null, payload: null, sha: null, art: true, assets: undefined,
  dirty: 0, edit: false, saving: false,
  tab: store.get(LS.tab) || 'days', day: store.get(LS.day, true) || null, city: '전체',
  me: store.get(LS.me) || '',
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
  if (s < 3600) return `${Math.floor(s / 60)}분 전`;
  if (s < 86400) return `${Math.floor(s / 3600)}시간 전`;
  return `${Math.floor(s / 86400)}일 전`;
};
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
async function ghFetch(g, { method = 'GET', body, path } = {}) {
  const url = ghUrl(g, path) + (method === 'GET' ? `?ref=${encodeURIComponent(g.branch)}&t=${Date.now()}` : '');
  const res = await fetch(url, {
    method, cache: 'no-store', body: body ? JSON.stringify(body) : undefined,
    headers: { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', ...(g.token ? { Authorization: `Bearer ${g.token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
  });
  let data = null;
  try { data = await res.json(); } catch { /* 빈 응답 */ }
  if (!res.ok) { const e = new Error((data && data.message) || `HTTP ${res.status}`); e.status = res.status; throw e; }
  return data;
}
async function ghGet(g = S.payload.gh) {
  const d = await ghFetch(g);
  return { sha: d.sha, env: JSON.parse(dec.decode(b64d(d.content))) };
}
function ghErrMsg(e) {
  if (e.status === 401) return '토큰이 올바르지 않거나 만료됐어요.';
  if (e.status === 403) return '토큰 권한이 부족해요 (Contents: Read and write 필요).';
  if (e.status === 404) return '저장소 또는 파일을 찾을 수 없어요.';
  if (e.status === 409 || e.status === 422) return '다른 사람이 먼저 저장했어요.';
  return '저장 실패: ' + e.message;
}
// 사진: 저장소 photos/ 폴더에 커밋 (공개 저장소라 사진은 공개됨)
async function assetsApi() {
  if (!ghReady()) { S.assets = null; return null; }
  const g = S.payload.gh;
  S.assets = {
    async upload(blob) {
      const buf = new Uint8Array(await blob.arrayBuffer());
      const path = `photos/${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}.jpg`;
      await ghFetch(g, { method: 'PUT', path, body: { message: `사진 추가 — ${S.me || '?'}`, content: b64e(buf), branch: g.branch } });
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
  if (rc) { try { const r = await ghGet(rc); S.env = r.env; S.sha = r.sha; } catch { /* 정적 파일로 */ } }
  if (!S.env) {
    try { const res = await fetch(`${DATA_FILE}?t=${Date.now()}`, { cache: 'no-store' }); if (!res.ok) throw 0; S.env = await res.json(); }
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
  checkDraft(); render();
  if (!S.me) askWho();
  syncRemote(true);
}

function logout() { store.del(LS.remember); store.del(LS.session, true); location.reload(); }

/* ---------------- 동기화 / 저장 ---------------- */
async function syncRemote(silent = false) {
  if (!ghReady()) return;
  try {
    const { sha, env } = await ghGet();
    if (env.salt !== b64e(S.salt)) { toast('비밀번호가 바뀌었어요. 다시 로그인해 주세요.', 4000); setTimeout(logout, 2500); return; }
    const remote = await decryptEnv(env, S.key);
    S.sha = sha;
    if ((remote.trip?.meta?.updatedAt || '') > (T().meta.updatedAt || '') && !S.dirty) { S.payload = remote; ghDefaults(); render(); if (!silent) toast('최신 내용으로 업데이트했어요'); }
    else if (!silent) toast('이미 최신이에요');
  } catch (e) { if (!silent) toast(ghErrMsg(e)); }
}
function markDirty() { S.dirty++; saveDraft(); renderSavebar(); }
async function saveDraft() {
  try { store.set(LS.draft, JSON.stringify({ env: await encryptPayload(S.payload), at: new Date().toISOString(), base: T().meta.updatedAt })); } catch { /* 무시 */ }
}
async function checkDraft() {
  const d = JSON.parse(store.get(LS.draft) || 'null');
  if (!d || d.env?.salt !== S.env.salt) return;
  if (d.base && d.base !== T().meta.updatedAt && d.at < (T().meta.updatedAt || '')) { store.del(LS.draft); return; }
  try {
    const p = await decryptEnv(d.env, S.key);
    $('#banner').innerHTML = `<div class="banner"><span class="grow">저장하지 않은 변경사항이 있어요 (${esc(ago(d.at))}).</span>
      <button class="btn small primary" id="draftUse">불러오기</button><button class="btn small line" id="draftDrop">버리기</button></div>`;
    $('#draftUse').onclick = () => { S.payload = p; ghDefaults(); $('#banner').innerHTML = ''; S.dirty = 1; render(); };
    $('#draftDrop').onclick = () => { store.del(LS.draft); $('#banner').innerHTML = ''; };
  } catch { store.del(LS.draft); }
}

async function save(force = false) {
  if (S.saving) return false;
  if (!ghReady()) {
    toast('항공·숙소 탭 → GitHub 연결에서 토큰을 먼저 등록해 주세요', 3500);
    S.tab = 'info'; render(); setTimeout(() => $('#ghCard')?.scrollIntoView({ behavior: 'smooth' }), 100);
    return false;
  }
  S.saving = true; renderSavebar();
  try {
    const g = S.payload.gh;
    let remote = null;
    try { remote = await ghGet(g); } catch (e) { if (e.status !== 404) throw e; }
    if (remote && S.sha && remote.sha !== S.sha && !force) { S.saving = false; renderSavebar(); conflict(remote); return false; }
    T().meta.updatedAt = new Date().toISOString();
    T().meta.updatedBy = S.me || '?';
    const env = await encryptPayload(S.payload);
    const body = { message: `일정 수정 — ${S.me || '?'}`, content: btoa(JSON.stringify(env) + '\n'), branch: g.branch };
    if (remote) body.sha = remote.sha;
    const res = await ghFetch(g, { method: 'PUT', body });
    S.sha = res.content.sha; S.env = env; S.dirty = 0;
    store.del(LS.draft); saveRepoCoords();
    store.set(LS.session, await keyRecord(), true);
    if (store.get(LS.remember)) store.set(LS.remember, await keyRecord());
    toast('저장했어요. 상대방 화면엔 새로고침하면 보여요');
    render();
    return true;
  } catch (e) { toast(ghErrMsg(e), 4000); return false; }
  finally { S.saving = false; renderSavebar(); }
}
async function conflict(remote) {
  try {
    const p = await decryptEnv(remote.env, S.key);
    const c = await ask(`${esc(p.trip?.meta?.updatedBy || '상대방')}님이 ${esc(ago(p.trip?.meta?.updatedAt))} 먼저 저장했어요`,
      '<p>최신본을 불러오면 내 변경사항은 사라져요. 덮어쓰면 상대방이 바꾼 내용이 사라져요.</p>',
      [{ id: 'load', label: '최신본 불러오기', cls: 'primary' }, { id: 'force', label: '덮어쓰기', cls: 'danger-fill' }, { id: 'x', label: '취소', cls: 'line' }]);
    if (c === 'load') { S.payload = p; S.sha = remote.sha; S.dirty = 0; ghDefaults(); store.del(LS.draft); render(); }
    if (c === 'force') { S.sha = remote.sha; save(true); }
  } catch { toast('최신본을 읽지 못했어요'); }
}

/* ---------------- 모달 ---------------- */
function ask(title, html, buttons) {
  return new Promise((resolve) => {
    const m = $('#modal');
    m.innerHTML = `<div class="sheet" role="dialog" aria-modal="true"><h3>${title}</h3>${html}
      <div class="actions">${buttons.map((b) => `<button class="btn ${b.cls || ''}" data-id="${b.id}">${esc(b.label)}</button>`).join('')}</div></div>`;
    m.hidden = false;
    const close = (v) => { m.hidden = true; m.innerHTML = ''; resolve(v); };
    m.onclick = (e) => { if (e.target === m) close(null); const b = e.target.closest('[data-id]'); if (b) close(b.dataset.id); };
  });
}

function fieldHtml(f, v) {
  const id = 'f_' + f.key;
  const val = v ?? '';
  if (f.type === 'textarea') return `<label class="field full">${esc(f.label)}<textarea id="${id}">${esc(val)}</textarea></label>`;
  if (f.type === 'checkbox') return `<label class="field cb full"><input type="checkbox" id="${id}" ${val ? 'checked' : ''}> ${esc(f.label)}</label>`;
  if (f.type === 'select') {
    const opts = (typeof f.options === 'function' ? f.options() : f.options);
    return `<label class="field ${f.full ? 'full' : ''}">${esc(f.label)}<select id="${id}">${opts.map((o) => {
      const [ov, ol] = Array.isArray(o) ? o : [o, o];
      return `<option value="${esc(ov)}" ${String(ov) === String(val) ? 'selected' : ''}>${esc(ol)}</option>`;
    }).join('')}</select></label>`;
  }
  return `<label class="field ${f.full ? 'full' : ''}">${esc(f.label)}<input id="${id}" type="${f.type || 'text'}" value="${esc(val)}" ${f.placeholder ? `placeholder="${esc(f.placeholder)}"` : ''} ${f.type === 'number' ? 'inputmode="numeric"' : ''}></label>`;
}

function openForm({ title, fields, value = {}, onSave, onDelete }) {
  const m = $('#modal');
  m.innerHTML = `<div class="sheet" role="dialog" aria-modal="true"><h3>${esc(title)}</h3>
    <div class="form-grid">${fields.map((f) => fieldHtml(f, value[f.key])).join('')}</div>
    <div class="actions">
      ${onDelete ? '<button class="btn line danger" data-a="del">삭제</button>' : ''}
      <button class="btn line" data-a="cancel">취소</button>
      <button class="btn primary" data-a="ok">확인</button>
    </div></div>`;
  m.hidden = false;
  const close = () => { m.hidden = true; m.innerHTML = ''; };
  m.onclick = async (e) => {
    if (e.target === m) return close();
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'cancel') close();
    if (a === 'del') {
      const c = await ask('정말 삭제할까요?', '', [{ id: 'y', label: '삭제', cls: 'danger-fill' }, { id: 'n', label: '취소', cls: 'line' }]);
      if (c === 'y') { onDelete(); markDirty(); render(); } else openForm({ title, fields, value, onSave, onDelete });
    }
    if (a === 'ok') {
      const out = { ...value };
      for (const f of fields) {
        const el = $('#f_' + f.key);
        out[f.key] = f.type === 'checkbox' ? el.checked : f.type === 'number' ? Number(el.value || 0) : el.value.trim();
      }
      close(); onSave(out); markDirty(); render();
    }
  };
}

function lightbox(src) {
  const m = $('#modal');
  m.innerHTML = `<div class="lightbox"><img src="${esc(src)}" alt=""><button class="btn line" data-a="x">닫기</button></div>`;
  m.hidden = false;
  m.onclick = () => { m.hidden = true; m.innerHTML = ''; };
}

/* ---------------- 스키마 ---------------- */
const TYPES = [['sight', '관광'], ['ticket', '입장권'], ['food', '식사'], ['move', '이동'], ['flight', '항공'], ['tour', '투어'], ['view', '전망'], ['show', '공연'], ['rest', '휴식'], ['note', '메모']];
const TYPE_LABEL = Object.fromEntries(TYPES);
const cityOpts = () => [...new Set([...T().days.map((d) => d.city), ...T().food.map((f) => f.city)])];
const dayOpts = () => [['', '(일정 연결 안 함)'], ...T().days.map((d) => [d.date, `${mdw(d.date)} ${d.city}`])];
const F = {
  day: [{ key: 'date', label: '날짜', type: 'date' }, { key: 'city', label: '도시' }, { key: 'title', label: '제목', full: true }, { key: 'summary', label: '요약', type: 'textarea' }, { key: 'option', label: '고민 중 (선택 일정)', type: 'checkbox' }],
  item: [{ key: 'time', label: '시간', placeholder: '09:30' }, { key: 'type', label: '종류', type: 'select', options: TYPES }, { key: 'title', label: '제목', full: true }, { key: 'desc', label: '설명', type: 'textarea' }, { key: 'map', label: '구글맵 검색어', full: true, placeholder: '장소명, 도시' }, { key: 'link', label: '링크 (https://…)', full: true }, { key: 'imagesText', label: '사진 주소 (https://…, 한 줄에 하나)', type: 'textarea' }],
  food: [{ key: 'name', label: '이름 (한글)' }, { key: 'local', label: '현지 이름' }, { key: 'city', label: '도시' }, { key: 'kind', label: '종류', placeholder: '타파스' }, { key: 'price', label: '가격대', type: 'select', options: ['€', '€€', '€€€'] }, { key: 'day', label: '연결할 날짜', type: 'select', options: dayOpts }, { key: 'menu', label: '대표 메뉴', full: true }, { key: 'desc', label: '소개·메모', type: 'textarea' }, { key: 'addr', label: '주소', full: true }, { key: 'hours', label: '영업시간', full: true }, { key: 'site', label: '공식 웹사이트', full: true }, { key: 'insta', label: '인스타그램', full: true }, { key: 'map', label: '구글맵 검색어', full: true }, { key: 'imagesText', label: '사진 주소 (https://…, 한 줄에 하나)', type: 'textarea' }, { key: 'tried', label: '가봤어요', type: 'checkbox' }],
  check: [{ key: 'category', label: '분류', type: 'select', options: ['항공', '숙소', '입장권', '투어', '공연·식당', '준비물', '기타'] }, { key: 'due', label: '기한', type: 'date' }, { key: 'title', label: '할 일', full: true }, { key: 'link', label: '링크', full: true }, { key: 'note', label: '메모', type: 'textarea' }, { key: 'important', label: '중요', type: 'checkbox' }, { key: 'done', label: '완료', type: 'checkbox' }],
  budget: [{ key: 'category', label: '분류', type: 'select', options: ['항공', '숙박', '투어', '입장·공연', '식비', '교통', '쇼핑', '기타'] }, { key: 'planned', label: '예산 (원, 2인)', type: 'number' }, { key: 'label', label: '항목', full: true }],
  flight: [{ key: 'label', label: '구분' }, { key: 'date', label: '날짜', type: 'date' }, { key: 'airline', label: '항공사' }, { key: 'flightNo', label: '편명' }, { key: 'from', label: '출발' }, { key: 'to', label: '도착' }, { key: 'dep', label: '출발 시각' }, { key: 'arr', label: '도착 시각' }, { key: 'aircraft', label: '기종' }, { key: 'duration', label: '비행시간' }, { key: 'terminal', label: '터미널', full: true }, { key: 'baggage', label: '수하물', full: true }, { key: 'booking', label: '예약번호', full: true }, { key: 'status', label: '상태', type: 'select', options: ['미예약', '예약완료', '발권완료'] }, { key: 'link', label: '링크' }, { key: 'note', label: '메모', type: 'textarea' }],
  hotel: [{ key: 'city', label: '도시' }, { key: 'status', label: '상태', type: 'select', options: ['미예약', '예약완료', '결제완료'] }, { key: 'checkIn', label: '체크인', type: 'date' }, { key: 'checkOut', label: '체크아웃', type: 'date' }, { key: 'name', label: '숙소 이름', full: true }, { key: 'area', label: '위치/지역', full: true }, { key: 'price', label: '가격', full: true }, { key: 'link', label: '링크 (아고다 등)', full: true }, { key: 'note', label: '메모', type: 'textarea' }],
  note: [{ key: 'title', label: '제목', full: true }, { key: 'body', label: '내용', type: 'textarea' }],
};

function crud(list, schema, title, item, opts = {}) {
  const isNew = !item;
  const hasImg = F[schema].some((f) => f.key === 'imagesText');
  const base = item || opts.defaults || {};
  const value = hasImg ? { ...base, imagesText: extImgs(base.images).map((im) => im.src).join('\n') } : base;
  openForm({
    title: (isNew ? '추가 — ' : '수정 — ') + title,
    fields: F[schema],
    value,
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
  });
}
function move(list, item, d) {
  const i = list.indexOf(item), j = i + d;
  if (j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j], list[i]];
  markDirty(); render();
}
const editRow = (k) => S.edit ? `<div class="edit-row">
  <button class="ib" data-act="edit" data-k="${k}">수정</button>
  <button class="ib" data-act="up" data-k="${k}" aria-label="위로">위로</button>
  <button class="ib" data-act="down" data-k="${k}" aria-label="아래로">아래로</button></div>` : '';
const linksHtml = (o) => {
  const out = [];
  const site = safeUrl(o.site || o.link);
  if (site) out.push(`<a class="lk" href="${esc(site)}" target="_blank" rel="noopener">${esc(o.linkLabel || '웹사이트')}</a>`);
  const insta = safeUrl(o.insta);
  if (insta) out.push(`<a class="lk" href="${esc(insta)}" target="_blank" rel="noopener">인스타그램</a>`);
  if (o.map) out.push(`<a class="lk" href="${mapUrl(o.map)}" target="_blank" rel="noopener">지도·사진</a>`);
  return out.length ? `<div class="links">${out.join('')}</div>` : '';
};

/* ---------------- 사진 ---------------- */
const photoSrc = (p) => (p && (p.url || (p.id ? '/_blob/' + p.id : ''))) || '';
const extImgs = (list) => (list || []).filter((im) => im && safeUrl(im.src));
function extFigure(im) {
  const link = safeUrl(im.link);
  const cap = im.credit ? `<figcaption>${link ? `<a href="${esc(link)}" target="_blank" rel="noopener">사진 · ${esc(im.credit)}</a>` : `사진 · ${esc(im.credit)}`}</figcaption>` : '';
  return `<figure class="ph ext"><img src="${esc(im.src)}" alt="" loading="lazy" referrerpolicy="no-referrer" data-zoom="${esc(im.src)}">${cap}</figure>`;
}
function photosHtml(obj, key) {
  const ext = extImgs(obj.images);
  const ps = (obj.photos || []).filter(photoSrc);
  const canAdd = S.edit && S.assets;
  if (!ext.length && !ps.length && !canAdd) return '';
  return `<div class="photos">${ext.map(extFigure).join('')}${ps.map((p, i) => `<figure class="ph">
      <img src="${esc(photoSrc(p))}" alt="" loading="lazy" data-zoom="${esc(photoSrc(p))}">
      ${S.edit ? `<button class="ph-del" data-delphoto="${key}:${i}" aria-label="사진 삭제">삭제</button>` : ''}</figure>`).join('')}
    ${canAdd ? `<button class="ph-add" data-addphoto="${key}">사진 추가</button>` : ''}</div>`;
}
function findByKey(key) {
  const [kind, id] = key.split(':');
  const list = { food: T().food, flight: T().flights, hotel: T().hotels }[kind];
  return list && list.find((x) => x.id === id);
}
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
function pickPhotos(key) {
  const obj = findByKey(key); if (!obj || !S.assets) return;
  const inp = document.createElement('input');
  inp.type = 'file'; inp.accept = 'image/*'; inp.multiple = true;
  inp.onchange = async () => {
    const files = [...inp.files].slice(0, 6);
    if (!files.length) return;
    toast(`사진 ${files.length}장 올리는 중…`, 6000);
    obj.photos = obj.photos || [];
    let ok = 0;
    for (const f of files) {
      try { const r = await S.assets.upload(await resizeImage(f)); obj.photos.push({ id: r.id, url: r.url }); ok++; }
      catch { /* 다음 파일 */ }
    }
    if (ok) { markDirty(); render(); toast(`사진 ${ok}장 추가 — 저장을 눌러주세요`); }
    else toast('사진을 올리지 못했어요');
  };
  inp.click();
}
function bindPhotos(v) {
  $$('figure.ext img', v).forEach((im) => im.addEventListener('error', () => {
    const f = im.closest('figure'); const box = f && f.parentElement;
    if (f) f.remove();
    if (box && !box.querySelector('figure, .ph-add')) box.remove();
  }, { once: true }));
  $$('[data-zoom]', v).forEach((im) => im.onclick = (e) => { e.stopPropagation(); lightbox(im.dataset.zoom); });
  $$('[data-addphoto]', v).forEach((b) => b.onclick = (e) => { e.stopPropagation(); pickPhotos(b.dataset.addphoto); });
  $$('[data-delphoto]', v).forEach((b) => b.onclick = async (e) => {
    e.stopPropagation();
    const [kind, id, i] = b.dataset.delphoto.split(':');
    const obj = findByKey(`${kind}:${id}`); if (!obj) return;
    const c = await ask('사진을 삭제할까요?', '', [{ id: 'y', label: '삭제', cls: 'danger-fill' }, { id: 'n', label: '취소', cls: 'line' }]);
    if (c !== 'y') return;
    const [p] = obj.photos.splice(Number(i), 1);
    if (p && p.id && S.assets) { try { await S.assets.delete(p.id); } catch { /* 이미 없음 */ } }
    markDirty(); render();
  });
}

/* ---------------- 렌더링 ---------------- */
function render() {
  const t = T();
  $('#heroTitle').textContent = t.meta.title;
  $('#heroSub').textContent = t.meta.subtitle;
  const today = todayStr();
  const dleft = daysBetween(today, t.meta.start);
  $('#dday').textContent = dleft > 0 ? `D-${dleft}` : today <= t.meta.end ? `여행 ${1 - dleft}일차` : '다녀왔어요';
  $('#updated').textContent = t.meta.updatedAt ? `${ago(t.meta.updatedAt)} ${t.meta.updatedBy || ''} 수정` : '';
  const cities = [];
  t.days.forEach((d) => { if (cities[cities.length - 1] !== d.city) cities.push(d.city); });
  $('#route').innerHTML = cities.map((c) => `<span>${esc(c)}</span>`).join('<i></i>');
  $('#whoBtn').textContent = S.me ? S.me : '이름 선택';
  $('#editBtn').classList.toggle('on', S.edit);
  $('#editBtn').textContent = S.edit ? '편집 완료' : '편집';
  $$('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === S.tab));
  const v = $('#view');
  ({ days: viewDays, check: viewCheck, food: viewFood, money: viewMoney, info: viewInfo }[S.tab] || viewDays)(v);
  bindPhotos(v);
  renderSavebar();
}

function renderSavebar() {
  $('#savebar').hidden = !S.dirty;
  $('#saveMsg').textContent = S.saving ? '저장하는 중…' : `저장 안 된 변경 ${S.dirty}건`;
  $('#saveBtn').disabled = S.saving;
}

/* 일정 */
function viewDays(v) {
  const t = T();
  const today = todayStr();
  if (!S.day || (S.day !== 'all' && !t.days.some((d) => d.id === S.day))) S.day = t.days.find((d) => d.date === today)?.id || t.days[0]?.id || 'all';
  const chips = `<div class="scroller">${t.days.map((d) => {
    const dt = parseD(d.date);
    return `<button class="daychip ${S.day === d.id ? 'on' : ''} ${d.option ? 'opt' : ''}" data-day="${d.id}"><small>${dt.getMonth() + 1}/${dt.getDate()} ${WD[dt.getDay()]}</small><b>${esc(d.city)}</b></button>`;
  }).join('')}<button class="daychip ${S.day === 'all' ? 'on' : ''}" data-day="all"><small>한눈에</small><b>전체</b></button></div>`;
  const list = S.day === 'all' ? t.days : t.days.filter((d) => d.id === S.day);
  v.innerHTML = chips + list.map(dayCard).join('') + (S.edit ? '<button class="add" data-act="addDay">날짜 추가</button>' : '');

  $$('.daychip', v).forEach((b) => b.onclick = () => { S.day = b.dataset.day; store.set(LS.day, S.day, true); render(); window.scrollTo({ top: $('main').offsetTop - 8, behavior: 'smooth' }); });
  v.onclick = (e) => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const act = b.dataset.act;
    const day = t.days.find((d) => d.id === b.dataset.day);
    if (act === 'addDay') return crud(t.days, 'day', '날짜', null, { defaults: { date: t.days.at(-1)?.date || t.meta.start, city: t.days.at(-1)?.city || '', items: [] }, after: () => { const d = t.days.at(-1); d.items = d.items || []; t.days.sort((a, c) => a.date.localeCompare(c.date)); } });
    if (act === 'editDay') return crud(t.days, 'day', '날짜', day, { after: () => t.days.sort((a, c) => a.date.localeCompare(c.date)) });
    if (act === 'addItem') return crud(day.items, 'item', '일정', null, { defaults: { type: 'sight' } });
    const [did, iid] = (b.dataset.k || '').split(':');
    const d2 = t.days.find((d) => d.id === did);
    const item = d2?.items.find((i) => i.id === iid);
    if (!item) return;
    if (act === 'edit') crud(d2.items, 'item', '일정', item);
    if (act === 'up') move(d2.items, item, -1);
    if (act === 'down') move(d2.items, item, 1);
  };
}

function dayCard(d) {
  const t = T();
  const dt = parseD(d.date);
  const stay = t.hotels.find((h) => h.checkIn <= d.date && d.date < h.checkOut);
  const foods = t.food.filter((f) => f.day === d.date);
  const idx = t.days.indexOf(d) + 1;
  return `<article class="card day">
    <div class="day-head"><div>
      <div class="day-date">Day ${idx} · ${dt.getMonth() + 1}월 ${dt.getDate()}일 ${WD[dt.getDay()]}요일 · ${esc(d.city)}</div>
      <h2 class="day-title">${esc(d.title)}</h2>
    </div>${d.option ? '<span class="tag warn">고민 중</span>' : ''}</div>
    ${d.summary ? `<p class="summary">${esc(d.summary)}</p>` : ''}
    ${S.edit ? `<div class="edit-row" style="margin:-4px 0 12px"><button class="ib" data-act="editDay" data-day="${d.id}">날짜 정보 수정</button></div>` : ''}
    ${stay ? `<div class="stay"><span>오늘 밤 숙소</span><b>${esc(stay.name)}</b>${stay.status === '미예약' ? '<span class="tag warn">미예약</span>' : `<span class="tag ok">${esc(stay.status)}</span>`}</div>` : ''}
    <ol class="timeline">${(d.items || []).map((i) => `
      <li class="tl ${i.type === 'note' ? 'note' : ''}" data-type="${esc(i.type)}">
        <div class="tl-time">${esc(i.time)}</div><div class="tl-dot"></div>
        <div class="tl-body"><div class="tl-title"><b>${esc(i.title)}</b><span class="tl-type">${esc(TYPE_LABEL[i.type] || '')}</span></div>
          ${i.desc ? `<p>${esc(i.desc)}</p>` : ''}${extImgs(i.images).length ? `<div class="tl-imgs">${extImgs(i.images).map(extFigure).join('')}</div>` : ''}${linksHtml({ link: i.link, map: i.map })}${editRow(`${d.id}:${i.id}`)}</div>
      </li>`).join('')}</ol>
    ${S.edit ? `<button class="add" data-act="addItem" data-day="${d.id}">일정 추가</button>` : ''}
    ${foods.length ? `<div class="subhead">이 날 들를 맛집</div><div class="mini-food">${foods.map((f) => `
      <a href="${mapUrl(f.map || f.name + ', ' + f.city)}" target="_blank" rel="noopener">
        ${(() => { const src = extImgs(f.images)[0]?.src || photoSrc((f.photos || [])[0]); return src ? `<img src="${esc(src)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : ''; })()}
        <span><b>${esc(f.name)}</b><small>${esc(f.kind)} · ${esc(f.price || '')}${f.menu ? ' · ' + esc(f.menu.split(/[,(]/)[0]) : ''}</small></span></a>`).join('')}</div>` : ''}
  </article>`;
}

/* 예약 체크리스트 */
function viewCheck(v) {
  const t = T();
  const done = t.checklist.filter((c) => c.done).length;
  const pct = t.checklist.length ? Math.round((done / t.checklist.length) * 100) : 0;
  const cats = [...new Set(t.checklist.map((c) => c.category))];
  const today = todayStr();
  v.innerHTML = `<div class="card"><div class="row-between"><b>예약·준비 진행률</b><span class="muted">${done} / ${t.checklist.length}</span></div>
      <div class="progress"><i style="width:${pct}%"></i></div><p class="hint">체크는 편집 모드가 아니어도 바로 돼요. 체크한 뒤 아래 저장을 눌러주세요.</p></div>
    ${cats.map((c) => `<h2 class="sec">${esc(c)}</h2><div class="card list">${t.checklist.filter((x) => x.category === c)
      .sort((a, b) => (a.done - b.done) || ((b.important ? 1 : 0) - (a.important ? 1 : 0)) || String(a.due).localeCompare(String(b.due)))
      .map((x) => {
        const left = x.due ? daysBetween(today, x.due) : null;
        const cls = left === null || x.done ? '' : left < 0 ? 'late' : left <= 14 ? 'soon' : '';
        const dueTxt = x.due ? (left < 0 && !x.done ? `기한 ${-left}일 지남` : `${mdw(x.due)}까지${!x.done && left >= 0 ? ` · D-${left}` : ''}`) : '';
        const u = safeUrl(x.link);
        return `<div class="ck ${x.done ? 'done' : ''}"><input type="checkbox" data-ck="${x.id}" ${x.done ? 'checked' : ''} aria-label="완료">
          <div><div class="t">${x.important ? '<span class="tag warn">중요</span> ' : ''}${esc(x.title)}</div>
          <div class="m">${dueTxt ? `<span class="due ${cls}">${esc(dueTxt)}</span>` : ''}${u ? `<a href="${esc(u)}" target="_blank" rel="noopener">예약 페이지</a>` : ''}</div>
          ${x.note ? `<div class="m">${esc(x.note)}</div>` : ''}
          ${S.edit ? `<div class="edit-row"><button class="ib" data-act="edit" data-k="${x.id}">수정</button></div>` : ''}</div></div>`;
      }).join('')}</div>`).join('')}
    ${S.edit ? '<button class="add" data-act="add">할 일 추가</button>' : ''}`;
  $$('[data-ck]', v).forEach((cb) => cb.onchange = () => {
    const x = t.checklist.find((c) => c.id === cb.dataset.ck); x.done = cb.checked; markDirty(); render();
  });
  v.onclick = (e) => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    if (b.dataset.act === 'add') return crud(t.checklist, 'check', '할 일', null, { defaults: { category: '기타' } });
    const x = t.checklist.find((c) => c.id === b.dataset.k);
    if (x) crud(t.checklist, 'check', '할 일', x);
  };
}

/* 맛집 */
function viewFood(v) {
  const t = T();
  const cities = ['전체', ...cityOpts().filter((c) => t.food.some((f) => f.city === c))];
  const list = t.food.filter((f) => S.city === '전체' || f.city === S.city);
  const tried = t.food.filter((f) => f.tried).length;
  const info = (label, val) => val ? `<div><dt>${label}</dt><dd>${esc(val)}</dd></div>` : '';
  v.innerHTML = `<div class="scroller">${cities.map((c) => `<button class="chip ${S.city === c ? 'on' : ''}" data-city="${esc(c)}">${esc(c)}</button>`).join('')}</div>
    <p class="hint lead">가본 곳 ${tried} / ${t.food.length} · 영업시간은 바뀔 수 있어요. 가기 전에 지도·사진 링크에서 확인하세요.${S.assets === null ? '' : ' 편집 모드에서 가게 사진을 올릴 수 있어요.'}</p>
    <div class="food-grid">${list.map((f) => `<article class="card food">
      ${photosHtml(f, 'food:' + f.id)}
      <div class="food-top"><div>
        <div class="k">${esc(f.city)} · ${esc(f.kind)} · ${esc(f.price || '')}${f.day ? ` · ${esc(mdw(f.day))} 일정` : ''}</div>
        <h3>${esc(f.name)}</h3>${f.local ? `<div class="local">${esc(f.local)}</div>` : ''}</div>
        <button class="tried ${f.tried ? 'on' : ''}" data-tried="${f.id}">${f.tried ? '가봤어요' : '안 가봄'}</button></div>
      ${f.desc ? `<p class="desc">${esc(f.desc)}</p>` : ''}
      <dl class="info">${info('대표 메뉴', f.menu)}${info('주소', f.addr)}${info('영업', f.hours)}</dl>
      ${linksHtml({ site: f.site, insta: f.insta, map: f.map || `${f.name}, ${f.city}` })}
      ${S.edit ? `<div class="edit-row"><button class="ib" data-act="edit" data-k="${f.id}">정보 수정</button></div>` : ''}
    </article>`).join('') || '<p class="empty">아직 없어요</p>'}</div>
    ${S.edit ? '<button class="add" data-act="add">맛집 추가</button>' : ''}`;
  $$('[data-city]', v).forEach((b) => b.onclick = () => { S.city = b.dataset.city; render(); });
  $$('[data-tried]', v).forEach((b) => b.onclick = () => { const f = t.food.find((x) => x.id === b.dataset.tried); f.tried = !f.tried; markDirty(); render(); });
  v.onclick = (e) => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    if (b.dataset.act === 'add') return crud(t.food, 'food', '맛집', null, { defaults: { city: S.city === '전체' ? '' : S.city, price: '€€', photos: [] } });
    const f = t.food.find((x) => x.id === b.dataset.k); if (f) crud(t.food, 'food', '맛집', f);
  };
}

/* 경비 */
function viewMoney(v) {
  const t = T();
  const rate = Number(t.meta.rate) || 1700;
  t.expenses = t.expenses || [];
  const planned = t.budget.reduce((s, b) => s + (Number(b.planned) || 0), 0);
  const krw = (e) => e.currency === 'EUR' ? (Number(e.amount) || 0) * rate : (Number(e.amount) || 0);
  const spent = t.expenses.reduce((s, e) => s + krw(e), 0);
  const cats = [...new Set(t.budget.map((b) => b.category))];
  const byCat = (c) => t.expenses.filter((e) => e.category === c).reduce((s, e) => s + krw(e), 0);
  const payers = [...t.meta.travelers, '공동'];
  const inTrip = todayStr() >= t.meta.start && todayStr() <= t.meta.end;
  v.innerHTML = `<div class="stats">
      <div class="stat hl"><small>총 예산 (2인)</small><b>${won(planned)}</b></div>
      <div class="stat"><small>1인 예산</small><b>${won(planned / 2)}</b></div>
      <div class="stat"><small>지금까지 지출</small><b>${won(spent)}</b></div>
      <div class="stat"><small>남은 예산</small><b class="${planned - spent < 0 ? 'neg' : 'pos'}">${won(planned - spent)}</b></div>
    </div>
    <h2 class="sec">지출 기록 <span class="sec-note">1€ = ${rate.toLocaleString()}원 ${S.edit ? '<button class="ib" data-act="rate">환율 수정</button>' : ''}</span></h2>
    <div class="card"><div class="form-grid">
      <label class="field">날짜<input id="exDate" type="date" value="${inTrip ? todayStr() : t.meta.start}"></label>
      <label class="field">분류<select id="exCat">${cats.map((c) => `<option>${esc(c)}</option>`).join('')}</select></label>
      <label class="field full">내용<input id="exLabel" placeholder="예: 엘 링콘시요 저녁"></label>
      <label class="field">금액<input id="exAmt" type="number" inputmode="decimal" step="0.01" placeholder="0"></label>
      <label class="field">통화<select id="exCur"><option>EUR</option><option>KRW</option></select></label>
      <label class="field full">결제<select id="exPayer">${payers.map((p) => `<option ${p === S.me ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select></label>
    </div><button class="btn primary block" data-act="addEx">지출 추가</button></div>
    ${t.expenses.length ? `<div class="card"><table class="tbl"><thead><tr><th>날짜</th><th>내용</th><th class="num">금액</th><th></th></tr></thead><tbody>
      ${[...t.expenses].sort((a, b) => String(b.date).localeCompare(String(a.date))).map((e) => `<tr><td>${esc(mdw(e.date))}</td><td>${esc(e.label)}<br><small class="muted">${esc(e.category)} · ${esc(e.payer)}</small></td>
      <td class="num">${e.currency === 'EUR' ? '€' + Number(e.amount).toLocaleString() + `<br><small class="muted">${won(krw(e))}</small>` : won(e.amount)}</td>
      <td><button class="ib danger" data-del="${e.id}" aria-label="삭제">삭제</button></td></tr>`).join('')}</tbody></table></div>` : ''}
    <h2 class="sec">예산 계획 ${S.edit ? '<button class="ib" data-act="addB">항목 추가</button>' : ''}</h2>
    <div class="card"><table class="tbl"><thead><tr><th>항목</th><th class="num">예산(2인)</th><th class="num">지출</th></tr></thead><tbody>
      ${cats.map((c) => t.budget.filter((b) => b.category === c).map((b, i, arr) => `<tr>
        <td>${i === 0 ? `<small class="muted">${esc(c)}</small><br>` : ''}${esc(b.label)} ${S.edit ? `<button class="ib" data-act="editB" data-k="${b.id}">수정</button>` : ''}</td>
        <td class="num">${won(b.planned)}</td><td class="num">${i === arr.length - 1 ? won(byCat(c)) : ''}</td></tr>`).join('')).join('')}
      </tbody><tfoot><tr><td>합계</td><td class="num">${won(planned)}</td><td class="num">${won(spent)}</td></tr></tfoot></table>
      <p class="hint">예산은 2026년 12월 시세로 추정한 값이에요. 예약하면서 실제 금액으로 고쳐주세요.</p></div>`;
  v.onclick = (e) => {
    const del = e.target.closest('[data-del]');
    if (del) { const i = t.expenses.findIndex((x) => x.id === del.dataset.del); if (i >= 0) { t.expenses.splice(i, 1); markDirty(); render(); } return; }
    const b = e.target.closest('[data-act]'); if (!b) return;
    const act = b.dataset.act;
    if (act === 'addEx') {
      const amt = Number($('#exAmt').value);
      if (!amt) return toast('금액을 입력해 주세요');
      t.expenses.push({ id: uid('e'), date: $('#exDate').value, category: $('#exCat').value, label: $('#exLabel').value.trim() || $('#exCat').value, amount: amt, currency: $('#exCur').value, payer: $('#exPayer').value });
      markDirty(); render(); toast('지출을 추가했어요');
    }
    if (act === 'addB') crud(t.budget, 'budget', '예산', null, { defaults: { category: '기타', planned: 0 } });
    if (act === 'editB') { const x = t.budget.find((y) => y.id === b.dataset.k); if (x) crud(t.budget, 'budget', '예산', x); }
    if (act === 'rate') openForm({ title: '환율', fields: [{ key: 'rate', label: '1유로 = ?원', type: 'number', full: true }], value: { rate }, onSave: (o) => { t.meta.rate = o.rate; } });
  };
}

/* 정보 · 설정 */
function viewInfo(v) {
  const t = T();
  const status = (s) => `<span class="tag ${s === '미예약' ? 'warn' : 'ok'}">${esc(s)}</span>`;
  const kv = (label, val) => val ? `<div><dt>${label}</dt><dd>${esc(val)}</dd></div>` : '';
  const g = S.payload.gh;
  v.innerHTML = `<h2 class="sec">항공 ${S.edit ? '<button class="ib" data-act="addF">추가</button>' : ''}</h2>
    ${t.flights.map((f) => `<article class="card flight">
      ${photosHtml(f, 'flight:' + f.id)}
      <div class="row-between"><div class="day-date">${esc(f.label)} · ${esc(mdw(f.date))}</div>${status(f.status)}</div>
      <div class="fl-air"><b>${esc(f.airline)}</b><span>${esc(f.flightNo)}</span></div>
      <div class="fl"><div><b>${esc(f.dep)}</b><small>${esc(f.from)}</small></div>
        <div class="fl-mid"><span>${esc(f.duration || '')}</span><i></i></div>
        <div><b>${esc(f.arr)}</b><small>${esc(f.to)}</small></div></div>
      <dl class="info">${kv('기종', f.aircraft)}${kv('터미널', f.terminal)}${kv('수하물', f.baggage)}${kv('예약번호', f.booking)}${kv('메모', f.note)}</dl>
      ${linksHtml({ link: f.link, linkLabel: '항공사 웹사이트' })}
      ${S.edit ? `<div class="edit-row"><button class="ib" data-act="editF" data-k="${f.id}">수정</button></div>` : ''}</article>`).join('')}

    <h2 class="sec">숙소 ${S.edit ? '<button class="ib" data-act="addH">추가</button>' : ''}</h2>
    ${t.hotels.map((h) => `<article class="card">
      ${photosHtml(h, 'hotel:' + h.id)}
      <div class="row-between"><div class="day-date">${esc(h.city)} · ${daysBetween(h.checkIn, h.checkOut)}박</div>${status(h.status)}</div>
      <h3 class="card-title">${esc(h.name)}</h3>
      <dl class="info">${kv('날짜', `${mdw(h.checkIn)} → ${mdw(h.checkOut)}`)}${kv('위치', h.area)}${kv('가격', h.price)}${kv('메모', h.note)}</dl>
      ${linksHtml({ link: h.link, linkLabel: '예약 페이지' })}
      ${S.edit ? `<div class="edit-row"><button class="ib" data-act="editH" data-k="${h.id}">수정</button></div>` : ''}</article>`).join('')}

    <h2 class="sec">여행 정보 ${S.edit ? '<button class="ib" data-act="addN">추가</button>' : ''}</h2>
    ${t.notes.map((n) => `<div class="card"><h3 class="card-title">${esc(n.title)}</h3><p class="note-body">${esc(n.body)}</p>
      ${S.edit ? `<div class="edit-row"><button class="ib" data-act="editN" data-k="${n.id}">수정</button></div>` : ''}</div>`).join('')}

    <h2 class="sec">설정</h2>
    <div class="card"><h3 class="card-title">나는 누구?</h3><p class="hint">저장할 때 이름이 기록돼요.</p>
      <div class="who">${t.meta.travelers.map((p) => `<button class="chip ${S.me === p ? 'on' : ''}" data-me="${esc(p)}">${esc(p)}</button>`).join('')}</div></div>

    <div class="card" id="ghCard"><div class="row-between"><h3 class="card-title">GitHub 연결 (저장용)</h3>${ghReady() ? '<span class="tag ok">연결됨</span>' : '<span class="tag warn">미연결</span>'}</div>
      <p class="hint">한 사람이 한 번만 등록하면 돼요. 토큰은 암호화된 일정 데이터 안에 저장돼서 비밀번호를 아는 사람만 쓸 수 있어요. 올린 사진은 공개 저장소에 그대로 올라가니 민감한 사진은 올리지 마세요.</p>
      ${ghReady() ? '' : `<ol class="steps">
        <li>GitHub → Settings → Developer settings → Fine-grained tokens → Generate new token</li>
        <li>Repository access: Only select repositories → 이 저장소</li>
        <li>Permissions → Repository → Contents: Read and write</li>
        <li>만료일은 여행 이후로 (예: 2027-04-30) → 만든 토큰을 아래에 붙여넣기</li></ol>
        <div class="links"><a class="lk" href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">토큰 만들기 페이지</a></div>`}
      <div class="form-grid" style="margin-top:12px">
        <label class="field">소유자(아이디)<input id="ghOwner" value="${esc(g.owner)}" autocapitalize="off"></label>
        <label class="field">저장소 이름<input id="ghRepo" value="${esc(g.repo)}" autocapitalize="off"></label>
        <label class="field">브랜치<input id="ghBranch" value="${esc(g.branch)}" autocapitalize="off"></label>
        <label class="field">파일<input id="ghPath" value="${esc(g.path)}" autocapitalize="off"></label>
        <label class="field full">토큰 ${g.token ? '(등록됨 — 바꿀 때만 입력)' : ''}<input id="ghToken" type="password" placeholder="github_pat_…" autocomplete="off"></label>
      </div>
      <button class="btn primary block" data-act="ghSave">연결 테스트 후 저장</button>
      ${ghReady() ? '<button class="btn line block" data-act="sync">최신 내용 불러오기</button>' : ''}
    </div>

    <div class="card"><h3 class="card-title">비밀번호 변경</h3><p class="hint">바꾸면 상대방도 새 비밀번호로 다시 로그인해야 해요. 짧은 숫자는 풀리기 쉬우니 길수록 안전해요.</p>
      <div class="form-grid" style="margin-top:8px">
        <label class="field full">새 비밀번호<input id="np1" type="password" autocomplete="new-password"></label>
        <label class="field full">한 번 더<input id="np2" type="password" autocomplete="new-password"></label>
      </div><button class="btn primary block" data-act="pw">비밀번호 변경</button></div>

    <div class="card"><button class="btn line block" style="margin:0" data-act="logout">로그아웃 (이 기기 기억 해제)</button></div>`;

  v.onclick = async (e) => {
    const me = e.target.closest('[data-me]');
    if (me) { S.me = me.dataset.me; store.set(LS.me, S.me); render(); return; }
    const b = e.target.closest('[data-act]'); if (!b) return;
    const k = b.dataset.k;
    switch (b.dataset.act) {
      case 'addF': return crud(t.flights, 'flight', '항공', null, { defaults: { status: '미예약', photos: [] } });
      case 'editF': return crud(t.flights, 'flight', '항공', t.flights.find((x) => x.id === k));
      case 'addH': return crud(t.hotels, 'hotel', '숙소', null, { defaults: { status: '미예약', photos: [] } });
      case 'editH': return crud(t.hotels, 'hotel', '숙소', t.hotels.find((x) => x.id === k));
      case 'addN': return crud(t.notes, 'note', '정보');
      case 'editN': return crud(t.notes, 'note', '정보', t.notes.find((x) => x.id === k));
      case 'pw': return changePassword(b);
      case 'ghSave': return ghSave(b);
      case 'sync': return syncRemote(false);
      case 'logout': return logout();
    }
  };
}

async function changePassword(btn) {
  const p1 = $('#np1').value, p2 = $('#np2').value;
  if (p1.length < 4) return toast('4자 이상으로 해주세요');
  if (!ghReady()) return toast('비밀번호 변경은 GitHub 연결 후에 할 수 있어요', 3500);
  if (p1 !== p2) return toast('두 비밀번호가 달라요');
  const c = await ask('비밀번호를 바꿀까요?', '<p>저장 즉시 적용되고, 상대방에게 새 비밀번호를 알려줘야 해요.</p>', [{ id: 'y', label: '변경', cls: 'danger-fill' }, { id: 'n', label: '취소', cls: 'line' }]);
  if (c !== 'y') return;
  btn.disabled = true; btn.textContent = '변경 중…';
  const old = { key: S.key, salt: S.salt };
  S.salt = crypto.getRandomValues(new Uint8Array(16));
  S.key = await deriveKey(p1, S.salt);
  S.dirty = Math.max(S.dirty, 1);
  const ok = await save(true);
  if (!ok) { S.key = old.key; S.salt = old.salt; btn.disabled = false; btn.textContent = '비밀번호 변경'; }
}

async function ghSave(btn) {
  const g = S.payload.gh;
  const next = {
    owner: $('#ghOwner').value.trim(), repo: $('#ghRepo').value.trim(),
    branch: $('#ghBranch').value.trim() || 'main', path: $('#ghPath').value.trim() || DATA_FILE,
    token: $('#ghToken').value.trim() || g.token,
  };
  if (!next.owner || !next.repo || !next.token) return toast('소유자, 저장소, 토큰을 모두 입력해 주세요');
  btn.disabled = true; btn.textContent = '확인하는 중…';
  try {
    let remote = null;
    try { remote = await ghGet(next); } catch (e) { if (e.status !== 404) throw e; }
    if (remote && remote.env.salt !== b64e(S.salt)) throw Object.assign(new Error('저장소의 데이터가 다른 비밀번호로 잠겨 있어요.'), { status: 0 });
    Object.assign(g, next);
    S.sha = remote ? remote.sha : null;
    S.dirty = Math.max(S.dirty, 1);
    if (await save(true)) { assetsApi(); render(); }
  } catch (e) {
    toast(e.status ? ghErrMsg(e) : e.message, 4000);
  } finally {
    btn.disabled = false; btn.textContent = '연결 테스트 후 저장';
  }
}

async function askWho() {
  const t = T();
  const c = await ask('누구세요?', '<p class="muted">저장할 때 이름이 기록돼요. 나중에 정보 탭에서 바꿀 수 있어요.</p>',
    t.meta.travelers.map((p, i) => ({ id: p, label: p, cls: i ? 'line' : 'primary' })));
  if (c) { S.me = c; store.set(LS.me, c); render(); }
}

/* ---------------- 이벤트 ---------------- */
function bindStatic() {
  $('#loginForm').addEventListener('submit', onLogin);
  $$('#tabs button').forEach((b) => b.onclick = () => {
    S.tab = b.dataset.tab; store.set(LS.tab, S.tab); render(); window.scrollTo({ top: 0 });
  });
  $('#editBtn').onclick = () => { S.edit = !S.edit; render(); toast(S.edit ? '편집 모드 — 항목마다 수정 버튼이 생겨요' : '편집 모드 종료'); };
  $('#whoBtn').onclick = askWho;
  $('#saveBtn').onclick = () => save(false);
  window.addEventListener('beforeunload', (e) => { if (S.dirty) { e.preventDefault(); e.returnValue = ''; } });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && S.payload && !S.dirty) syncRemote(true); });
}

boot();
}
