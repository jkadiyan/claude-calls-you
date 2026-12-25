export interface BrandingOptions {
  brandName?: string;
  brandSubtitle?: string;
  brandLogoText?: string;
  brandLogoUrl?: string;
  brandColor1?: string;
  brandColor2?: string;
}

function escHtml(s: string): string {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function safeHexColor(val: string | undefined, fallback: string): string {
  return val && /^#[0-9a-fA-F]{3,8}$/.test(val.trim()) ? val.trim() : fallback;
}

function safeLogoUrl(val: string | undefined): string {
  const s = (val || "").trim();
  return /^https?:\/\//i.test(s) ? s : "";
}

function resolveBranding(b?: BrandingOptions) {
  return {
    name: (b?.brandName || "Claude Calls You").trim() || "Claude Calls You",
    sub: (b?.brandSubtitle || "Ecosystem Command Center").trim(),
    logoText: (b?.brandLogoText || "CC").trim().slice(0, 4) || "CC",
    logoUrl: safeLogoUrl(b?.brandLogoUrl),
    c1: safeHexColor(b?.brandColor1, "#6366f1"),
    c2: safeHexColor(b?.brandColor2, "#10b981"),
  };
}

function renderLogoInner(br: ReturnType<typeof resolveBranding>): string {
  if (br.logoUrl) {
    return `<img src="${escHtml(br.logoUrl)}" alt="${escHtml(br.name)}" style="width:100%;height:100%;object-fit:cover;border-radius:inherit" />`;
  }
  return escHtml(br.logoText);
}

export function renderLoginPage(branding?: BrandingOptions): string {
  const br = resolveBranding(branding);
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escHtml(br.name)} — Sign In</title>
<style>
  :root{--bg:#0b0f17;--card:#121826;--border:#233047;--text:#e6edf7;--muted:#93a4bd;--accent:#6366f1;--green:#10b981;--danger:#f43f5e}
  *{box-sizing:border-box}
  body{margin:0;min-height:100vh;display:grid;place-items:center;background:radial-gradient(circle at 20% 20%,rgba(99,102,241,.2),transparent 45%),radial-gradient(circle at 80% 80%,rgba(16,185,129,.14),transparent 42%),var(--bg);color:var(--text);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Inter,sans-serif;padding:20px}
  .card{width:100%;max-width:430px;background:var(--card);border:1px solid var(--border);border-radius:18px;padding:34px 30px;box-shadow:0 24px 60px rgba(0,0,0,.48)}
  .brand{display:flex;align-items:center;gap:12px;margin-bottom:20px}
  .logo{width:44px;height:44px;border-radius:12px;background:linear-gradient(135deg,${br.c1},${br.c2});display:grid;place-items:center;font-size:18px;font-weight:800;color:#fff;overflow:hidden;flex-shrink:0}
  h1{font-size:21px;margin:0}
  .sub{color:var(--muted);font-size:13px;margin:2px 0 0}
  label{display:block;font-size:12.5px;color:var(--muted);margin:14px 0 6px;font-weight:600}
  input{width:100%;padding:11px 13px;border-radius:10px;border:1px solid var(--border);background:#0c121e;color:var(--text);font-size:14px;outline:none;transition:border-color .15s}
  input:focus{border-color:var(--accent)}
  .submit{width:100%;margin-top:20px;padding:12px;border:0;border-radius:10px;background:linear-gradient(135deg,var(--accent),#4f46e5);color:#fff;font-size:14px;font-weight:600;cursor:pointer;transition:transform .1s,opacity .15s}
  .submit:hover{opacity:.95}
  .submit:active{transform:scale(.99)}
  .submit:disabled{opacity:.6;cursor:not-allowed}
  .err{margin-top:12px;font-size:13px;color:var(--danger);min-height:18px}
  .hint{margin-top:18px;font-size:12px;color:var(--muted);line-height:1.5;border-top:1px solid var(--border);padding-top:14px}
</style>
</head>
<body>
  <div class="card">
    <div class="brand">
      <div class="logo">${renderLogoInner(br)}</div>
      <div>
        <h1>${escHtml(br.name)}</h1>
        <p class="sub">${escHtml(br.sub)}</p>
      </div>
    </div>
    <form id="loginForm">
      <label for="email">Email Address</label>
      <input id="email" type="email" placeholder="you@example.com" autocomplete="username" required />
      <label for="password">Password</label>
      <input id="password" type="password" placeholder="Enter your password" autocomplete="current-password" required />
      <button type="submit" class="submit" id="btn">Sign in to Dashboard</button>
      <div class="err" id="err"></div>
    </form>
    <div class="hint">Protected with salted PBKDF2-SHA256 password hashing and server-side HttpOnly sessions. Contact an admin if you need access or a password reset.</div>
  </div>
<script>
document.getElementById('loginForm').addEventListener('submit', async function(e) {
  e.preventDefault();
  var btn = document.getElementById('btn');
  var err = document.getElementById('err');
  err.textContent = '';
  btn.disabled = true;
  btn.textContent = 'Signing in...';
  try {
    var payload = {
      email: document.getElementById('email').value.trim(),
      password: document.getElementById('password').value
    };
    var res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(payload)
    });
    if (!res.ok) {
      var data = await res.json().catch(function(){ return {}; });
      err.textContent = data.error || 'Invalid email or password.';
      btn.disabled = false;
      btn.textContent = 'Sign in to Dashboard';
      return;
    }
    location.reload();
  } catch (ex) {
    err.textContent = 'Network error. Please retry.';
    btn.disabled = false;
    btn.textContent = 'Sign in to Dashboard';
  }
});
</script>
</body>
</html>`;
}

export function renderDashboardPage(branding?: BrandingOptions): string {
  const br = resolveBranding(branding);
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escHtml(br.name)} — Admin Dashboard</title>
<style>
  :root{
    --bg:#0a0e17;
    --sidebar:#0e1421;
    --card:#121928;
    --card2:#161f32;
    --input:#0b111d;
    --border:#223047;
    --border2:#2c3d59;
    --text:#eaf0fa;
    --muted:#8fa1bc;
    --dim:#637591;
    --accent:#6366f1;
    --accent-hover:#7578f5;
    --accent-soft:rgba(99,102,241,.14);
    --green:#10b981;
    --green-soft:rgba(16,185,129,.14);
    --amber:#f59e0b;
    --amber-soft:rgba(245,158,11,.14);
    --red:#f43f5e;
    --red-soft:rgba(244,63,94,.14);
    --cyan:#06b6d4;
    --cyan-soft:rgba(6,182,212,.14);
    --radius:14px;
    --radius-sm:9px;
  }
  *{box-sizing:border-box}
  html,body{margin:0;height:100%;background:var(--bg);color:var(--text);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Inter,sans-serif;font-size:14px}
  a{color:#93a5ff;text-decoration:none}
  button,input,select,textarea{font-family:inherit;font-size:13.5px}
  ::-webkit-scrollbar{width:8px;height:8px}
  ::-webkit-scrollbar-track{background:transparent}
  ::-webkit-scrollbar-thumb{background:#26344d;border-radius:99px}

  .app{display:flex;min-height:100vh}
  .sidebar{width:252px;flex-shrink:0;background:var(--sidebar);border-right:1px solid var(--border);display:flex;flex-direction:column;position:sticky;top:0;height:100vh;z-index:40;transition:transform .2s ease}
  .brand{display:flex;align-items:center;gap:11px;padding:18px 18px 14px;border-bottom:1px solid var(--border)}
  .logo{width:36px;height:36px;border-radius:10px;background:linear-gradient(135deg,#6366f1,#10b981);display:grid;place-items:center;font-weight:800;font-size:14px;color:#fff;flex-shrink:0}
  .brand-title{font-weight:700;font-size:14.5px;line-height:1.2}
  .brand-sub{font-size:11.5px;color:var(--muted)}
  .nav{padding:12px 10px;display:flex;flex-direction:column;gap:3px;flex:1;overflow-y:auto}
  .nav-group{font-size:10.5px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--dim);padding:12px 12px 5px}
  .nav-btn{display:flex;align-items:center;gap:10px;padding:9px 12px;border-radius:10px;border:1px solid transparent;background:transparent;color:var(--muted);cursor:pointer;text-align:left;width:100%;transition:all .14s;font-weight:500}
  .nav-btn:hover{background:#161f31;color:var(--text)}
  .nav-btn.active{background:var(--accent-soft);border-color:rgba(99,102,241,.3);color:#fff}
  .nav-btn .ico{width:18px;text-align:center;font-size:15px;opacity:.9}
  .nav-badge{margin-left:auto;font-size:11px;padding:1px 7px;border-radius:99px;background:#1d283e;color:var(--muted)}
  .nav-btn.active .nav-badge{background:rgba(99,102,241,.32);color:#e0e7ff}
  .sidebar-foot{padding:12px;border-top:1px solid var(--border);display:flex;flex-direction:column;gap:8px}
  .pill-live{display:flex;align-items:center;gap:8px;font-size:12px;color:var(--muted);padding:7px 10px;background:#111928;border:1px solid var(--border);border-radius:10px}
  .dot{width:8px;height:8px;border-radius:99px;background:var(--dim);flex-shrink:0}
  .dot.green{background:var(--green);box-shadow:0 0 8px rgba(16,185,129,.7)}
  .dot.amber{background:var(--amber)}
  .dot.red{background:var(--red)}

  .main{flex:1;min-width:0;display:flex;flex-direction:column}
  .topbar{position:sticky;top:0;z-index:30;background:rgba(10,14,23,.88);backdrop-filter:blur(10px);border-bottom:1px solid var(--border);padding:12px 24px;display:flex;align-items:center;gap:12px;flex-wrap:wrap}
  .menu-btn{display:none;background:#161f31;border:1px solid var(--border);color:var(--text);padding:7px 10px;border-radius:8px;cursor:pointer}
  .page-head h2{margin:0;font-size:17px;font-weight:700}
  .page-head p{margin:1px 0 0;font-size:12px;color:var(--muted)}
  .topbar-right{margin-left:auto;display:flex;align-items:center;gap:10px;flex-wrap:wrap}
  .clock{font-size:12px;color:var(--muted);padding:6px 10px;border:1px solid var(--border);border-radius:8px;background:var(--card)}

  .content{padding:22px 24px 60px;max-width:1380px;width:100%;margin:0 auto}
  .view{display:none}
  .view.active{display:block;animation:fade .16s ease}
  @keyframes fade{from{opacity:.4;transform:translateY(3px)}to{opacity:1;transform:translateY(0)}}

  .btn{display:inline-flex;align-items:center;justify-content:center;gap:7px;padding:8.5px 14px;border-radius:var(--radius-sm);border:1px solid var(--border2);background:var(--card2);color:var(--text);font-weight:600;font-size:13px;cursor:pointer;transition:all .14s;white-space:nowrap}
  .btn:hover{border-color:#44597c;background:#1d2840}
  .btn:disabled{opacity:.55;cursor:not-allowed}
  .btn-primary{background:linear-gradient(135deg,#6366f1,#4f46e5);border-color:transparent;color:#fff}
  .btn-primary:hover{background:linear-gradient(135deg,#7578f5,#5b53eb)}
  .btn-green{background:linear-gradient(135deg,#10b981,#059669);border-color:transparent;color:#fff}
  .btn-green:hover{filter:brightness(1.06)}
  .btn-danger{background:var(--red-soft);border-color:rgba(244,63,94,.3);color:#fb7185}
  .btn-danger:hover{background:rgba(244,63,94,.22)}
  .btn-ghost{background:transparent;border-color:transparent;color:var(--muted)}
  .btn-ghost:hover{background:#161f31;color:var(--text)}
  .btn-sm{padding:5.5px 10px;font-size:12px;border-radius:7px}

  .grid{display:grid;gap:16px}
  .g-4{grid-template-columns:repeat(4,minmax(0,1fr))}
  .g-3{grid-template-columns:repeat(3,minmax(0,1fr))}
  .g-2{grid-template-columns:repeat(2,minmax(0,1fr))}
  .g-split{grid-template-columns:320px minmax(0,1fr)}
  .g-main-side{grid-template-columns:minmax(0,1.45fr) minmax(0,1fr)}

  .card{background:var(--card);border:1px solid var(--border);border-radius:var(--radius);padding:18px}
  .card-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;margin-bottom:14px}
  .card-title{font-size:14.5px;font-weight:700;margin:0}
  .card-sub{font-size:12px;color:var(--muted);margin:3px 0 0}
  .stat-val{font-size:26px;font-weight:800;letter-spacing:-.02em;margin:8px 0 2px}
  .stat-label{font-size:12px;color:var(--muted);display:flex;align-items:center;gap:7px}
  .stat-foot{font-size:11.5px;color:var(--dim)}

  .badge{display:inline-flex;align-items:center;gap:5px;padding:3px 8px;border-radius:99px;font-size:11.5px;font-weight:600;border:1px solid transparent}
  .b-green{background:var(--green-soft);color:#34d399;border-color:rgba(16,185,129,.25)}
  .b-amber{background:var(--amber-soft);color:#fbbf24;border-color:rgba(245,158,11,.25)}
  .b-red{background:var(--red-soft);color:#fb7185;border-color:rgba(244,63,94,.25)}
  .b-blue{background:var(--accent-soft);color:#a5b4fc;border-color:rgba(99,102,241,.28)}
  .b-cyan{background:var(--cyan-soft);color:#22d3ee;border-color:rgba(6,182,212,.25)}
  .b-muted{background:#182235;color:var(--muted);border-color:var(--border)}

  .field{display:flex;flex-direction:column;gap:6px;margin-bottom:13px}
  .field label{font-size:12px;font-weight:600;color:var(--muted)}
  .field .help{font-size:11.5px;color:var(--dim)}
  input[type=text],input[type=password],input[type=number],input[type=time],input[type=date],input[type=url],select,textarea{
    width:100%;padding:9px 11px;border-radius:9px;border:1px solid var(--border);background:var(--input);color:var(--text);outline:none;transition:border-color .14s
  }
  input:focus,select:focus,textarea:focus{border-color:var(--accent)}
  textarea{resize:vertical;min-height:76px;line-height:1.45}
  .row{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
  .row-between{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
  .grow{flex:1;min-width:0}

  .switch{display:inline-flex;align-items:center;gap:9px;cursor:pointer;font-size:13px;color:var(--text);user-select:none}
  .switch input{appearance:none;width:36px;height:20px;background:#24324a;border-radius:99px;position:relative;cursor:pointer;transition:background .15s;flex-shrink:0}
  .switch input::after{content:"";position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:99px;background:#fff;transition:transform .15s}
  .switch input:checked{background:var(--green)}
  .switch input:checked::after{transform:translateX(16px)}

  .list-item{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;padding:12px;border:1px solid var(--border);border-radius:11px;background:#0f1624;margin-bottom:8px;cursor:pointer;transition:all .14s}
  .list-item:hover{border-color:var(--border2)}
  .list-item.active{border-color:var(--accent);background:rgba(99,102,241,.09)}
  .agenda-row{display:flex;gap:8px;align-items:center;margin-bottom:8px}
  .agenda-num{width:26px;height:26px;border-radius:7px;background:#1a253b;color:#a5b4fc;display:grid;place-items:center;font-weight:700;font-size:12px;flex-shrink:0}

  .day-pills{display:flex;gap:6px;flex-wrap:wrap}
  .day-pill{padding:5px 9px;border-radius:7px;border:1px solid var(--border);background:var(--input);color:var(--muted);cursor:pointer;font-size:12px;font-weight:600}
  .day-pill.on{background:var(--accent-soft);border-color:var(--accent);color:#fff}

  .codebox{background:#080c14;border:1px solid var(--border);border-radius:10px;padding:11px 13px;font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:12px;color:#b8c8e2;overflow-x:auto;white-space:pre-wrap;word-break:break-all;line-height:1.5}
  .bubble-wrap{display:flex;flex-direction:column;gap:8px;max-height:360px;overflow-y:auto;padding-right:4px}
  .bubble{padding:9px 12px;border-radius:11px;max-width:86%;font-size:13px;line-height:1.45}
  .bubble.assistant{align-self:flex-start;background:#172136;border:1px solid #263550}
  .bubble.user{align-self:flex-end;background:rgba(99,102,241,.18);border:1px solid rgba(99,102,241,.35)}
  .bubble.system{align-self:center;max-width:96%;background:rgba(244,63,94,.12);border:1px solid rgba(244,63,94,.35);color:#fda4af;font-size:12px}
  .bubble-meta{font-size:10.5px;color:var(--dim);margin-top:4px}

  .eco-card{display:flex;flex-direction:column;gap:12px}
  .eco-head{display:flex;align-items:center;justify-content:space-between;gap:10px}
  .eco-title{display:flex;align-items:center;gap:10px;font-weight:700;font-size:15px}
  .eco-ico{width:34px;height:34px;border-radius:10px;display:grid;place-items:center;font-size:16px;font-weight:700;border:1px solid var(--border)}

  .table{width:100%;border-collapse:collapse;font-size:12.5px}
  .table th,.table td{text-align:left;padding:9px 10px;border-bottom:1px solid var(--border)}
  .table th{color:var(--muted);font-weight:600}

  .toast{position:fixed;bottom:20px;right:20px;z-index:100;background:#162033;border:1px solid var(--border2);color:var(--text);padding:11px 16px;border-radius:11px;box-shadow:0 14px 36px rgba(0,0,0,.45);display:none;max-width:380px;font-size:13px}
  .toast.show{display:block;animation:fade .15s ease}
  .toast.ok{border-color:rgba(16,185,129,.5)}
  .toast.err{border-color:rgba(244,63,94,.55)}

  .empty{padding:26px 16px;text-align:center;color:var(--muted);border:1px dashed var(--border);border-radius:12px;font-size:13px}
  .mt{margin-top:16px}
  .mb{margin-bottom:14px}
  .divider{height:1px;background:var(--border);margin:14px 0}
  .overlay{display:none;position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:35}
  .overlay.show{display:block}
  .modal-bg{display:none;position:fixed;inset:0;background:rgba(4,8,16,.72);backdrop-filter:blur(6px);z-index:120;align-items:center;justify-content:center;padding:18px}
  .modal-bg.show{display:flex;animation:fade .14s ease}
  .modal-card{width:100%;max-width:440px;background:#121a2b;border:1px solid var(--border2);border-radius:16px;padding:22px 22px 18px;box-shadow:0 28px 70px rgba(0,0,0,.58)}
  .modal-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;margin-bottom:10px}
  .modal-title{font-size:16px;font-weight:700;margin:0}
  .modal-close{background:transparent;border:0;color:var(--muted);font-size:20px;line-height:1;cursor:pointer;padding:2px 6px;border-radius:7px}
  .modal-close:hover{background:#1b263d;color:#fff}
  .modal-msg{font-size:13px;color:var(--muted);line-height:1.5;margin:0 0 14px}
  .modal-err{font-size:12px;color:#fb7185;min-height:16px;margin:4px 0 8px}
  .modal-foot{display:flex;justify-content:flex-end;gap:9px;margin-top:14px;padding-top:12px;border-top:1px solid var(--border)}

  @media (max-width:1060px){
    .g-4{grid-template-columns:repeat(2,minmax(0,1fr))}
    .g-3{grid-template-columns:repeat(2,minmax(0,1fr))}
    .g-split,.g-main-side{grid-template-columns:1fr}
  }
  @media (max-width:780px){
    .sidebar{position:fixed;left:0;top:0;transform:translateX(-100%)}
    .sidebar.open{transform:translateX(0)}
    .menu-btn{display:inline-flex}
    .g-4,.g-3,.g-2{grid-template-columns:1fr}
    .content{padding:16px 14px 60px}
    .topbar{padding:10px 14px}
  }
</style>
</head>
<body>
<div class="overlay" id="overlay" onclick="toggleMenu(false)"></div>
<div class="app">
  <aside class="sidebar" id="sidebar">
    <div class="brand">
      <div class="logo" id="sideLogo" style="background:linear-gradient(135deg,${br.c1},${br.c2});overflow:hidden">${renderLogoInner(br)}</div>
      <div style="min-width:0">
        <div class="brand-title" id="sideBrandName">${escHtml(br.name)}</div>
        <div class="brand-sub" id="sideBrandSub">${escHtml(br.sub)}</div>
      </div>
    </div>
    <nav class="nav">
      <div class="nav-group">Control</div>
      <button class="nav-btn active" data-view="overview"><span class="ico">&#9673;</span>Overview</button>
      <button class="nav-btn" data-view="agendas"><span class="ico">&#9776;</span>Agendas &amp; Checklists<span class="nav-badge" id="navAgendaCount">0</span></button>
      <button class="nav-btn" data-view="contacts"><span class="ico">&#128222;</span>Contacts<span class="nav-badge" id="navContactCount">0</span></button>
      <button class="nav-btn" data-view="schedules"><span class="ico">&#9200;</span>Call Scheduler<span class="nav-badge" id="navSchedCount">0</span></button>
      <button class="nav-btn" data-view="voice"><span class="ico">&#9881;</span>Voice, Language &amp; AI</button>

      <div class="nav-group">Insights &amp; Apps</div>
      <button class="nav-btn" data-view="history"><span class="ico">&#9742;</span>Call History<span class="nav-badge" id="navCallCount">0</span></button>
      <button class="nav-btn" data-view="memories"><span class="ico">&#129504;</span>Memory DB<span class="nav-badge" id="navMemCount">0</span></button>
      <button class="nav-btn" data-view="ecosystem"><span class="ico">&#10022;</span>Ecosystem Hub</button>
      <button class="nav-btn" data-view="context"><span class="ico">&#9889;</span>Live Context Feed<span class="nav-badge" id="navCtxCount">0</span></button>
      <button class="nav-btn" data-view="users" id="navUsersBtn"><span class="ico">&#128101;</span>Users &amp; Roles<span class="nav-badge" id="navUserCount">0</span></button>
      <button class="nav-btn" data-view="api" id="navApiBtn"><span class="ico">&#128273;</span>API &amp; Security</button>
      <button class="nav-btn" data-view="settings" id="navSettingsBtn"><span class="ico">&#9881;</span>Settings</button>
    </nav>
    <div class="sidebar-foot">
      <div style="padding:8px 10px;background:#111928;border:1px solid var(--border);border-radius:10px">
        <div class="row-between" style="gap:6px">
          <strong style="font-size:12.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" id="meName">Admin</strong>
          <span class="badge b-blue" id="meRole">admin</span>
        </div>
        <div style="font-size:11px;color:var(--dim);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin-top:2px" id="meEmail">—</div>
      </div>
      <div class="pill-live"><span class="dot green"></span><span id="sideStatus">Worker Online</span></div>
      <button class="btn btn-sm" onclick="logout()">Sign Out</button>
    </div>
  </aside>

  <main class="main">
    <header class="topbar">
      <button class="menu-btn" onclick="toggleMenu(true)">&#9776;</button>
      <div class="page-head">
        <h2 id="pageTitle">Overview</h2>
        <p id="pageSub">Monitor calls, switch agendas, and control your ecosystem</p>
      </div>
      <div class="topbar-right">
        <span class="clock" id="clock">--:-- IST</span>
        <button class="btn btn-sm" onclick="refreshAll()">Refresh</button>
        <button class="btn btn-green btn-sm" onclick="quickCallFromBar()">&#9742; Call Now</button>
      </div>
    </header>

    <div class="content">
      <!-- OVERVIEW -->
      <section class="view active" id="view-overview">
        <div class="grid g-4 mb">
          <div class="card">
            <div class="stat-label"><span class="dot green"></span>Total Calls Logged</div>
            <div class="stat-val" id="stTotalCalls">0</div>
            <div class="stat-foot" id="stCompletedCalls">0 completed</div>
          </div>
          <div class="card">
            <div class="stat-label"><span class="dot amber"></span>Avg Duration</div>
            <div class="stat-val" id="stAvgDur">0s</div>
            <div class="stat-foot" id="stModelFoot">claude-sonnet-5-5</div>
          </div>
          <div class="card">
            <div class="stat-label"><span class="dot green"></span>Active Schedules</div>
            <div class="stat-val" id="stSchedules">0</div>
            <div class="stat-foot" id="stNextSched">No schedule enabled</div>
          </div>
          <div class="card">
            <div class="stat-label"><span class="dot green"></span>Ecosystem Links</div>
            <div class="stat-val" id="stEco">0</div>
            <div class="stat-foot" id="stCtxFoot">0 live context notes</div>
          </div>
        </div>

        <div class="grid g-main-side">
          <div class="card">
            <div class="card-head">
              <div>
                <h3 class="card-title">Launch Instant Call</h3>
                <p class="card-sub">Override agenda, voice, or inject one-time notes before calling</p>
              </div>
              <span class="badge b-blue" id="ovActiveBadge">Active Agenda</span>
            </div>
            <div class="grid g-2">
              <div class="field">
                <label>Call Recipient</label>
                <select id="qcContact" onchange="onQcContactChange()"></select>
              </div>
              <div class="field">
                <label>Agenda / Checklist</label>
                <select id="qcAgenda"></select>
              </div>
            </div>
            <div class="grid g-2">
              <div class="field" id="qcCustomPhoneWrap" style="display:none">
                <label>Custom Phone Number</label>
                <input type="text" id="qcCustomPhone" placeholder="+919876543210" />
              </div>
              <div class="field">
                <label>Voice Override (optional)</label>
                <select id="qcVoice">
                  <option value="">Use default / contact voice</option>
                  <option value="Polly.Kajal-Neural">Polly.Kajal-Neural (Hinglish)</option>
                  <option value="Polly.Aditi">Polly.Aditi (Hindi/EN)</option>
                  <option value="Polly.Raveena">Polly.Raveena (Indian EN)</option>
                  <option value="Polly.Matthew-Neural">Polly.Matthew-Neural (US EN)</option>
                  <option value="Polly.Joanna-Neural">Polly.Joanna-Neural (US EN)</option>
                </select>
              </div>
            </div>
            <div class="field">
              <label>One-Time Extra Context (optional)</label>
              <textarea id="qcContext" placeholder="e.g. Mention my latest YouTube video just hit 10k views and ask about tonight's reel caption..."></textarea>
            </div>
            <div class="row-between">
              <span style="font-size:12px;color:var(--muted)" id="qcTargetInfo">Calls your default phone number</span>
              <button class="btn btn-green" id="qcBtn" onclick="launchQuickCall()">&#9742; Place Call Now</button>
            </div>
          </div>

          <div class="card">
            <div class="card-head">
              <div>
                <h3 class="card-title">Ecosystem Status</h3>
                <p class="card-sub">Connected automations &amp; channels</p>
              </div>
              <button class="btn btn-sm" onclick="switchView('ecosystem')">Configure</button>
            </div>
            <div id="ovEcoGrid"></div>
          </div>
        </div>

        <div class="grid g-main-side mt">
          <div class="card">
            <div class="card-head">
              <div>
                <h3 class="card-title">Recent Calls</h3>
                <p class="card-sub">Latest conversations &amp; AI summaries</p>
              </div>
              <button class="btn btn-sm" onclick="switchView('history')">View All</button>
            </div>
            <div id="ovRecentCalls"></div>
          </div>

          <div class="card">
            <div class="card-head">
              <div>
                <h3 class="card-title">Live YouTube Snapshot</h3>
                <p class="card-sub">Synced for dashboard &amp; call briefings</p>
              </div>
              <button class="btn btn-sm" onclick="syncYouTube()">Sync Now</button>
            </div>
            <div id="ovYtBox"></div>
          </div>
        </div>
      </section>

      <!-- AGENDAS -->
      <section class="view" id="view-agendas">
        <div class="grid g-split">
          <div class="card">
            <div class="card-head">
              <div>
                <h3 class="card-title">Templates</h3>
                <p class="card-sub">Switch default with one click</p>
              </div>
              <button class="btn btn-primary btn-sm" onclick="newAgenda()">+ New</button>
            </div>
            <div id="agendaList"></div>
          </div>

          <div class="card">
            <div class="card-head">
              <div>
                <h3 class="card-title" id="agEditorTitle">Edit Agenda</h3>
                <p class="card-sub">Claude asks items in order, tracks completion, and handles interruptions</p>
              </div>
              <div class="row">
                <button class="btn btn-sm" id="agSetActiveBtn" onclick="setActiveAgenda()">Set Default</button>
                <button class="btn btn-green btn-sm" onclick="callWithSelectedAgenda()">&#9742; Call</button>
              </div>
            </div>

            <div class="grid g-2">
              <div class="field">
                <label>Template Name</label>
                <input type="text" id="agName" placeholder="e.g. Evening Review" />
              </div>
              <div class="field">
                <label>Call Mode</label>
                <select id="agMode" onchange="toggleAgendaMode()">
                  <option value="agenda">Structured Checklist (ordered items)</option>
                  <option value="freeform">Freeform Conversation (purpose)</option>
                </select>
              </div>
            </div>
            <div class="field">
              <label>Description</label>
              <input type="text" id="agDesc" placeholder="Short note about when to use this template" />
            </div>

            <div id="agItemsBlock" class="field">
              <div class="row-between">
                <label>Checklist Items</label>
                <button class="btn btn-sm" type="button" onclick="addAgendaItem()">+ Add Item</button>
              </div>
              <div id="agItemsWrap"></div>
            </div>

            <div class="field">
              <label>Call Purpose / Fallback Goal</label>
              <textarea id="agPurpose" placeholder="e.g. a friendly daily check-in about wins and tomorrow's plan"></textarea>
            </div>

            <div class="divider"></div>
            <div class="grid g-2">
              <div class="field">
                <label>Voice Override (optional)</label>
                <input type="text" id="agVoice" placeholder="Leave blank for global default" />
              </div>
              <div class="field">
                <label>Language Mode Override</label>
                <select id="agLangMode">
                  <option value="">Use global default</option>
                  <option value="hinglish">Hinglish (Auto-switch)</option>
                  <option value="hindi">Hindi only</option>
                  <option value="english">English only</option>
                </select>
              </div>
            </div>
            <div class="field">
              <label>Persona Override (optional)</label>
              <textarea id="agPersona" placeholder="e.g. You are a sharp content producer reviewing reels and video hooks."></textarea>
            </div>
            <div class="field">
              <label>Opening Greeting Instruction Override (optional)</label>
              <input type="text" id="agGreeting" placeholder="Leave blank for global default" />
            </div>

            <div class="row-between mt">
              <div class="row">
                <button class="btn btn-danger btn-sm" onclick="deleteAgenda()">Delete</button>
                <button class="btn btn-sm" onclick="duplicateAgenda()">Duplicate</button>
              </div>
              <button class="btn btn-primary" onclick="saveAgenda()">Save Template</button>
            </div>
          </div>
        </div>
      </section>

      <!-- CONTACTS DIRECTORY -->
      <section class="view" id="view-contacts">
        <div class="grid g-main-side">
          <div class="card">
            <div class="card-head">
              <div>
                <h3 class="card-title">Saved Contacts</h3>
                <p class="card-sub">Claude greets each contact personally using their notes, preferred agenda &amp; voice</p>
              </div>
              <button class="btn btn-green btn-sm" onclick="openBatchCallModal()">&#9742; Batch Call Selected</button>
            </div>
            <div class="row-between mb">
              <input type="text" id="cntSearch" placeholder="Search name, phone, tag..." oninput="renderContacts()" style="max-width:300px" />
              <label class="switch" style="font-size:12px"><input type="checkbox" id="cntSelectAll" onchange="toggleSelectAllContacts(this.checked)" /> Select all</label>
            </div>
            <div id="contactsList"></div>
            <div style="margin-top:12px;font-size:11.5px;color:var(--dim)">
              Note: On a Twilio free trial, every recipient number must be verified under <strong>Twilio → Verified Caller IDs</strong>. Upgrade Twilio to Pay-As-You-Go to call any Indian number without verification.
            </div>
          </div>

          <div class="card">
            <div class="card-head">
              <div>
                <h3 class="card-title" id="cntFormTitle">Add Contact</h3>
                <p class="card-sub">Save phone numbers with custom context for personalized calls</p>
              </div>
              <button class="btn btn-sm" id="cntCancelEditBtn" style="display:none" onclick="resetContactForm()">Cancel</button>
            </div>
            <div class="field">
              <label>Name</label>
              <input type="text" id="cntName" placeholder="e.g. Rahul Sharma" />
            </div>
            <div class="grid g-2">
              <div class="field">
                <label>Phone Number</label>
                <input type="text" id="cntPhone" placeholder="+919876543210" />
              </div>
              <div class="field">
                <label>Role / Tag</label>
                <input type="text" id="cntRel" placeholder="e.g. Client, Team, Family" />
              </div>
            </div>
            <div class="field">
              <label>Default Agenda</label>
              <select id="cntAgenda"></select>
            </div>
            <div class="grid g-2">
              <div class="field">
                <label>Voice Override</label>
                <input type="text" id="cntVoice" placeholder="Default voice" />
              </div>
              <div class="field">
                <label>Language Mode</label>
                <select id="cntLangMode">
                  <option value="">Default mode</option>
                  <option value="hinglish">Hinglish</option>
                  <option value="hindi">Hindi only</option>
                  <option value="english">English only</option>
                </select>
              </div>
            </div>
            <div class="field">
              <label>Personal Notes for Claude (auto-injected)</label>
              <textarea id="cntNotes" placeholder="e.g. Discuss Monday website launch and ask if he needs help with payment gateway..."></textarea>
            </div>
            <button class="btn btn-primary" style="width:100%" id="cntSaveBtn" onclick="saveContact()">+ Save Contact</button>
          </div>
        </div>
      </section>

      <!-- SCHEDULES -->
      <section class="view" id="view-schedules">
        <div class="card mb">
          <div class="card-head">
            <div>
              <h3 class="card-title">Create Scheduled Call</h3>
              <p class="card-sub">Cloudflare wakes up every 5 minutes and automatically calls any due schedule (zero redeploy needed)</p>
            </div>
            <span class="badge b-cyan" id="schedTzBadge">Timezone: Asia/Kolkata</span>
          </div>
          <div class="grid g-3">
            <div class="field">
              <label>Schedule Name</label>
              <input type="text" id="scName" placeholder="e.g. 8 PM Daily Check-In" />
            </div>
            <div class="field">
              <label>Time (24h in your timezone)</label>
              <input type="time" id="scTime" value="20:00" />
            </div>
            <div class="field">
              <label>Repeat</label>
              <select id="scRepeat" onchange="toggleSchedRepeat()">
                <option value="daily">Every day</option>
                <option value="weekdays">Weekdays (Mon-Fri)</option>
                <option value="weekends">Weekends (Sat-Sun)</option>
                <option value="custom">Custom days</option>
                <option value="once">One-time call</option>
              </select>
            </div>
          </div>
          <div class="field" id="scDaysWrap" style="display:none">
            <label>Select Days</label>
            <div class="day-pills" id="scDaysPills"></div>
          </div>
          <div class="field" id="scDateWrap" style="display:none">
            <label>Date</label>
            <input type="date" id="scDate" />
          </div>
          <div class="grid g-3">
            <div class="field">
              <label>Agenda Template</label>
              <select id="scAgenda"></select>
            </div>
            <div class="field">
              <label>Recipient Contact</label>
              <select id="scContact"></select>
            </div>
            <div class="field">
              <label>Custom Phone Override (optional)</label>
              <input type="text" id="scPhone" placeholder="Or leave blank for contact/default" />
            </div>
          </div>
          <div class="field">
            <label>Extra Context (optional)</label>
            <input type="text" id="scContext" placeholder="e.g. Ask about YouTube upload" />
          </div>
          <div class="row-between">
            <label class="switch"><input type="checkbox" id="scEnabled" checked /> Enabled immediately</label>
            <button class="btn btn-primary" onclick="createSchedule()">+ Save Schedule</button>
          </div>
        </div>

        <div class="card">
          <div class="card-head">
            <div>
              <h3 class="card-title">Configured Schedules</h3>
              <p class="card-sub">Pause, test-run, or delete any schedule anytime</p>
            </div>
          </div>
          <div id="schedList"></div>
        </div>
      </section>

      <!-- VOICE & AI -->
      <section class="view" id="view-voice">
        <div class="card mb">
          <div class="card-head">
            <div>
              <h3 class="card-title">AI Provider &amp; API Keys (Free &amp; Paid Models)</h3>
              <p class="card-sub">Switch between Google Gemini (free tier), Groq (free, ultra-fast), OpenRouter (free models), Claude, OpenAI, or any OpenAI-compatible API — with optional automatic fallback.</p>
            </div>
            <span class="badge b-green" id="aiActiveBadge">Active: —</span>
          </div>

          <div class="day-pills mb" id="aiProviderPills"></div>

          <div class="grid g-2">
            <div class="field">
              <label>Primary AI Provider (used on live calls &amp; summaries)</label>
              <select id="vsProvider" onchange="onAiProviderChange()">
                <option value="gemini">Google Gemini (FREE tier — recommended)</option>
                <option value="groq">Groq (FREE tier — ultra-fast Llama)</option>
                <option value="openrouter">OpenRouter (FREE :free models)</option>
                <option value="anthropic">Anthropic Claude (Paid API credit)</option>
                <option value="openai">OpenAI (Paid API credit)</option>
                <option value="custom">Custom OpenAI-Compatible API</option>
              </select>
            </div>
            <div class="field">
              <label>Fallback Provider (auto-switches if primary fails / out of credit)</label>
              <select id="vsFallbackProvider">
                <option value="">None (no fallback)</option>
                <option value="gemini">Google Gemini</option>
                <option value="groq">Groq</option>
                <option value="openrouter">OpenRouter</option>
                <option value="anthropic">Anthropic Claude</option>
                <option value="openai">OpenAI</option>
                <option value="custom">Custom OpenAI-Compatible</option>
              </select>
            </div>
          </div>

          <div id="aiSelectedBox" style="background:#0f1624;border:1px solid var(--border);border-radius:12px;padding:14px;margin-top:4px">
            <div class="row-between mb">
              <strong id="aiBoxTitle">Provider Settings</strong>
              <span style="font-size:12px" id="aiKeyLink"></span>
            </div>
            <div class="grid g-2">
              <div class="field">
                <label>API Key <span style="color:var(--dim);font-weight:400" id="aiKeySourceHint"></span></label>
                <input type="password" id="aiKeyInput" placeholder="Paste API key (•••• keeps saved, __CLEAR__ removes)" autocomplete="off" />
              </div>
              <div class="field">
                <label>Model ID</label>
                <div class="row">
                  <input type="text" id="aiModelInput" class="grow" placeholder="e.g. gemini-3.8-flash" />
                  <button class="btn btn-sm" type="button" onclick="loadProviderModels()">Load Models</button>
                </div>
              </div>
            </div>
            <div class="field" id="aiLoadedModelsWrap" style="display:none">
              <label>Available Models (click to select)</label>
              <select id="aiLoadedModels" onchange="if(this.value)document.getElementById('aiModelInput').value=this.value;"></select>
            </div>
            <div class="field" id="aiCustomBaseWrap" style="display:none">
              <label>Custom OpenAI-Compatible Base URL</label>
              <input type="url" id="vsCustomBaseUrl" placeholder="e.g. https://api.cerebras.ai/v1 or https://api.deepseek.com/v1" />
            </div>
            <div class="row-between mt">
              <span style="font-size:11.5px;color:var(--dim)">API keys are saved in encrypted KV (admin-only), masked on reload, and never exported in backups.</span>
              <div class="row">
                <button class="btn btn-sm" type="button" onclick="testActiveAi()">Test Selected AI</button>
                <button class="btn btn-primary btn-sm" type="button" onclick="saveAiProviderAndKey()">Save Provider &amp; Key</button>
              </div>
            </div>
            <div id="aiTestResultTop" style="margin-top:10px;font-size:12.5px"></div>
          </div>
        </div>

        <div class="grid g-2">
          <div class="card">
            <h3 class="card-title mb">Voice &amp; Speech Recognition</h3>
            <div class="field">
              <label>TTS Voice Preset</label>
              <select id="vsVoicePreset" onchange="applyVoicePreset()">
                <option value="">-- Choose preset or edit below --</option>
                <option value="Polly.Kajal-Neural|hi-IN">Polly.Kajal-Neural (Hindi + Indian EN — Best Hinglish)</option>
                <option value="Polly.Aditi|hi-IN">Polly.Aditi (Hindi + Indian EN — Reliable Fallback)</option>
                <option value="Polly.Raveena|en-IN">Polly.Raveena (Indian English)</option>
                <option value="Polly.Matthew-Neural|en-US">Polly.Matthew-Neural (US English Male)</option>
                <option value="Polly.Joanna-Neural|en-US">Polly.Joanna-Neural (US English Female)</option>
                <option value="Polly.Brian-Neural|en-GB">Polly.Brian-Neural (British English Male)</option>
              </select>
            </div>
            <div class="grid g-2">
              <div class="field">
                <label>TTS Voice Name</label>
                <input type="text" id="vsVoice" />
              </div>
              <div class="field">
                <label>TTS Language</label>
                <input type="text" id="vsLang" placeholder="hi-IN" />
              </div>
            </div>
            <div class="grid g-2">
              <div class="field">
                <label>STT Speech Model</label>
                <input type="text" id="vsSttModel" placeholder="deepgram_nova-3 (blank = Twilio default)" />
              </div>
              <div class="field">
                <label>STT Language</label>
                <input type="text" id="vsSttLang" placeholder="multi" />
              </div>
            </div>
            <div class="grid g-2">
              <div class="field">
                <label>End-of-Speech Pause (sec)</label>
                <input type="text" id="vsSpeechTimeout" placeholder="1" />
              </div>
              <div class="field">
                <label>Silence Hangup Timeout (sec)</label>
                <input type="number" id="vsListenTimeout" min="3" max="25" />
              </div>
            </div>
          </div>

          <div class="card">
            <h3 class="card-title mb">AI Brain &amp; Behavior</h3>
            <div class="grid g-2">
              <div class="field">
                <label>Claude Model (legacy / Anthropic)</label>
                <input type="text" id="vsModel" placeholder="claude-sonnet-5-5" />
              </div>
              <div class="field">
                <label>Reasoning Effort (Anthropic)</label>
                <select id="vsEffort">
                  <option value="low">low (Fastest for phone)</option>
                  <option value="medium">medium (Balanced)</option>
                  <option value="high">high (Deepest)</option>
                </select>
              </div>
            </div>
            <div class="grid g-2">
              <div class="field">
                <label>Max Tokens</label>
                <input type="number" id="vsMaxTokens" min="128" max="4096" />
              </div>
              <div class="field">
                <label>Claude Timeout (ms)</label>
                <input type="number" id="vsTimeoutMs" min="3000" max="14000" />
              </div>
            </div>
            <div class="grid g-2">
              <div class="field">
                <label>Assistant Name</label>
                <input type="text" id="vsName" placeholder="Claude" />
              </div>
              <div class="field">
                <label>Timezone</label>
                <input type="text" id="vsTimezone" placeholder="Asia/Kolkata" />
              </div>
            </div>
            <div class="field">
              <label>Default Target Phone</label>
              <input type="text" id="vsPhone" placeholder="+919876543210" />
            </div>
            <div class="field">
              <label>Worker Public URL (auto-detected for cron calls)</label>
              <input type="text" id="vsWorkerUrl" placeholder="https://claude-calls-you.kadiyanjatin28.workers.dev" />
            </div>
          </div>
        </div>

        <div class="grid g-2 mt">
          <div class="card">
            <h3 class="card-title mb">Persona &amp; Language Rules</h3>
            <div class="grid g-2">
              <div class="field">
                <label>Persona Preset</label>
                <select id="vsPersonaPreset">
                  <option value="assistant">Personal Assistant</option>
                  <option value="coach">Accountability Coach</option>
                  <option value="content">Content Strategist (YT/IG)</option>
                  <option value="interview">Mock Interviewer</option>
                  <option value="founder">Executive Chief-of-Staff</option>
                  <option value="friend">Friendly Companion</option>
                </select>
              </div>
              <div class="field">
                <label>Language Mode</label>
                <select id="vsLangMode">
                  <option value="hinglish">Hinglish (Auto-follow)</option>
                  <option value="hindi">Hindi only</option>
                  <option value="english">English only</option>
                  <option value="custom">Custom rule</option>
                </select>
              </div>
            </div>
            <div class="field">
              <label>Custom Language Rule (when mode = custom)</label>
              <input type="text" id="vsCustomLang" placeholder="e.g. Speak casual Mumbaiya Hinglish" />
            </div>
            <div class="field">
              <label>Global Persona Instructions (optional override)</label>
              <textarea id="vsPersonaText" placeholder="Leave blank to use selected preset"></textarea>
            </div>
          </div>

          <div class="card">
            <h3 class="card-title mb">Call Scripts, Barge-In &amp; Memory</h3>
            <div class="field">
              <label>Opening Greeting Instruction</label>
              <input type="text" id="vsGreeting" />
            </div>
            <div class="field">
              <label>Silence Hangup Message</label>
              <input type="text" id="vsSilenceMsg" />
            </div>
            <div class="field">
              <label>Connection Error Message</label>
              <input type="text" id="vsErrorMsg" />
            </div>
            <div class="field">
              <label>Empty Heard Fallback</label>
              <input type="text" id="vsEmptyMsg" />
            </div>
            <div class="grid g-3">
              <div class="field">
                <label>TTS words/sec</label>
                <input type="number" step="0.1" id="vsTtsWps" />
              </div>
              <div class="field">
                <label>Caller words/sec</label>
                <input type="number" step="0.1" id="vsCallerWps" />
              </div>
              <div class="field">
                <label>Pipeline sec</label>
                <input type="number" step="0.1" id="vsPipeSec" />
              </div>
            </div>
            <div class="row" style="gap:18px;margin-top:6px">
              <label class="switch"><input type="checkbox" id="vsBargeIn" /> Interruption detection</label>
              <label class="switch"><input type="checkbox" id="vsAutoSum" /> Auto-summarize calls</label>
              <label class="switch"><input type="checkbox" id="vsAutoMem" /> Auto-save memories</label>
              <label class="switch"><input type="checkbox" id="vsInjectMem" /> Recall memories on calls</label>
              <label class="switch"><input type="checkbox" id="vsInjectCtx" /> Inject live context</label>
              <label class="switch"><input type="checkbox" id="vsInjectYt" /> Inject YouTube stats</label>
            </div>
          </div>
        </div>

        <div class="row-between mt">
          <div class="row">
            <span class="badge b-muted">History TTL: <input type="number" id="vsHistTtl" style="width:82px;padding:3px 6px;margin-left:4px" />s</span>
            <span class="badge b-muted">Log Retention: <input type="number" id="vsRetDays" style="width:62px;padding:3px 6px;margin-left:4px" />d</span>
          </div>
          <div class="row">
            <button class="btn" onclick="testClaudeApi()">Test Active AI</button>
            <button class="btn btn-primary" onclick="saveVoiceSettings()">Save Voice &amp; AI Settings</button>
          </div>
        </div>
        <div id="claudeTestResult" style="margin-top:12px;font-size:12.5px"></div>
      </section>

      <!-- HISTORY -->
      <section class="view" id="view-history">
        <div class="card mb">
          <div class="row-between">
            <div class="row grow">
              <input type="text" id="histSearch" placeholder="Search transcripts, agendas, sources..." oninput="renderHistory()" style="max-width:340px" />
              <select id="histStatus" onchange="renderHistory()" style="max-width:170px">
                <option value="">All statuses</option>
                <option value="completed">completed</option>
                <option value="in-progress">in-progress</option>
                <option value="initiated">initiated</option>
                <option value="failed">failed</option>
                <option value="no-answer">no-answer</option>
                <option value="busy">busy</option>
              </select>
            </div>
            <button class="btn btn-sm" onclick="exportCallsJson()">Export JSON</button>
          </div>
        </div>
        <div id="histList"></div>
      </section>

      <!-- MEMORY DB -->
      <section class="view" id="view-memories">
        <div class="grid g-main-side">
          <div class="card">
            <div class="card-head">
              <div>
                <h3 class="card-title">Long-Term Memory Database</h3>
                <p class="card-sub">Facts, tasks, budgets, reminders &amp; details remembered across calls (auto-extracted after each call + recalled on future calls)</p>
              </div>
              <span class="badge b-blue" id="memTotalBadge">0 saved</span>
            </div>
            <div class="row mb">
              <input type="text" id="memSearch" placeholder="Search key, value, contact..." oninput="renderMemories()" style="max-width:260px" />
              <select id="memCatFilter" onchange="renderMemories()" style="max-width:160px">
                <option value="">All categories</option>
                <option value="fact">fact</option>
                <option value="preference">preference</option>
                <option value="task">task</option>
                <option value="reminder">reminder</option>
                <option value="finance">finance</option>
                <option value="contact">contact</option>
                <option value="idea">idea</option>
                <option value="note">note</option>
              </select>
            </div>
            <div id="memoriesList"></div>
          </div>

          <div class="card">
            <h3 class="card-title mb" id="memFormTitle">Save Memory Manually</h3>
            <div class="field">
              <label>Scope (Owner or Specific Contact)</label>
              <select id="memContact"></select>
            </div>
            <div class="field">
              <label>Category</label>
              <select id="memCategory">
                <option value="fact">fact</option>
                <option value="finance">finance</option>
                <option value="task">task</option>
                <option value="reminder">reminder</option>
                <option value="preference">preference</option>
                <option value="contact">contact</option>
                <option value="idea">idea</option>
                <option value="note">note</option>
              </select>
            </div>
            <div class="field">
              <label>Memory Key (short label)</label>
              <input type="text" id="memKey" placeholder="e.g. rahul_website_budget" />
            </div>
            <div class="field">
              <label>Value / Detail to Remember</label>
              <textarea id="memValue" placeholder="e.g. ₹25,000 approved for website redesign, deadline 5 Jan"></textarea>
            </div>
            <button class="btn btn-primary" style="width:100%" onclick="saveMemoryItem()">+ Save to Memory DB</button>
            <div class="divider"></div>
            <div class="card-sub">Avoid storing passwords/OTPs/card numbers in Memory DB — especially when using a free AI tier.</div>
          </div>
        </div>
      </section>

      <!-- ECOSYSTEM -->
      <section class="view" id="view-ecosystem">
        <div class="grid g-2">
          <!-- n8n -->
          <div class="card eco-card">
            <div class="eco-head">
              <div class="eco-title"><div class="eco-ico" style="background:rgba(234,75,113,.15);color:#fb7185">n8n</div><div>n8n Automation Hub<div class="card-sub">Two-way webhooks + workflow template</div></div></div>
              <label class="switch"><input type="checkbox" id="n8nEnabled" /></label>
            </div>
            <div class="field">
              <label>Outbound Webhook URL (receives call events &amp; summaries)</label>
              <input type="url" id="n8nUrl" placeholder="https://your-n8n.com/webhook/claude-calls" />
            </div>
            <div class="grid g-2">
              <div class="field">
                <label>Signing Secret (HMAC SHA-256)</label>
                <input type="password" id="n8nSecret" placeholder="Optional webhook secret" />
              </div>
              <div class="field">
                <label>Custom Auth Header Name</label>
                <input type="text" id="n8nAuthName" placeholder="e.g. X-N8N-Key" />
              </div>
            </div>
            <div class="field">
              <label>Custom Auth Header Value</label>
              <input type="password" id="n8nAuthVal" placeholder="Header secret value" />
            </div>
            <div class="field">
              <label>Events to Send</label>
              <div class="day-pills" id="n8nEvents"></div>
            </div>
            <div class="row-between">
              <span style="font-size:11.5px;color:var(--muted)" id="n8nStatus">Not fired yet</span>
              <div class="row">
                <button class="btn btn-sm" onclick="copyN8nWorkflow()">Copy n8n JSON</button>
                <button class="btn btn-sm" onclick="testIntegration('n8n')">Test Ping</button>
              </div>
            </div>
          </div>

          <!-- Telegram -->
          <div class="card eco-card">
            <div class="eco-head">
              <div class="eco-title"><div class="eco-ico" style="background:rgba(14,165,233,.15);color:#38bdf8">TG</div><div>Telegram Bot<div class="card-sub">Message bot to call you + instant summaries</div></div></div>
              <label class="switch"><input type="checkbox" id="tgEnabled" /></label>
            </div>
            <div class="field">
              <label>Bot Token (from @BotFather)</label>
              <input type="password" id="tgToken" placeholder="123456:ABC-DEF..." />
            </div>
            <div class="grid g-2">
              <div class="field">
                <label>Your Chat ID (required for security)</label>
                <input type="text" id="tgChatId" placeholder="e.g. 987654321" />
              </div>
              <div class="field">
                <label>Extra Allowed Chat IDs (optional)</label>
                <input type="text" id="tgAllowedIds" placeholder="comma-separated" />
              </div>
            </div>
            <div class="row" style="gap:16px">
              <label class="switch"><input type="checkbox" id="tgCallAny" /> Call me on any message</label>
              <label class="switch"><input type="checkbox" id="tgSendSummary" /> Send summary</label>
              <label class="switch"><input type="checkbox" id="tgSendFail" /> Failure alerts</label>
            </div>
            <div class="row-between">
              <span style="font-size:11.5px;color:var(--muted)" id="tgStatus">Not configured</span>
              <div class="row">
                <button class="btn btn-sm" onclick="testIntegration('telegram')">Send Test</button>
                <button class="btn btn-primary btn-sm" onclick="registerTelegramWebhook()">Register Bot Webhook</button>
                <button class="btn btn-danger btn-sm" onclick="removeTelegramWebhook()">Unlink</button>
              </div>
            </div>
            <div style="font-size:11.5px;color:var(--dim);line-height:1.5;border-top:1px solid var(--border);padding-top:9px">
              Commands: <code>/menu</code> · <code>/call</code> · <code>/callto</code> · <code>/callwith</code> · <code>/ask</code> · <code>/remember</code> · <code>/forget</code> · <code>/schedule</code> · <code>/addcontact</code> · <code>/useagenda</code> · <code>/context</code> · <code>/history</code> · <code>/youtube</code> · <code>/provider</code> · <code>/voice</code><br />
              Click <strong>Register Bot Webhook</strong> once after updates to refresh Telegram's button &amp; command menu.
            </div>
          </div>

          <!-- WhatsApp -->
          <div class="card eco-card">
            <div class="eco-head">
              <div class="eco-title"><div class="eco-ico" style="background:rgba(16,185,129,.15);color:#34d399">WA</div><div>WhatsApp<div class="card-sub">Twilio, Meta Cloud API, or n8n Relay</div></div></div>
              <label class="switch"><input type="checkbox" id="waEnabled" /></label>
            </div>
            <div class="field">
              <label>Provider</label>
              <select id="waProvider" onchange="toggleWaFields()">
                <option value="twilio">Twilio WhatsApp (uses existing Twilio creds)</option>
                <option value="meta">Meta WhatsApp Cloud API</option>
                <option value="n8n">n8n Webhook Relay</option>
              </select>
            </div>
            <div class="field">
              <label>Recipient WhatsApp Number</label>
              <input type="text" id="waTo" placeholder="+919876543210" />
            </div>
            <div id="waTwilioWrap" class="field">
              <label>Twilio WhatsApp From</label>
              <input type="text" id="waTwilioFrom" placeholder="whatsapp:+14155238886" />
            </div>
            <div id="waMetaWrap" style="display:none">
              <div class="field"><label>Meta Phone Number ID</label><input type="text" id="waMetaId" /></div>
              <div class="field"><label>Meta Access Token</label><input type="password" id="waMetaToken" /></div>
            </div>
            <div id="waN8nWrap" style="display:none" class="field">
              <label>WhatsApp n8n Webhook URL</label>
              <input type="url" id="waN8nUrl" placeholder="https://your-n8n.com/webhook/send-whatsapp" />
            </div>
            <div class="row-between">
              <label class="switch"><input type="checkbox" id="waSendSummary" /> Send summary</label>
              <button class="btn btn-sm" onclick="testIntegration('whatsapp')">Send Test</button>
            </div>
            <div style="font-size:11.5px;color:var(--muted)" id="waStatus"></div>
          </div>

          <!-- YouTube -->
          <div class="card eco-card">
            <div class="eco-head">
              <div class="eco-title"><div class="eco-ico" style="background:rgba(244,63,94,.16);color:#fb7185">YT</div><div>YouTube Dashboard<div class="card-sub">Live channel stats &amp; recent videos in calls</div></div></div>
              <label class="switch"><input type="checkbox" id="ytEnabled" /></label>
            </div>
            <div class="grid g-2">
              <div class="field">
                <label>Channel Handle</label>
                <input type="text" id="ytHandle" placeholder="@yourhandle" />
              </div>
              <div class="field">
                <label>Channel ID (optional)</label>
                <input type="text" id="ytChannelId" placeholder="UC..." />
              </div>
            </div>
            <div class="field">
              <label>YouTube Data API v3 Key</label>
              <input type="password" id="ytApiKey" placeholder="AIza..." />
            </div>
            <div class="field">
              <label>Optional n8n Webhook Relay URL</label>
              <input type="url" id="ytN8nUrl" placeholder="For YouTube analytics automations" />
            </div>
            <div class="row-between">
              <label class="switch"><input type="checkbox" id="ytIncludeCtx" /> Feed stats into calls</label>
              <button class="btn btn-sm" onclick="syncYouTube()">Sync Stats</button>
            </div>
            <div style="font-size:11.5px;color:var(--muted)" id="ytStatus"></div>
          </div>

          <!-- Instagram -->
          <div class="card eco-card">
            <div class="eco-head">
              <div class="eco-title"><div class="eco-ico" style="background:rgba(217,70,239,.16);color:#e879f9">IG</div><div>Instagram Dashboard<div class="card-sub">Connect via n8n/Meta webhook &amp; call briefings</div></div></div>
              <label class="switch"><input type="checkbox" id="igEnabled" /></label>
            </div>
            <div class="field">
              <label>Instagram Handle</label>
              <input type="text" id="igHandle" placeholder="@yourhandle" />
            </div>
            <div class="field">
              <label>n8n Webhook URL (DMs / Reels / Comments relay)</label>
              <input type="url" id="igN8nUrl" placeholder="https://your-n8n.com/webhook/instagram" />
            </div>
            <div class="field">
              <label>Account Notes / Current Content Focus (fed into calls)</label>
              <textarea id="igNotes" placeholder="e.g. 3 reels scheduled this week, watch comments asking for the automation link..."></textarea>
            </div>
            <div class="row-between">
              <label class="switch"><input type="checkbox" id="igIncludeCtx" /> Feed notes into calls</label>
              <button class="btn btn-sm" onclick="testIntegration('instagram')">Test Relay</button>
            </div>
          </div>

          <!-- Save Ecosystem -->
          <div class="card eco-card" style="justify-content:center">
            <h3 class="card-title">Save All Ecosystem Settings</h3>
            <p class="card-sub">Secrets already saved remain untouched when fields show <code>••••</code>. Enter <code>__CLEAR__</code> in a secret field if you want to remove it.</p>
            <div class="divider"></div>
            <button class="btn btn-primary" onclick="saveEcosystem()">Save Ecosystem Hub</button>
            <p class="card-sub">Tip: To connect Instagram/YouTube/Notion/Google Calendar without complex OAuth inside the Worker, use <strong>n8n</strong> to push updates into <code>POST /api/context</code>.</p>
          </div>
        </div>

        <div class="card mt">
          <div class="card-head">
            <div>
              <h3 class="card-title">Custom Webhooks (Notion, Sheets, Slack, Discord, Zapier, Make)</h3>
              <p class="card-sub">Add unlimited outbound endpoints triggered on call lifecycle events</p>
            </div>
            <button class="btn btn-primary btn-sm" onclick="addCustomWebhook()">+ Add Webhook</button>
          </div>
          <div id="customWebhooksList"></div>
        </div>
      </section>

      <!-- LIVE CONTEXT -->
      <section class="view" id="view-context">
        <div class="grid g-main-side">
          <div class="card">
            <div class="card-head">
              <div>
                <h3 class="card-title">Live Ecosystem Context Items</h3>
                <p class="card-sub">Enabled items are automatically read by Claude as background knowledge during calls</p>
              </div>
              <button class="btn btn-danger btn-sm" onclick="clearUnpinnedContext()">Clear Unpinned</button>
            </div>
            <div id="ctxList"></div>
          </div>

          <div class="card">
            <h3 class="card-title mb">Add Context Note</h3>
            <div class="field">
              <label>Source App</label>
              <select id="ctxSource">
                <option value="manual">manual</option>
                <option value="n8n">n8n</option>
                <option value="instagram">instagram</option>
                <option value="youtube">youtube</option>
                <option value="whatsapp">whatsapp</option>
                <option value="telegram">telegram</option>
                <option value="custom">custom</option>
              </select>
            </div>
            <div class="field">
              <label>Title</label>
              <input type="text" id="ctxTitle" placeholder="e.g. Pending Instagram DMs" />
            </div>
            <div class="field">
              <label>Content</label>
              <textarea id="ctxContent" placeholder="e.g. 5 people asked for the AI calling tutorial link today."></textarea>
            </div>
            <div class="row-between mb">
              <label class="switch"><input type="checkbox" id="ctxPinned" /> Pin item</label>
              <button class="btn btn-primary" onclick="addContextItem()">+ Push Context</button>
            </div>
            <div class="divider"></div>
            <label style="font-size:12px;color:var(--muted);font-weight:600;display:block;margin-bottom:6px">Push from n8n / Telegram / Instagram via API:</label>
            <div class="codebox" id="ctxCurl"></div>
          </div>
        </div>
      </section>

      <!-- USERS & ROLES -->
      <section class="view" id="view-users">
        <div class="grid g-main-side">
          <div class="card">
            <div class="card-head">
              <div>
                <h3 class="card-title">Dashboard Users</h3>
                <p class="card-sub">Manage team accounts, roles, passwords, and instant revocation</p>
              </div>
            </div>
            <div id="usersList"></div>
          </div>

          <div class="card">
            <h3 class="card-title mb">Add New User</h3>
            <div class="field">
              <label>Full Name</label>
              <input type="text" id="usrName" placeholder="e.g. Rahul Sharma" />
            </div>
            <div class="field">
              <label>Email Address</label>
              <input type="text" id="usrEmail" placeholder="rahul@example.com" />
            </div>
            <div class="field">
              <label>Password (min 8 characters)</label>
              <input type="password" id="usrPassword" placeholder="Strong password" />
            </div>
            <div class="field">
              <label>Role</label>
              <select id="usrRole">
                <option value="editor">editor — Calls, agendas, schedules, context</option>
                <option value="viewer">viewer — Read-only overview &amp; history</option>
                <option value="admin">admin — Full access including users &amp; keys</option>
              </select>
            </div>
            <button class="btn btn-primary" style="width:100%" onclick="createUser()">+ Add User</button>
            <div class="divider"></div>
            <div style="font-size:12px;color:var(--muted);line-height:1.6">
              <div><span class="badge b-blue">admin</span> Full control, users, API keys, backups, integrations</div>
              <div style="margin-top:6px"><span class="badge b-green">editor</span> Trigger calls, manage agendas/schedules/context</div>
              <div style="margin-top:6px"><span class="badge b-muted">viewer</span> Read-only access to metrics, transcripts &amp; YT stats</div>
            </div>
          </div>
        </div>
      </section>

      <!-- SETTINGS & BRANDING -->
      <section class="view" id="view-settings">
        <div class="grid g-main-side">
          <div class="card">
            <div class="card-head">
              <div>
                <h3 class="card-title">Branding &amp; Logo</h3>
                <p class="card-sub">Customize the sidebar, login page, and browser tab title instantly</p>
              </div>
            </div>
            <div class="grid g-2">
              <div class="field">
                <label>Brand / App Name</label>
                <input type="text" id="setBrandName" placeholder="e.g. Luxefer Calls" oninput="updateBrandPreview()" />
              </div>
              <div class="field">
                <label>Logo Monogram (1–4 chars)</label>
                <input type="text" id="setBrandLogoText" maxlength="4" placeholder="e.g. LX" oninput="updateBrandPreview()" />
              </div>
            </div>
            <div class="field">
              <label>Subtitle / Tagline</label>
              <input type="text" id="setBrandSub" placeholder="e.g. AI Calling Command Center" oninput="updateBrandPreview()" />
            </div>
            <div class="field">
              <label>Logo Image URL (optional — overrides monogram)</label>
              <input type="url" id="setBrandLogoUrl" placeholder="https://example.com/logo.png" oninput="updateBrandPreview()" />
            </div>
            <div class="grid g-2">
              <div class="field">
                <label>Logo Gradient Start</label>
                <input type="color" id="setBrandC1" value="#6366f1" oninput="updateBrandPreview()" style="height:40px;padding:4px" />
              </div>
              <div class="field">
                <label>Logo Gradient End</label>
                <input type="color" id="setBrandC2" value="#10b981" oninput="updateBrandPreview()" style="height:40px;padding:4px" />
              </div>
            </div>
            <div class="field">
              <label>Quick Color Presets</label>
              <div class="day-pills">
                <button type="button" class="day-pill" onclick="applyBrandPreset('#6366f1','#10b981')">Indigo · Emerald</button>
                <button type="button" class="day-pill" onclick="applyBrandPreset('#d97706','#fbbf24')">Luxefer Gold</button>
                <button type="button" class="day-pill" onclick="applyBrandPreset('#0284c7','#06b6d4')">Ocean Cyan</button>
                <button type="button" class="day-pill" onclick="applyBrandPreset('#e11d48','#7c3aed')">Rose Violet</button>
              </div>
            </div>
            <div class="row-between mt">
              <button class="btn btn-sm" type="button" onclick="resetBrandDefaults()">Reset Default</button>
              <button class="btn btn-primary" type="button" onclick="saveBrandSettings()">Save Branding &amp; Settings</button>
            </div>
          </div>

          <div class="card">
            <h3 class="card-title mb">Live Preview</h3>
            <div style="background:#0e1421;border:1px solid var(--border);border-radius:14px;padding:22px;margin-bottom:16px">
              <div style="font-size:11px;color:var(--dim);text-transform:uppercase;letter-spacing:.08em;margin-bottom:12px">Sidebar &amp; Login Header</div>
              <div style="display:flex;align-items:center;gap:12px">
                <div class="logo" id="prevLogo" style="width:44px;height:44px;border-radius:12px;overflow:hidden;font-size:16px">CC</div>
                <div style="min-width:0">
                  <div style="font-weight:700;font-size:16px" id="prevName">Claude Calls You</div>
                  <div style="font-size:12.5px;color:var(--muted)" id="prevSub">Ecosystem Command Center</div>
                </div>
              </div>
            </div>
            <p class="card-sub">Changes apply immediately across the sidebar, login page, and browser tab title for all users (saved in Cloudflare KV — no redeploy needed).</p>
          </div>
        </div>
      </section>

      <!-- API & SECURITY -->
      <section class="view" id="view-api">
        <div class="grid g-2">
          <div class="card">
            <h3 class="card-title mb">Integration API Key</h3>
            <p class="card-sub mb">Use this rotatable key for n8n, Telegram bots, Zapier, and webhooks instead of sharing your master <code>CALL_TOKEN</code>.</p>
            <div class="field">
              <label>Current Integration Key (<code>X-API-Key</code>)</label>
              <div class="row">
                <input type="text" id="apiKeyVal" readonly class="grow" />
                <button class="btn btn-sm" onclick="copyText(document.getElementById('apiKeyVal').value)">Copy</button>
                <button class="btn btn-danger btn-sm" onclick="rotateApiKey()">Rotate</button>
              </div>
            </div>
            <div class="divider"></div>
            <h3 class="card-title mb">Config Backup</h3>
            <p class="card-sub mb">Export all agendas, schedules, voice settings, and non-secret configs as JSON.</p>
            <div class="row">
              <button class="btn btn-sm" onclick="exportBackup()">Export Backup JSON</button>
              <label class="btn btn-sm" style="margin:0;cursor:pointer">Import Backup JSON<input type="file" accept=".json" style="display:none" onchange="importBackup(event)" /></label>
            </div>
          </div>

          <div class="card">
            <h3 class="card-title mb">Ready-to-Use Endpoints</h3>
            <div class="field">
              <label>Trigger Call from n8n / External App (<code>POST</code>)</label>
              <div class="codebox" id="apiTriggerCurl"></div>
            </div>
            <div class="field">
              <label>Push Live Context (<code>POST</code>)</label>
              <div class="codebox" id="apiContextCurl"></div>
            </div>
            <div class="field">
              <label>Fetch Recent Calls (<code>GET</code>)</label>
              <div class="codebox" id="apiCallsCurl"></div>
            </div>
          </div>
        </div>
      </section>
    </div>
  </main>
</div>

<div class="toast" id="toast"></div>

<div class="modal-bg" id="modalBg" onclick="if(event.target===this)closeModal()">
  <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="modalTitle">
    <div class="modal-head">
      <h3 class="modal-title" id="modalTitle">Confirm</h3>
      <button type="button" class="modal-close" onclick="closeModal()" aria-label="Close">&times;</button>
    </div>
    <p class="modal-msg" id="modalMsg" style="display:none"></p>
    <div id="modalBody"></div>
    <div class="modal-err" id="modalErr"></div>
    <div class="modal-foot">
      <button type="button" class="btn btn-sm" id="modalCancelBtn" onclick="closeModal()">Cancel</button>
      <button type="button" class="btn btn-sm btn-primary" id="modalOkBtn">Confirm</button>
    </div>
  </div>
</div>

<script>
var STATE = {
  settings: null,
  agendas: [],
  schedules: [],
  integrations: null,
  calls: [],
  context: [],
  contacts: [],
  memories: [],
  editingContactId: null,
  selectedContactIds: [],
  aiKeys: null,
  users: [],
  currentUser: null,
  youtubeSnapshot: null,
  selectedAgendaId: null,
  schedDays: [1,2,3,4,5],
  workerOrigin: location.origin
};

var VIEW_META = {
  overview: ['Overview', 'Monitor calls, switch agendas, and control your ecosystem'],
  agendas: ['Agendas & Checklists', 'Create multiple reusable call scripts and checklists'],
  contacts: ['Contacts Directory', 'Save multiple phone numbers with personalized AI context & batch calling'],
  schedules: ['Call Scheduler', 'Timezone-aware recurring and one-time automatic calls'],
  voice: ['Voice, Language & AI', 'Live tuning for TTS, Deepgram STT, Claude model, and persona'],
  history: ['Call History & Transcripts', 'Review conversations, agenda progress, and AI summaries'],
  memories: ['Memory DB', 'Long-term facts, budgets, tasks & details remembered across calls'],
  ecosystem: ['Ecosystem Hub', 'Connect n8n, Telegram, WhatsApp, YouTube, Instagram & webhooks'],
  context: ['Live Context Feed', 'Dynamic notes injected straight into Claude during calls'],
  users: ['Users & Roles', 'Add accounts, assign permissions, and manage access'],
  api: ['API & Security', 'Integration keys, cURL snippets, and full config backups'],
  settings: ['Settings', 'Customize your logo, brand name, colors, and dashboard appearance']
};

var ALL_EVENTS = ['call.started','call.completed','call.summary','call.action','call.failed','test.ping'];
var DAY_NAMES = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
    .replace(/"/g,'&quot;').replace(/'/g,'&#39;');
}

function toast(msg, kind) {
  var t = document.getElementById('toast');
  t.textContent = msg;
  t.className = 'toast show ' + (kind || 'ok');
  clearTimeout(toast._tm);
  toast._tm = setTimeout(function(){ t.className = 'toast'; }, 3600);
}

function copyText(txt) {
  navigator.clipboard.writeText(txt).then(function(){ toast('Copied to clipboard'); }).catch(function(){ toast('Copy failed', 'err'); });
}

var _modalOnOk = null;
function openModal(opts) {
  document.getElementById('modalTitle').textContent = opts.title || 'Confirm';
  var msgEl = document.getElementById('modalMsg');
  if (opts.message) { msgEl.textContent = opts.message; msgEl.style.display = 'block'; }
  else { msgEl.textContent = ''; msgEl.style.display = 'none'; }
  document.getElementById('modalBody').innerHTML = opts.bodyHtml || '';
  document.getElementById('modalErr').textContent = '';
  var okBtn = document.getElementById('modalOkBtn');
  okBtn.textContent = opts.okText || 'Confirm';
  okBtn.className = 'btn btn-sm ' + (opts.danger ? 'btn-danger' : 'btn-primary');
  document.getElementById('modalCancelBtn').style.display = opts.hideCancel ? 'none' : 'inline-flex';
  _modalOnOk = opts.onConfirm || null;
  okBtn.onclick = function() {
    if (!_modalOnOk) return closeModal();
    var res = _modalOnOk();
    if (res !== false) closeModal();
  };
  document.getElementById('modalBg').classList.add('show');
  setTimeout(function(){
    var first = document.querySelector('#modalBody input, #modalBody select, #modalBody textarea');
    if (first) first.focus(); else okBtn.focus();
  }, 30);
}

function closeModal() {
  document.getElementById('modalBg').classList.remove('show');
  document.getElementById('modalBody').innerHTML = '';
  document.getElementById('modalErr').textContent = '';
  _modalOnOk = null;
}

function setModalError(msg) {
  document.getElementById('modalErr').textContent = msg || '';
}

function showConfirm(opts) {
  openModal({
    title: opts.title,
    message: opts.message,
    okText: opts.okText || 'Confirm',
    danger: Boolean(opts.danger),
    onConfirm: function() { opts.onConfirm(); }
  });
}

document.addEventListener('keydown', function(e) {
  var bg = document.getElementById('modalBg');
  if (!bg || !bg.classList.contains('show')) return;
  if (e.key === 'Escape') { closeModal(); }
  if (e.key === 'Enter' && e.target && e.target.tagName === 'INPUT') {
    e.preventDefault();
    document.getElementById('modalOkBtn').click();
  }
});

function toggleMenu(open) {
  document.getElementById('sidebar').classList.toggle('open', open);
  document.getElementById('overlay').classList.toggle('show', open);
}

function switchView(name) {
  document.querySelectorAll('.view').forEach(function(v){ v.classList.remove('active'); });
  document.querySelectorAll('.nav-btn').forEach(function(b){ b.classList.toggle('active', b.getAttribute('data-view') === name); });
  var target = document.getElementById('view-' + name);
  if (target) target.classList.add('active');
  var meta = VIEW_META[name] || [name, ''];
  document.getElementById('pageTitle').textContent = meta[0];
  document.getElementById('pageSub').textContent = meta[1];
  toggleMenu(false);
}

document.querySelectorAll('.nav-btn').forEach(function(btn){
  btn.addEventListener('click', function(){ switchView(btn.getAttribute('data-view')); });
});

async function api(path, opts) {
  opts = opts || {};
  var headers = Object.assign({'Content-Type':'application/json'}, opts.headers || {});
  var res = await fetch(path, Object.assign({}, opts, { headers: headers }));
  if (res.status === 401) { location.reload(); throw new Error('Session expired'); }
  var data = await res.json().catch(function(){ return {}; });
  if (!res.ok) throw new Error(data.error || ('HTTP ' + res.status));
  return data;
}

function fmtDate(iso) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('en-IN', {
      timeZone: (STATE.settings && STATE.settings.timezone) || 'Asia/Kolkata',
      month:'short', day:'numeric', hour:'2-digit', minute:'2-digit'
    });
  } catch(e) { return iso; }
}

function updateClock() {
  var tz = (STATE.settings && STATE.settings.timezone) || 'Asia/Kolkata';
  try {
    var s = new Date().toLocaleTimeString('en-IN', { timeZone: tz, hour:'2-digit', minute:'2-digit', second:'2-digit' });
    document.getElementById('clock').textContent = s + ' · ' + tz;
  } catch(e) {
    document.getElementById('clock').textContent = new Date().toLocaleTimeString();
  }
}
setInterval(updateClock, 1000);

async function refreshAll() {
  try {
    var boot = await api('/api/bootstrap');
    STATE.settings = boot.settings;
    STATE.agendas = boot.agendas;
    STATE.schedules = boot.schedules;
    STATE.integrations = boot.integrations;
    STATE.calls = boot.calls;
    STATE.context = boot.context;
    STATE.contacts = boot.contacts || [];
    STATE.memories = boot.memories || [];
    STATE.aiKeys = boot.aiKeys || null;
    STATE.users = boot.users || [];
    STATE.currentUser = boot.currentUser || null;
    STATE.youtubeSnapshot = boot.youtubeSnapshot;
    if (!STATE.selectedAgendaId || !STATE.agendas.some(function(a){ return a.id === STATE.selectedAgendaId; })) {
      STATE.selectedAgendaId = STATE.settings.activeAgendaId || (STATE.agendas[0] && STATE.agendas[0].id);
    }
    renderAll();
    updateClock();
  } catch(e) {
    toast('Failed to load dashboard: ' + e.message, 'err');
  }
}

function renderAll() {
  document.getElementById('navAgendaCount').textContent = STATE.agendas.length;
  document.getElementById('navContactCount').textContent = STATE.contacts.length;
  document.getElementById('navSchedCount').textContent = STATE.schedules.filter(function(s){ return s.enabled; }).length;
  document.getElementById('navCallCount').textContent = STATE.calls.length;
  document.getElementById('navMemCount').textContent = STATE.memories.length;
  document.getElementById('navCtxCount').textContent = STATE.context.filter(function(c){ return c.enabled; }).length;
  document.getElementById('navUserCount').textContent = STATE.users.length;
  document.getElementById('schedTzBadge').textContent = 'Timezone: ' + (STATE.settings.timezone || 'Asia/Kolkata');

  var me = STATE.currentUser;
  if (me) {
    document.getElementById('meName').textContent = me.name || 'User';
    document.getElementById('meEmail').textContent = me.email || '';
    document.getElementById('meRole').textContent = me.role || 'admin';
    var isAdm = me.role === 'admin';
    document.getElementById('navUsersBtn').style.display = isAdm ? 'flex' : 'none';
    document.getElementById('navApiBtn').style.display = isAdm ? 'flex' : 'none';
    document.getElementById('navSettingsBtn').style.display = isAdm ? 'flex' : 'none';
  }

  applyBrandingToChrome(STATE.settings);
  renderSettingsView();

  renderOverview();
  renderAgendaList();
  renderAgendaEditor();
  renderContacts();
  renderScheduleFormSelects();
  renderSchedules();
  renderVoiceSettings();
  renderHistory();
  renderMemories();
  renderEcosystem();
  renderContext();
  renderUsers();
  renderApi();
}

function renderOverview() {
  var total = STATE.calls.length;
  var completed = STATE.calls.filter(function(c){ return c.status === 'completed'; }).length;
  var durs = STATE.calls.map(function(c){ return c.durationSec || 0; }).filter(function(d){ return d > 0; });
  var avg = durs.length ? Math.round(durs.reduce(function(a,b){ return a+b; },0) / durs.length) : 0;
  var activeScheds = STATE.schedules.filter(function(s){ return s.enabled; });
  var ig = STATE.integrations;
  var ecoCount = [
    ig.n8n.enabled && ig.n8n.webhookUrl,
    ig.telegram.enabled && ig.telegram.hasBotToken,
    ig.whatsapp.enabled,
    ig.youtube.enabled,
    ig.instagram.enabled
  ].filter(Boolean).length + ig.webhooks.filter(function(w){ return w.enabled; }).length;

  document.getElementById('stTotalCalls').textContent = total;
  document.getElementById('stCompletedCalls').textContent = completed + ' completed';
  document.getElementById('stAvgDur').textContent = avg + 's';
  var pName = STATE.settings.aiProvider || 'anthropic';
  var pModel = pName === 'gemini' ? STATE.settings.geminiModel
    : pName === 'groq' ? STATE.settings.groqModel
    : pName === 'openrouter' ? STATE.settings.openrouterModel
    : pName === 'openai' ? STATE.settings.openaiModel
    : pName === 'custom' ? STATE.settings.customModel
    : STATE.settings.claudeModel;
  document.getElementById('stModelFoot').textContent = pName + ':' + (pModel || 'default') + ' · ' + STATE.settings.ttsVoice;
  document.getElementById('stSchedules').textContent = activeScheds.length;
  document.getElementById('stNextSched').textContent = activeScheds[0] ? (activeScheds[0].name + ' (' + activeScheds[0].time + ')') : 'No schedule enabled';
  document.getElementById('stEco').textContent = ecoCount;
  document.getElementById('stCtxFoot').textContent = STATE.context.filter(function(c){ return c.enabled; }).length + ' active context notes';

  var qcCnt = document.getElementById('qcContact');
  var prevQcCnt = qcCnt.value;
  qcCnt.innerHTML =
    '<option value="">Default (' + esc(STATE.settings.defaultTargetNumber || 'MY_PHONE_NUMBER') + ')</option>' +
    STATE.contacts.map(function(c){
      return '<option value="' + esc(c.id) + '">' + esc(c.name) + ' · ' + esc(c.phone) + (c.relationship ? ' (' + esc(c.relationship) + ')' : '') + '</option>';
    }).join('') +
    '<option value="__custom__">+ Custom phone number...</option>';
  if (prevQcCnt && Array.from(qcCnt.options).some(function(o){ return o.value === prevQcCnt; })) {
    qcCnt.value = prevQcCnt;
  }
  onQcContactChange();

  var qcSel = document.getElementById('qcAgenda');
  qcSel.innerHTML = STATE.agendas.map(function(a){
    return '<option value="' + esc(a.id) + '"' + (a.id === STATE.settings.activeAgendaId ? ' selected' : '') + '>' + esc(a.name) + (a.id === STATE.settings.activeAgendaId ? ' (Default)' : '') + '</option>';
  }).join('');
  var activeAg = STATE.agendas.find(function(a){ return a.id === STATE.settings.activeAgendaId; });
  document.getElementById('ovActiveBadge').textContent = activeAg ? activeAg.name : 'Default';

  var ecoRows = [
    ['n8n Automation', ig.n8n.enabled && ig.n8n.webhookUrl, ig.n8n.lastFiredAt ? 'Last: ' + fmtDate(ig.n8n.lastFiredAt) : 'Ready'],
    ['Telegram Bot', ig.telegram.enabled && ig.telegram.hasBotToken, ig.telegram.chatId || 'Not linked'],
    ['WhatsApp', ig.whatsapp.enabled, ig.whatsapp.provider.toUpperCase()],
    ['YouTube', ig.youtube.enabled, ig.youtube.channelHandle || ig.youtube.channelId || 'Not linked'],
    ['Instagram', ig.instagram.enabled, ig.instagram.handle || 'Not linked'],
    ['Custom Webhooks', ig.webhooks.some(function(w){ return w.enabled; }), ig.webhooks.filter(function(w){ return w.enabled; }).length + ' active']
  ];
  document.getElementById('ovEcoGrid').innerHTML = ecoRows.map(function(r){
    return '<div class="row-between" style="padding:8px 0;border-bottom:1px solid var(--border)">' +
      '<div class="row"><span class="dot ' + (r[1] ? 'green' : '') + '"></span><strong>' + esc(r[0]) + '</strong></div>' +
      '<span style="font-size:12px;color:var(--muted)">' + esc(r[2]) + '</span></div>';
  }).join('');

  var rec = STATE.calls.slice(0, 5);
  document.getElementById('ovRecentCalls').innerHTML = rec.length ? rec.map(function(c){
    var bCls = c.status === 'completed' ? 'b-green' : (c.status === 'failed' || c.status === 'busy' || c.status === 'no-answer' ? 'b-red' : 'b-blue');
    return '<div class="list-item" onclick="switchView(\\'history\\')">' +
      '<div class="grow"><strong>' + esc(c.agendaName || 'Call') + '</strong>' +
      '<div style="font-size:12px;color:var(--muted);margin-top:3px">' + esc(fmtDate(c.startedAt)) + ' · ' + esc(c.source) + ' · ' + (c.turnCount || 0) + ' turns</div>' +
      (c.summary ? '<div style="font-size:12px;color:#cbd5e1;margin-top:5px">' + esc(c.summary.summary.slice(0,120)) + '</div>' : '') +
      '</div><span class="badge ' + bCls + '">' + esc(c.status) + '</span></div>';
  }).join('') : '<div class="empty">No calls logged yet. Launch your first call above!</div>';

  var yt = STATE.youtubeSnapshot;
  if (!yt) {
    document.getElementById('ovYtBox').innerHTML = '<div class="empty">Connect YouTube API key in <strong>Ecosystem Hub</strong> to see live stats &amp; inject them into calls.</div>';
  } else {
    document.getElementById('ovYtBox').innerHTML =
      '<div style="font-weight:700;margin-bottom:8px">' + esc(yt.channelTitle) + '</div>' +
      '<div class="grid g-3 mb">' +
      '<div class="badge b-blue" style="justify-content:center;padding:8px">Subs: ' + esc(yt.subscribers ?? '—') + '</div>' +
      '<div class="badge b-green" style="justify-content:center;padding:8px">Views: ' + esc(yt.totalViews ?? '—') + '</div>' +
      '<div class="badge b-amber" style="justify-content:center;padding:8px">Videos: ' + esc(yt.videoCount ?? '—') + '</div>' +
      '</div>' +
      (yt.recentVideos || []).slice(0,3).map(function(v){
        return '<div style="padding:7px 0;border-bottom:1px solid var(--border);font-size:12.5px">' +
          '<a href="' + esc(v.url) + '" target="_blank">' + esc(v.title) + '</a>' +
          '<div style="color:var(--dim);font-size:11.5px">' + esc(v.views ?? '?') + ' views · ' + esc(v.comments ?? '?') + ' comments</div></div>';
      }).join('');
  }
}

function onQcContactChange() {
  var val = document.getElementById('qcContact').value;
  document.getElementById('qcCustomPhoneWrap').style.display = val === '__custom__' ? 'flex' : 'none';
  if (val && val !== '__custom__') {
    var c = STATE.contacts.find(function(x){ return x.id === val; });
    if (c) {
      document.getElementById('qcTargetInfo').textContent = 'Calling: ' + c.name + ' (' + c.phone + ')';
      if (c.defaultAgendaId) document.getElementById('qcAgenda').value = c.defaultAgendaId;
    }
  } else if (val === '__custom__') {
    document.getElementById('qcTargetInfo').textContent = 'One-off custom phone number';
  } else {
    document.getElementById('qcTargetInfo').textContent = 'Target: ' + (STATE.settings.defaultTargetNumber || 'MY_PHONE_NUMBER');
  }
}

async function launchQuickCall() {
  var btn = document.getElementById('qcBtn');
  var selVal = document.getElementById('qcContact').value;
  var customPhone = document.getElementById('qcCustomPhone').value.trim();
  if (selVal === '__custom__' && !customPhone) return toast('Enter a custom phone number', 'err');
  btn.disabled = true;
  btn.textContent = 'Calling...';
  try {
    var payload = {
      contactId: (selVal && selVal !== '__custom__') ? selVal : undefined,
      targetNumber: selVal === '__custom__' ? customPhone : undefined,
      agendaId: document.getElementById('qcAgenda').value,
      voice: document.getElementById('qcVoice').value || undefined,
      extraContext: document.getElementById('qcContext').value.trim() || undefined,
      source: 'dashboard'
    };
    var res = await api('/api/call', { method:'POST', body: JSON.stringify(payload) });
    toast('Calling ' + (res.contactName ? res.contactName + ' (' + res.toNumber + ')' : res.toNumber));
    setTimeout(refreshAll, 1500);
  } catch(e) {
    toast(e.message, 'err');
  } finally {
    btn.disabled = false;
    btn.innerHTML = '&#9742; Place Call Now';
  }
}

function quickCallFromBar() {
  switchView('overview');
  launchQuickCall();
}

/* ---------- AGENDAS ---------- */
function renderAgendaList() {
  var wrap = document.getElementById('agendaList');
  wrap.innerHTML = STATE.agendas.map(function(a){
    var isSel = a.id === STATE.selectedAgendaId;
    var isDef = a.id === STATE.settings.activeAgendaId;
    return '<div class="list-item ' + (isSel ? 'active' : '') + '" onclick="selectAgenda(\\'' + esc(a.id) + '\\')">' +
      '<div class="grow"><div style="font-weight:700">' + esc(a.name) + '</div>' +
      '<div style="font-size:11.5px;color:var(--muted);margin-top:2px">' + esc(a.mode === 'agenda' ? (a.items.length + ' items') : 'freeform') + '</div></div>' +
      (isDef ? '<span class="badge b-green">Default</span>' : '') +
      '</div>';
  }).join('');
}

function selectAgenda(id) {
  STATE.selectedAgendaId = id;
  renderAgendaList();
  renderAgendaEditor();
}

function renderAgendaEditor() {
  var ag = STATE.agendas.find(function(a){ return a.id === STATE.selectedAgendaId; }) || STATE.agendas[0];
  if (!ag) return;
  document.getElementById('agEditorTitle').textContent = ag.name;
  document.getElementById('agName').value = ag.name;
  document.getElementById('agMode').value = ag.mode;
  document.getElementById('agDesc').value = ag.description || '';
  document.getElementById('agPurpose').value = ag.purpose || '';
  document.getElementById('agVoice').value = ag.voiceOverride || '';
  document.getElementById('agLangMode').value = ag.languageModeOverride || '';
  document.getElementById('agPersona').value = ag.personaOverride || '';
  document.getElementById('agGreeting').value = ag.greetingOverride || '';
  var isDef = ag.id === STATE.settings.activeAgendaId;
  var defBtn = document.getElementById('agSetActiveBtn');
  defBtn.textContent = isDef ? 'Default ✓' : 'Set Default';
  defBtn.disabled = isDef;
  renderAgendaItems(ag.items || []);
  toggleAgendaMode();
}

function toggleAgendaMode() {
  var mode = document.getElementById('agMode').value;
  document.getElementById('agItemsBlock').style.display = mode === 'agenda' ? 'flex' : 'none';
}

function renderAgendaItems(items) {
  var wrap = document.getElementById('agItemsWrap');
  wrap.innerHTML = items.map(function(txt, i){
    return '<div class="agenda-row">' +
      '<span class="agenda-num">' + (i+1) + '</span>' +
      '<input type="text" class="grow ag-item-input" value="' + esc(txt) + '" placeholder="Ask about..." />' +
      '<button class="btn btn-sm btn-ghost" type="button" onclick="moveAgendaItem(' + i + ',-1)">&#8593;</button>' +
      '<button class="btn btn-sm btn-ghost" type="button" onclick="moveAgendaItem(' + i + ',1)">&#8595;</button>' +
      '<button class="btn btn-sm btn-danger" type="button" onclick="removeAgendaItem(' + i + ')">&#10005;</button>' +
      '</div>';
  }).join('') || '<div class="empty">No items yet. Click "+ Add Item".</div>';
}

function collectAgendaItems() {
  return Array.from(document.querySelectorAll('.ag-item-input')).map(function(el){ return el.value.trim(); }).filter(Boolean);
}

function addAgendaItem() {
  var arr = collectAgendaItems();
  arr.push('');
  renderAgendaItems(arr);
  var inputs = document.querySelectorAll('.ag-item-input');
  if (inputs.length) inputs[inputs.length - 1].focus();
}

function moveAgendaItem(idx, dir) {
  var arr = Array.from(document.querySelectorAll('.ag-item-input')).map(function(el){ return el.value; });
  var next = idx + dir;
  if (next < 0 || next >= arr.length) return;
  var tmp = arr[idx]; arr[idx] = arr[next]; arr[next] = tmp;
  renderAgendaItems(arr);
}

function removeAgendaItem(idx) {
  var arr = Array.from(document.querySelectorAll('.ag-item-input')).map(function(el){ return el.value; });
  arr.splice(idx, 1);
  renderAgendaItems(arr);
}

async function saveAgenda() {
  var payload = {
    id: STATE.selectedAgendaId,
    name: document.getElementById('agName').value.trim() || 'Untitled Agenda',
    mode: document.getElementById('agMode').value,
    description: document.getElementById('agDesc').value.trim(),
    items: collectAgendaItems(),
    purpose: document.getElementById('agPurpose').value.trim(),
    voiceOverride: document.getElementById('agVoice').value.trim(),
    languageModeOverride: document.getElementById('agLangMode').value,
    personaOverride: document.getElementById('agPersona').value.trim(),
    greetingOverride: document.getElementById('agGreeting').value.trim()
  };
  try {
    var res = await api('/api/agendas', { method:'PUT', body: JSON.stringify(payload) });
    STATE.agendas = res.agendas;
    toast('Agenda saved');
    renderAll();
  } catch(e) { toast(e.message, 'err'); }
}

async function newAgenda() {
  try {
    var res = await api('/api/agendas', { method:'POST', body: JSON.stringify({
      name: 'New Checklist',
      mode: 'agenda',
      description: '',
      items: ['First question to ask on the call'],
      purpose: ''
    }) });
    STATE.agendas = res.agendas;
    STATE.selectedAgendaId = res.created.id;
    toast('New template created');
    renderAll();
  } catch(e) { toast(e.message, 'err'); }
}

async function duplicateAgenda() {
  var ag = STATE.agendas.find(function(a){ return a.id === STATE.selectedAgendaId; });
  if (!ag) return;
  try {
    var res = await api('/api/agendas', { method:'POST', body: JSON.stringify(Object.assign({}, ag, { name: ag.name + ' (Copy)' })) });
    STATE.agendas = res.agendas;
    STATE.selectedAgendaId = res.created.id;
    toast('Template duplicated');
    renderAll();
  } catch(e) { toast(e.message, 'err'); }
}

function deleteAgenda() {
  if (STATE.agendas.length <= 1) return toast('Keep at least one agenda template', 'err');
  showConfirm({
    title: 'Delete Agenda Template',
    message: 'This template will be removed permanently.',
    okText: 'Delete Template',
    danger: true,
    onConfirm: async function() {
      try {
        var res = await api('/api/agendas/' + encodeURIComponent(STATE.selectedAgendaId), { method:'DELETE' });
        STATE.agendas = res.agendas;
        STATE.selectedAgendaId = STATE.agendas[0].id;
        toast('Template deleted');
        renderAll();
      } catch(e) { toast(e.message, 'err'); }
    }
  });
}

async function setActiveAgenda() {
  try {
    var res = await api('/api/settings', { method:'PUT', body: JSON.stringify({ activeAgendaId: STATE.selectedAgendaId }) });
    STATE.settings = res.settings;
    toast('Default agenda updated');
    renderAll();
  } catch(e) { toast(e.message, 'err'); }
}

async function callWithSelectedAgenda() {
  try {
    var res = await api('/api/call', { method:'POST', body: JSON.stringify({ agendaId: STATE.selectedAgendaId, source:'dashboard-agenda' }) });
    toast('Calling ' + res.toNumber + ' with "' + res.agendaName + '"');
    setTimeout(refreshAll, 1500);
  } catch(e) { toast(e.message, 'err'); }
}

/* ---------- CONTACTS DIRECTORY ---------- */
function renderContacts() {
  var agSel = document.getElementById('cntAgenda');
  if (agSel) {
    var prev = agSel.value;
    agSel.innerHTML = '<option value="">Use global default agenda</option>' +
      STATE.agendas.map(function(a){ return '<option value="' + esc(a.id) + '">' + esc(a.name) + '</option>'; }).join('');
    if (prev) agSel.value = prev;
  }
  var wrap = document.getElementById('contactsList');
  if (!wrap) return;
  var q = ((document.getElementById('cntSearch') && document.getElementById('cntSearch').value) || '').toLowerCase();
  var filtered = STATE.contacts.filter(function(c){
    if (!q) return true;
    return (c.name + ' ' + c.phone + ' ' + (c.relationship || '') + ' ' + (c.notes || '')).toLowerCase().indexOf(q) >= 0;
  });
  if (!filtered.length) {
    wrap.innerHTML = '<div class="empty">' + (STATE.contacts.length ? 'No contacts match your search.' : 'No contacts saved yet. Add your first contact on the right!') + '</div>';
    return;
  }
  wrap.innerHTML = filtered.map(function(c){
    var ag = STATE.agendas.find(function(a){ return a.id === c.defaultAgendaId; });
    var checked = STATE.selectedContactIds.indexOf(c.id) >= 0;
    return '<div class="list-item" style="cursor:default">' +
      '<div class="row" style="align-items:flex-start;flex:1;min-width:0">' +
        '<input type="checkbox" style="margin-top:4px" ' + (checked ? 'checked' : '') + ' onchange="toggleSelectContact(\\'' + esc(c.id) + '\\',this.checked)" />' +
        '<div class="grow">' +
          '<div class="row"><strong>' + esc(c.name) + '</strong>' +
            (c.relationship ? '<span class="badge b-cyan">' + esc(c.relationship) + '</span>' : '') +
            '<span class="badge b-muted">' + esc(c.phone) + '</span>' +
          '</div>' +
          '<div style="font-size:12px;color:var(--muted);margin-top:4px">' +
            (ag ? 'Agenda: ' + esc(ag.name) + ' · ' : '') +
            (c.callCount || 0) + ' calls' +
            (c.lastCalledAt ? ' · Last: ' + esc(fmtDate(c.lastCalledAt)) : '') +
          '</div>' +
          (c.notes ? '<div style="font-size:12px;color:#cbd5e1;margin-top:4px">' + esc(c.notes.slice(0,140)) + '</div>' : '') +
        '</div>' +
      '</div>' +
      '<div class="row">' +
        '<button class="btn btn-sm btn-green" onclick="callContactNow(\\'' + esc(c.id) + '\\')">Call</button>' +
        '<button class="btn btn-sm" onclick="editContact(\\'' + esc(c.id) + '\\')">Edit</button>' +
        '<button class="btn btn-sm btn-danger" onclick="deleteContact(\\'' + esc(c.id) + '\\')">Delete</button>' +
      '</div></div>';
  }).join('');
}

function toggleSelectContact(id, checked) {
  var pos = STATE.selectedContactIds.indexOf(id);
  if (checked && pos < 0) STATE.selectedContactIds.push(id);
  if (!checked && pos >= 0) STATE.selectedContactIds.splice(pos, 1);
}

function toggleSelectAllContacts(checked) {
  STATE.selectedContactIds = checked ? STATE.contacts.map(function(c){ return c.id; }) : [];
  renderContacts();
}

function editContact(id) {
  var c = STATE.contacts.find(function(x){ return x.id === id; });
  if (!c) return;
  STATE.editingContactId = id;
  document.getElementById('cntFormTitle').textContent = 'Edit Contact';
  document.getElementById('cntSaveBtn').textContent = 'Update Contact';
  document.getElementById('cntCancelEditBtn').style.display = 'inline-flex';
  document.getElementById('cntName').value = c.name || '';
  document.getElementById('cntPhone').value = c.phone || '';
  document.getElementById('cntRel').value = c.relationship || '';
  document.getElementById('cntAgenda').value = c.defaultAgendaId || '';
  document.getElementById('cntVoice').value = c.voiceOverride || '';
  document.getElementById('cntLangMode').value = c.languageModeOverride || '';
  document.getElementById('cntNotes').value = c.notes || '';
}

function resetContactForm() {
  STATE.editingContactId = null;
  document.getElementById('cntFormTitle').textContent = 'Add Contact';
  document.getElementById('cntSaveBtn').textContent = '+ Save Contact';
  document.getElementById('cntCancelEditBtn').style.display = 'none';
  document.getElementById('cntName').value = '';
  document.getElementById('cntPhone').value = '';
  document.getElementById('cntRel').value = '';
  document.getElementById('cntAgenda').value = '';
  document.getElementById('cntVoice').value = '';
  document.getElementById('cntLangMode').value = '';
  document.getElementById('cntNotes').value = '';
}

async function saveContact() {
  var payload = {
    name: document.getElementById('cntName').value.trim(),
    phone: document.getElementById('cntPhone').value.trim(),
    relationship: document.getElementById('cntRel').value.trim(),
    defaultAgendaId: document.getElementById('cntAgenda').value,
    voiceOverride: document.getElementById('cntVoice').value.trim(),
    languageModeOverride: document.getElementById('cntLangMode').value,
    notes: document.getElementById('cntNotes').value.trim()
  };
  if (!payload.name || !payload.phone) return toast('Enter both name and phone number', 'err');
  try {
    var isEdit = Boolean(STATE.editingContactId);
    var res = await api(isEdit ? ('/api/contacts/' + encodeURIComponent(STATE.editingContactId)) : '/api/contacts', {
      method: isEdit ? 'PUT' : 'POST',
      body: JSON.stringify(payload)
    });
    STATE.contacts = res.contacts;
    resetContactForm();
    toast(isEdit ? 'Contact updated' : 'Contact added');
    renderAll();
  } catch(e) { toast(e.message, 'err'); }
}

async function callContactNow(id) {
  try {
    var res = await api('/api/call', { method:'POST', body: JSON.stringify({ contactId: id, source:'dashboard-contact' }) });
    toast('Calling ' + (res.contactName || res.toNumber) + ' (' + res.toNumber + ')');
    setTimeout(refreshAll, 1500);
  } catch(e) { toast(e.message, 'err'); }
}

function deleteContact(id) {
  var c = STATE.contacts.find(function(x){ return x.id === id; });
  showConfirm({
    title: 'Delete Contact',
    message: 'Remove ' + (c ? c.name : 'this contact') + ' from your directory?',
    okText: 'Delete Contact',
    danger: true,
    onConfirm: async function() {
      try {
        var res = await api('/api/contacts/' + encodeURIComponent(id), { method:'DELETE' });
        STATE.contacts = res.contacts;
        STATE.selectedContactIds = STATE.selectedContactIds.filter(function(x){ return x !== id; });
        if (STATE.editingContactId === id) resetContactForm();
        toast('Contact deleted');
        renderAll();
      } catch(e) { toast(e.message, 'err'); }
    }
  });
}

function openBatchCallModal() {
  if (!STATE.selectedContactIds.length) return toast('Select at least one contact checkbox first', 'err');
  var names = STATE.selectedContactIds.map(function(id){
    var c = STATE.contacts.find(function(x){ return x.id === id; });
    return c ? c.name : id;
  });
  var agOpts = '<option value="">Use each contact default agenda</option>' +
    STATE.agendas.map(function(a){ return '<option value="' + esc(a.id) + '">' + esc(a.name) + '</option>'; }).join('');
  openModal({
    title: 'Batch Call ' + names.length + ' Contact(s)',
    message: 'Recipients: ' + names.join(', '),
    bodyHtml:
      '<div class="field"><label>Agenda Override (optional)</label><select id="mBatchAg">' + agOpts + '</select></div>' +
      '<div class="field"><label>Extra Context for All Calls (optional)</label><textarea id="mBatchCtx" placeholder="e.g. Quick reminder about tomorrow meeting at 11 AM"></textarea></div>',
    okText: 'Start Calls Now',
    onConfirm: function() {
      var agendaId = document.getElementById('mBatchAg').value || undefined;
      var extraContext = document.getElementById('mBatchCtx').value.trim() || undefined;
      api('/api/contacts/batch-call', {
        method:'POST',
        body: JSON.stringify({ contactIds: STATE.selectedContactIds.slice(), agendaId: agendaId, extraContext: extraContext })
      }).then(function(res){
        var okCount = res.results.filter(function(r){ return r.ok; }).length;
        var failCount = res.results.length - okCount;
        STATE.contacts = res.contacts || STATE.contacts;
        STATE.selectedContactIds = [];
        toast('Placed ' + okCount + ' call(s)' + (failCount ? (', ' + failCount + ' failed') : ''), failCount ? 'err' : 'ok');
        refreshAll();
      }).catch(function(e){ toast(e.message, 'err'); });
    }
  });
}

/* ---------- SCHEDULES ---------- */
function renderScheduleFormSelects() {
  var sel = document.getElementById('scAgenda');
  sel.innerHTML = STATE.agendas.map(function(a){
    return '<option value="' + esc(a.id) + '">' + esc(a.name) + '</option>';
  }).join('');
  var cSel = document.getElementById('scContact');
  if (cSel) {
    cSel.innerHTML = '<option value="">Default phone number</option>' +
      STATE.contacts.map(function(c){
        return '<option value="' + esc(c.id) + '">' + esc(c.name) + ' (' + esc(c.phone) + ')</option>';
      }).join('');
  }
  document.getElementById('scDaysPills').innerHTML = DAY_NAMES.map(function(d, idx){
    return '<button type="button" class="day-pill ' + (STATE.schedDays.indexOf(idx) >= 0 ? 'on' : '') + '" onclick="toggleSchedDay(' + idx + ')">' + d + '</button>';
  }).join('');
}

function toggleSchedDay(idx) {
  var pos = STATE.schedDays.indexOf(idx);
  if (pos >= 0) STATE.schedDays.splice(pos, 1); else STATE.schedDays.push(idx);
  renderScheduleFormSelects();
}

function toggleSchedRepeat() {
  var r = document.getElementById('scRepeat').value;
  document.getElementById('scDaysWrap').style.display = r === 'custom' ? 'flex' : 'none';
  document.getElementById('scDateWrap').style.display = r === 'once' ? 'flex' : 'none';
}

async function createSchedule() {
  var payload = {
    name: document.getElementById('scName').value.trim() || 'Scheduled Call',
    time: document.getElementById('scTime').value,
    repeat: document.getElementById('scRepeat').value,
    days: STATE.schedDays.slice(),
    date: document.getElementById('scDate').value || undefined,
    agendaId: document.getElementById('scAgenda').value,
    contactId: (document.getElementById('scContact') && document.getElementById('scContact').value) || undefined,
    targetNumber: document.getElementById('scPhone').value.trim() || undefined,
    extraContext: document.getElementById('scContext').value.trim() || undefined,
    timezone: STATE.settings.timezone || 'Asia/Kolkata',
    enabled: document.getElementById('scEnabled').checked
  };
  try {
    var res = await api('/api/schedules', { method:'POST', body: JSON.stringify(payload) });
    STATE.schedules = res.schedules;
    document.getElementById('scName').value = '';
    document.getElementById('scContext').value = '';
    toast('Schedule saved');
    renderAll();
  } catch(e) { toast(e.message, 'err'); }
}

function renderSchedules() {
  var wrap = document.getElementById('schedList');
  if (!STATE.schedules.length) {
    wrap.innerHTML = '<div class="empty">No scheduled calls yet. Create your first daily or one-time call above!</div>';
    return;
  }
  wrap.innerHTML = STATE.schedules.map(function(s){
    var ag = STATE.agendas.find(function(a){ return a.id === s.agendaId; });
    var cnt = s.contactId ? STATE.contacts.find(function(c){ return c.id === s.contactId; }) : null;
    var rep = s.repeat === 'custom' ? (s.days || []).map(function(d){ return DAY_NAMES[d]; }).join(', ')
      : (s.repeat === 'once' ? ('Once on ' + (s.date || '—')) : s.repeat);
    return '<div class="list-item" style="cursor:default">' +
      '<div class="grow">' +
        '<div class="row"><strong>' + esc(s.name) + '</strong><span class="badge b-blue">' + esc(s.time) + ' ' + esc(s.timezone || 'IST') + '</span><span class="badge b-muted">' + esc(rep) + '</span>' +
        (cnt ? '<span class="badge b-cyan">' + esc(cnt.name) + '</span>' : (s.targetNumber ? '<span class="badge b-muted">' + esc(s.targetNumber) + '</span>' : '')) + '</div>' +
        '<div style="font-size:12px;color:var(--muted);margin-top:5px">Agenda: ' + esc(ag ? ag.name : s.agendaId) +
          (s.lastRunAt ? ' · Last run: ' + esc(fmtDate(s.lastRunAt)) + ' (' + esc(s.lastStatus || 'ok') + ')' : ' · Never run yet') +
        '</div>' +
        (s.lastError ? '<div style="font-size:11.5px;color:#fb7185;margin-top:4px">' + esc(s.lastError) + '</div>' : '') +
      '</div>' +
      '<div class="row">' +
        '<label class="switch"><input type="checkbox" ' + (s.enabled ? 'checked' : '') + ' onchange="toggleSchedule(\\'' + esc(s.id) + '\\',this.checked)" /></label>' +
        '<button class="btn btn-sm btn-green" onclick="runScheduleNow(\\'' + esc(s.id) + '\\')">Run Now</button>' +
        '<button class="btn btn-sm btn-danger" onclick="deleteSchedule(\\'' + esc(s.id) + '\\')">Delete</button>' +
      '</div></div>';
  }).join('');
}

async function toggleSchedule(id, enabled) {
  try {
    var res = await api('/api/schedules/' + encodeURIComponent(id), { method:'PUT', body: JSON.stringify({ enabled: enabled }) });
    STATE.schedules = res.schedules;
    toast(enabled ? 'Schedule enabled' : 'Schedule paused');
    renderAll();
  } catch(e) { toast(e.message, 'err'); }
}

async function runScheduleNow(id) {
  var s = STATE.schedules.find(function(x){ return x.id === id; });
  if (!s) return;
  try {
    var res = await api('/api/call', { method:'POST', body: JSON.stringify({ contactId: s.contactId, agendaId: s.agendaId, targetNumber: s.targetNumber, extraContext: s.extraContext, source:'schedule-test:' + s.name }) });
    toast('Test call placed: ' + res.callSid);
    setTimeout(refreshAll, 1500);
  } catch(e) { toast(e.message, 'err'); }
}

function deleteSchedule(id) {
  showConfirm({
    title: 'Delete Scheduled Call',
    message: 'This schedule will stop calling automatically and cannot be undone.',
    okText: 'Delete Schedule',
    danger: true,
    onConfirm: async function() {
      try {
        var res = await api('/api/schedules/' + encodeURIComponent(id), { method:'DELETE' });
        STATE.schedules = res.schedules;
        toast('Schedule deleted');
        renderAll();
      } catch(e) { toast(e.message, 'err'); }
    }
  });
}

/* ---------- VOICE & SETTINGS ---------- */
function applyVoicePreset() {
  var v = document.getElementById('vsVoicePreset').value;
  if (!v) return;
  var p = v.split('|');
  document.getElementById('vsVoice').value = p[0];
  document.getElementById('vsLang').value = p[1];
}

function renderVoiceSettings() {
  var s = STATE.settings;
  if (!s) return;
  document.getElementById('vsVoice').value = s.ttsVoice || '';
  document.getElementById('vsLang').value = s.callLanguage || '';
  document.getElementById('vsSttModel').value = s.speechModel || '';
  document.getElementById('vsSttLang').value = s.speechLanguage || '';
  document.getElementById('vsSpeechTimeout').value = s.speechTimeout || '1';
  document.getElementById('vsListenTimeout').value = s.listenTimeout || 8;
  document.getElementById('vsProvider').value = s.aiProvider || 'anthropic';
  document.getElementById('vsFallbackProvider').value = s.fallbackProvider || '';
  document.getElementById('vsCustomBaseUrl').value = s.customBaseUrl || '';
  document.getElementById('vsModel').value = s.claudeModel || '';
  renderAiProviderBox();
  document.getElementById('vsEffort').value = s.effort || 'low';
  document.getElementById('vsMaxTokens').value = s.maxTokens || 2048;
  document.getElementById('vsTimeoutMs').value = s.claudeTimeoutMs || 12000;
  document.getElementById('vsName').value = s.assistantName || 'Claude';
  document.getElementById('vsTimezone').value = s.timezone || 'Asia/Kolkata';
  document.getElementById('vsPhone').value = s.defaultTargetNumber || '';
  document.getElementById('vsWorkerUrl').value = s.workerUrl || location.origin;
  document.getElementById('vsPersonaPreset').value = s.personaPreset || 'assistant';
  document.getElementById('vsLangMode').value = s.languageMode || 'hinglish';
  document.getElementById('vsCustomLang').value = s.customLanguageRule || '';
  document.getElementById('vsPersonaText').value = s.personaInstructions || '';
  document.getElementById('vsGreeting').value = s.openingGreetingPrompt || '';
  document.getElementById('vsSilenceMsg').value = s.silenceHangupMessage || '';
  document.getElementById('vsErrorMsg').value = s.connectionErrorMessage || '';
  document.getElementById('vsEmptyMsg').value = s.emptyHeardFallback || '';
  document.getElementById('vsTtsWps').value = s.ttsWordsPerSec;
  document.getElementById('vsCallerWps').value = s.callerWordsPerSec;
  document.getElementById('vsPipeSec').value = s.pipelineSeconds;
  document.getElementById('vsBargeIn').checked = Boolean(s.bargeInEnabled);
  document.getElementById('vsAutoSum').checked = Boolean(s.autoSummarize);
  document.getElementById('vsAutoMem').checked = s.autoExtractMemories !== false;
  document.getElementById('vsInjectMem').checked = s.injectMemories !== false;
  document.getElementById('vsInjectCtx').checked = Boolean(s.injectLiveContext);
  document.getElementById('vsInjectYt').checked = Boolean(s.injectYouTubeStats);
  document.getElementById('vsHistTtl').value = s.historyTtlSeconds || 3600;
  document.getElementById('vsRetDays').value = s.logRetentionDays || 30;
}

var AI_META = {
  gemini: { label: 'Google Gemini (FREE)', placeholder: 'gemini-3.8-flash', keyHint: 'https://aistudio.google.com/apikey', keyLabel: 'Get Free Gemini Key →', modelField: 'geminiModel' },
  groq: { label: 'Groq (FREE, ultra-fast)', placeholder: 'openai/gpt-oss-120b', keyHint: 'https://console.groq.com/keys', keyLabel: 'Get Free Groq Key →', modelField: 'groqModel' },
  openrouter: { label: 'OpenRouter (FREE models)', placeholder: 'meta-llama/llama-3.3-70b-instruct:free', keyHint: 'https://openrouter.ai/keys', keyLabel: 'Get Free OpenRouter Key →', modelField: 'openrouterModel' },
  anthropic: { label: 'Anthropic Claude', placeholder: 'claude-sonnet-5-5', keyHint: 'https://platform.claude.com/settings/keys', keyLabel: 'Open Anthropic Keys →', modelField: 'claudeModel' },
  openai: { label: 'OpenAI', placeholder: 'gpt-4o-mini', keyHint: 'https://platform.openai.com/api-keys', keyLabel: 'Open OpenAI Keys →', modelField: 'openaiModel' },
  custom: { label: 'Custom OpenAI-Compatible', placeholder: 'model-name', keyHint: '', keyLabel: '', modelField: 'customModel' }
};

function renderAiProviderBox() {
  var keys = STATE.aiKeys;
  var cur = document.getElementById('vsProvider').value || 'gemini';
  var meta = AI_META[cur] || AI_META.gemini;
  var s = STATE.settings || {};

  document.getElementById('aiActiveBadge').textContent = 'Active: ' + (s.aiProvider || 'anthropic');
  document.getElementById('aiProviderPills').innerHTML = Object.keys(AI_META).map(function(k){
    var has = keys && keys.hasKey && keys.hasKey[k];
    var isCur = k === cur;
    return '<button type="button" class="day-pill ' + (isCur ? 'on' : '') + '" onclick="selectAiTab(\\'' + k + '\\')">' +
      '<span class="dot ' + (has ? 'green' : '') + '" style="display:inline-block;margin-right:6px;vertical-align:middle"></span>' +
      esc(k.toUpperCase()) + (has ? ' ✓' : '') + '</button>';
  }).join('');

  document.getElementById('aiBoxTitle').textContent = meta.label;
  document.getElementById('aiKeyLink').innerHTML = meta.keyHint
    ? '<a href="' + esc(meta.keyHint) + '" target="_blank" rel="noopener">' + esc(meta.keyLabel) + '</a>'
    : '';
  var src = (keys && keys.source && keys.source[cur]) || 'none';
  document.getElementById('aiKeySourceHint').textContent =
    src === 'dashboard' ? '(saved in dashboard)' : (src === 'cloudflare-secret' ? '(using Cloudflare secret)' : '(no key yet)');
  document.getElementById('aiKeyInput').value = (keys && keys[cur]) || '';
  document.getElementById('aiModelInput').placeholder = meta.placeholder;
  document.getElementById('aiModelInput').value = s[meta.modelField] || meta.placeholder;
  document.getElementById('aiCustomBaseWrap').style.display = cur === 'custom' ? 'flex' : 'none';
  document.getElementById('aiLoadedModelsWrap').style.display = 'none';
}

function selectAiTab(provider) {
  document.getElementById('vsProvider').value = provider;
  renderAiProviderBox();
}

function onAiProviderChange() {
  renderAiProviderBox();
}

async function loadProviderModels() {
  var provider = document.getElementById('vsProvider').value;
  var apiKey = document.getElementById('aiKeyInput').value.trim();
  var baseUrl = document.getElementById('vsCustomBaseUrl').value.trim();
  try {
    toast('Fetching models from ' + provider + '...');
    var res = await api('/api/ai/models', {
      method:'POST',
      body: JSON.stringify({ provider: provider, apiKey: apiKey || undefined, baseUrl: baseUrl || undefined })
    });
    var sel = document.getElementById('aiLoadedModels');
    sel.innerHTML = '<option value="">-- Pick a model (' + res.models.length + ' found) --</option>' +
      res.models.map(function(m){ return '<option value="' + esc(m) + '">' + esc(m) + '</option>'; }).join('');
    document.getElementById('aiLoadedModelsWrap').style.display = 'flex';
    toast('Loaded ' + res.models.length + ' models for ' + provider);
  } catch(e) {
    toast(e.message, 'err');
  }
}

async function saveAiProviderAndKey() {
  var provider = document.getElementById('vsProvider').value;
  var meta = AI_META[provider];
  var keyVal = document.getElementById('aiKeyInput').value.trim();
  var modelVal = document.getElementById('aiModelInput').value.trim() || meta.placeholder;
  var fallback = document.getElementById('vsFallbackProvider').value;
  var customBaseUrl = document.getElementById('vsCustomBaseUrl').value.trim();

  var settingsPatch = { aiProvider: provider, fallbackProvider: fallback, customBaseUrl: customBaseUrl };
  settingsPatch[meta.modelField] = modelVal;

  try {
    if (STATE.currentUser && STATE.currentUser.role === 'admin') {
      var keyPatch = {};
      keyPatch[provider] = keyVal;
      var kRes = await api('/api/ai/keys', { method:'PUT', body: JSON.stringify(keyPatch) });
      STATE.aiKeys = kRes.aiKeys;
    }
    var sRes = await api('/api/settings', { method:'PUT', body: JSON.stringify(settingsPatch) });
    STATE.settings = sRes.settings;
    toast('Switched active AI to ' + provider + ' (' + modelVal + ')!');
    renderAll();
  } catch(e) {
    toast(e.message, 'err');
  }
}

async function runAiTest(boxId, inlineOverride) {
  var box = document.getElementById(boxId);
  box.innerHTML = '<span class="badge b-blue">Testing AI connection...</span>';
  try {
    var payload = inlineOverride ? {
      provider: document.getElementById('vsProvider').value,
      model: document.getElementById('aiModelInput').value.trim(),
      apiKey: document.getElementById('aiKeyInput').value.trim() || undefined,
      baseUrl: document.getElementById('vsCustomBaseUrl').value.trim() || undefined
    } : {};
    var res = await fetch('/api/ai/test', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(payload) });
    var data = await res.json().catch(function(){ return {}; });
    if (res.ok && data.ok) {
      box.innerHTML = '<div class="codebox" style="border-color:rgba(16,185,129,.45);color:#34d399">OK · Provider: ' + esc(data.provider) + ' · Model: ' + esc(data.model) + ' · Latency: ' + esc(data.latencyMs) + ' ms · Reply: ' + esc(data.reply) + '</div>';
      toast(data.provider + ' API is working!');
    } else {
      box.innerHTML = '<div class="codebox" style="border-color:rgba(244,63,94,.5);color:#fb7185">FAILED (' + esc(data.provider || '') + ' ' + esc(data.model || '') + '): ' + esc(data.error || ('HTTP ' + res.status)) + '</div>';
      toast('AI test failed — see details below', 'err');
    }
  } catch(e) {
    box.innerHTML = '<div class="codebox" style="border-color:rgba(244,63,94,.5);color:#fb7185">Network error: ' + esc(e.message) + '</div>';
  }
}

function testActiveAi() { return runAiTest('aiTestResultTop', true); }
function testClaudeApi() { return runAiTest('claudeTestResult', false); }

async function saveVoiceSettings() {
  var activeProv = document.getElementById('vsProvider').value;
  var meta = AI_META[activeProv];
  var patch = {
    ttsVoice: document.getElementById('vsVoice').value.trim(),
    callLanguage: document.getElementById('vsLang').value.trim(),
    speechModel: document.getElementById('vsSttModel').value.trim(),
    speechLanguage: document.getElementById('vsSttLang').value.trim(),
    speechTimeout: document.getElementById('vsSpeechTimeout').value.trim() || '1',
    listenTimeout: Number(document.getElementById('vsListenTimeout').value),
    aiProvider: activeProv,
    fallbackProvider: document.getElementById('vsFallbackProvider').value,
    customBaseUrl: document.getElementById('vsCustomBaseUrl').value.trim(),
    claudeModel: document.getElementById('vsModel').value.trim(),
    effort: document.getElementById('vsEffort').value,
    maxTokens: Number(document.getElementById('vsMaxTokens').value),
    claudeTimeoutMs: Number(document.getElementById('vsTimeoutMs').value),
    assistantName: document.getElementById('vsName').value.trim() || 'Claude',
    timezone: document.getElementById('vsTimezone').value.trim() || 'Asia/Kolkata',
    defaultTargetNumber: document.getElementById('vsPhone').value.trim(),
    workerUrl: document.getElementById('vsWorkerUrl').value.trim(),
    personaPreset: document.getElementById('vsPersonaPreset').value,
    languageMode: document.getElementById('vsLangMode').value,
    customLanguageRule: document.getElementById('vsCustomLang').value.trim(),
    personaInstructions: document.getElementById('vsPersonaText').value.trim(),
    openingGreetingPrompt: document.getElementById('vsGreeting').value.trim(),
    silenceHangupMessage: document.getElementById('vsSilenceMsg').value.trim(),
    connectionErrorMessage: document.getElementById('vsErrorMsg').value.trim(),
    emptyHeardFallback: document.getElementById('vsEmptyMsg').value.trim(),
    ttsWordsPerSec: Number(document.getElementById('vsTtsWps').value),
    callerWordsPerSec: Number(document.getElementById('vsCallerWps').value),
    pipelineSeconds: Number(document.getElementById('vsPipeSec').value),
    bargeInEnabled: document.getElementById('vsBargeIn').checked,
    autoSummarize: document.getElementById('vsAutoSum').checked,
    autoExtractMemories: document.getElementById('vsAutoMem').checked,
    injectMemories: document.getElementById('vsInjectMem').checked,
    injectLiveContext: document.getElementById('vsInjectCtx').checked,
    injectYouTubeStats: document.getElementById('vsInjectYt').checked,
    historyTtlSeconds: Number(document.getElementById('vsHistTtl').value),
    logRetentionDays: Number(document.getElementById('vsRetDays').value)
  };
  if (meta && meta.modelField && document.getElementById('aiModelInput').value.trim()) {
    patch[meta.modelField] = document.getElementById('aiModelInput').value.trim();
  }
  try {
    var res = await api('/api/settings', { method:'PUT', body: JSON.stringify(patch) });
    STATE.settings = res.settings;
    toast('Voice & AI settings saved live!');
    renderAll();
  } catch(e) { toast(e.message, 'err'); }
}

/* ---------- HISTORY ---------- */
function renderHistory() {
  var q = (document.getElementById('histSearch').value || '').toLowerCase();
  var st = document.getElementById('histStatus').value;
  var items = STATE.calls.filter(function(c){
    if (st && c.status !== st) return false;
    if (!q) return true;
    var hay = (c.agendaName + ' ' + c.source + ' ' + c.callSid + ' ' + (c.summary ? c.summary.summary : '') + ' ' + (c.transcript || []).map(function(t){ return t.text; }).join(' ')).toLowerCase();
    return hay.indexOf(q) >= 0;
  });
  var wrap = document.getElementById('histList');
  if (!items.length) {
    wrap.innerHTML = '<div class="empty">No matching calls found.</div>';
    return;
  }
  wrap.innerHTML = items.map(function(c){
    var bCls = c.status === 'completed' ? 'b-green' : (c.status === 'failed' || c.status === 'busy' || c.status === 'no-answer' ? 'b-red' : 'b-blue');
    var bubbles = (c.transcript || []).map(function(t){
      var meta = esc(fmtDate(t.at));
      if (t.confidence != null) meta += ' · conf ' + t.confidence;
      if (t.interruptedPercent != null) meta += ' · interrupted ' + t.interruptedPercent + '%';
      return '<div class="bubble ' + esc(t.role) + '">' + esc(t.text) + '<div class="bubble-meta">' + meta + '</div></div>';
    }).join('');
    var sumHtml = c.summary ? (
      '<div style="background:#0f1728;border:1px solid #263858;border-radius:10px;padding:12px;margin-bottom:12px">' +
      '<div class="row-between mb"><strong style="color:#a5b4fc">AI Summary</strong><span class="badge b-cyan">' + esc(c.summary.sentiment) + '</span></div>' +
      '<div style="font-size:13px;line-height:1.5">' + esc(c.summary.summary) + '</div>' +
      (c.summary.actionItems && c.summary.actionItems.length ? '<ul style="margin:8px 0 0 18px;font-size:12.5px;color:#cbd5e1">' + c.summary.actionItems.map(function(i){ return '<li>' + esc(i) + '</li>'; }).join('') + '</ul>' : '') +
      '</div>'
    ) : '';
    return '<div class="card mb">' +
      '<div class="row-between mb">' +
        '<div><strong style="font-size:15px">' + esc(c.agendaName || 'Claude Call') + '</strong> ' +
        (c.contactName ? '<span class="badge b-cyan">' + esc(c.contactName) + '</span> ' : '') +
        '<span class="badge ' + bCls + '">' + esc(c.status) + '</span>' +
        (c.agendaDone ? ' <span class="badge b-blue">' + esc(c.agendaDone) + '</span>' : '') +
        '<div style="font-size:12px;color:var(--muted);margin-top:4px">' + esc(fmtDate(c.startedAt)) + ' · ' + esc(c.toNumber || '') + ' · ' + esc(c.source) + ' · ' + (c.durationSec || 0) + 's · ' + (c.turnCount || 0) + ' turns · ' + esc(c.voice) + ' · <code>' + esc(c.callSid) + '</code></div></div>' +
        '<div class="row">' +
          '<button class="btn btn-sm" onclick="extractCallMemories(\\'' + esc(c.callSid) + '\\')">Extract Memories</button>' +
          '<button class="btn btn-sm" onclick="summarizeCall(\\'' + esc(c.callSid) + '\\')">Summarize</button>' +
          '<button class="btn btn-sm btn-danger" onclick="removeCallLog(\\'' + esc(c.callSid) + '\\')">Delete</button>' +
        '</div>' +
      '</div>' +
      sumHtml +
      (bubbles ? '<div class="bubble-wrap">' + bubbles + '</div>' : '<div class="empty">No transcript recorded for this call.</div>') +
      (c.error ? '<div style="margin-top:10px;color:#fb7185;font-size:12px">Error: ' + esc(c.error) + '</div>' : '') +
      '</div>';
  }).join('');
}

async function summarizeCall(sid) {
  try {
    var res = await api('/api/calls/' + encodeURIComponent(sid) + '/summarize', { method:'POST' });
    toast('Summary generated!');
    refreshAll();
  } catch(e) { toast(e.message, 'err'); }
}

async function extractCallMemories(sid) {
  try {
    toast('Extracting memories from call...');
    var res = await api('/api/calls/' + encodeURIComponent(sid) + '/extract-memories', { method:'POST' });
    toast('Memories updated: +' + res.added + ' added, ~' + res.updated + ' updated, -' + res.deleted + ' deleted');
    refreshAll();
  } catch(e) { toast(e.message, 'err'); }
}

/* ---------- MEMORY DB ---------- */
function renderMemories() {
  var cSel = document.getElementById('memContact');
  if (cSel) {
    var prev = cSel.value;
    cSel.innerHTML = '<option value="">Global (all your calls)</option>' +
      STATE.contacts.map(function(c){ return '<option value="' + esc(c.id) + '">' + esc(c.name) + ' (' + esc(c.phone) + ')</option>'; }).join('');
    if (prev) cSel.value = prev;
  }
  var badge = document.getElementById('memTotalBadge');
  if (badge) badge.textContent = STATE.memories.length + ' saved';
  var wrap = document.getElementById('memoriesList');
  if (!wrap) return;
  var q = ((document.getElementById('memSearch') && document.getElementById('memSearch').value) || '').toLowerCase();
  var cat = (document.getElementById('memCatFilter') && document.getElementById('memCatFilter').value) || '';
  var list = STATE.memories.filter(function(m){
    if (cat && m.category !== cat) return false;
    if (!q) return true;
    return (m.key + ' ' + m.value + ' ' + (m.contactName || '') + ' ' + m.category).toLowerCase().indexOf(q) >= 0;
  });
  if (!list.length) {
    wrap.innerHTML = '<div class="empty">' + (STATE.memories.length ? 'No matching memories.' : 'No memories saved yet. Tell the assistant to remember something on a call (or add one on the right)!') + '</div>';
    return;
  }
  wrap.innerHTML = list.map(function(m){
    return '<div class="list-item" style="cursor:default">' +
      '<div class="grow">' +
        '<div class="row"><span class="badge b-blue">' + esc(m.category) + '</span>' +
          (m.contactName ? '<span class="badge b-cyan">' + esc(m.contactName) + '</span>' : '<span class="badge b-muted">Global</span>') +
          '<strong><code>' + esc(m.key) + '</code></strong>' +
        '</div>' +
        '<div style="font-size:13px;color:#e2e8f0;margin-top:6px;white-space:pre-wrap">' + esc(m.value) + '</div>' +
        '<div style="font-size:11px;color:var(--dim);margin-top:4px">Updated: ' + esc(fmtDate(m.updatedAt)) + (m.sourceCallSid ? ' · from call <code>' + esc(m.sourceCallSid) + '</code>' : '') + '</div>' +
      '</div>' +
      '<div class="row">' +
        '<button class="btn btn-sm" onclick="editMemoryItem(\\'' + esc(m.id) + '\\')">Edit</button>' +
        '<button class="btn btn-sm btn-danger" onclick="deleteMemoryItem(\\'' + esc(m.id) + '\\')">Delete</button>' +
      '</div></div>';
  }).join('');
}

async function saveMemoryItem() {
  var cId = document.getElementById('memContact').value;
  var cObj = cId ? STATE.contacts.find(function(x){ return x.id === cId; }) : null;
  var key = document.getElementById('memKey').value.trim();
  var value = document.getElementById('memValue').value.trim();
  var category = document.getElementById('memCategory').value;
  if (!key || !value) return toast('Enter both key and value', 'err');
  try {
    var res = await api('/api/memories', {
      method:'POST',
      body: JSON.stringify({ contactId: cId, contactName: cObj ? cObj.name : undefined, category: category, key: key, value: value })
    });
    STATE.memories = res.memories;
    document.getElementById('memKey').value = '';
    document.getElementById('memValue').value = '';
    toast(res.updated ? 'Memory updated!' : 'Saved to Memory DB!');
    renderAll();
  } catch(e) { toast(e.message, 'err'); }
}

function editMemoryItem(id) {
  var m = STATE.memories.find(function(x){ return x.id === id; });
  if (!m) return;
  openModal({
    title: 'Edit Memory: ' + m.key,
    bodyHtml:
      '<div class="field"><label>Category</label><select id="mMemCat">' +
        ['fact','finance','task','reminder','preference','contact','idea','note'].map(function(c){
          return '<option value="' + c + '"' + (c === m.category ? ' selected' : '') + '>' + c + '</option>';
        }).join('') +
      '</select></div>' +
      '<div class="field"><label>Value / Detail</label><textarea id="mMemVal">' + esc(m.value) + '</textarea></div>',
    okText: 'Save Changes',
    onConfirm: function() {
      var val = document.getElementById('mMemVal').value.trim();
      var cat = document.getElementById('mMemCat').value;
      if (!val) { setModalError('Value cannot be empty.'); return false; }
      api('/api/memories/' + encodeURIComponent(id), { method:'PUT', body: JSON.stringify({ value: val, category: cat }) })
        .then(function(res){ STATE.memories = res.memories; toast('Memory updated'); renderAll(); })
        .catch(function(e){ toast(e.message, 'err'); });
    }
  });
}

function deleteMemoryItem(id) {
  var m = STATE.memories.find(function(x){ return x.id === id; });
  showConfirm({
    title: 'Delete Memory',
    message: 'Forget "' + (m ? m.key : 'this item') + '" permanently?',
    okText: 'Forget',
    danger: true,
    onConfirm: async function() {
      try {
        var res = await api('/api/memories/' + encodeURIComponent(id), { method:'DELETE' });
        STATE.memories = res.memories;
        toast('Memory deleted');
        renderAll();
      } catch(e) { toast(e.message, 'err'); }
    }
  });
}

function removeCallLog(sid) {
  showConfirm({
    title: 'Delete Call Log',
    message: 'This will permanently delete the call record, summary, and transcript.',
    okText: 'Delete Call',
    danger: true,
    onConfirm: async function() {
      try {
        await api('/api/calls/' + encodeURIComponent(sid), { method:'DELETE' });
        STATE.calls = STATE.calls.filter(function(c){ return c.callSid !== sid; });
        toast('Call log deleted');
        renderAll();
      } catch(e) { toast(e.message, 'err'); }
    }
  });
}

function exportCallsJson() {
  var blob = new Blob([JSON.stringify(STATE.calls, null, 2)], { type:'application/json' });
  var a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'claude-calls-history.json';
  a.click();
}

/* ---------- ECOSYSTEM ---------- */
function renderEcosystem() {
  var ig = STATE.integrations;
  if (!ig) return;
  document.getElementById('n8nEnabled').checked = Boolean(ig.n8n.enabled);
  document.getElementById('n8nUrl').value = ig.n8n.webhookUrl || '';
  document.getElementById('n8nSecret').value = ig.n8n.signingSecret || '';
  document.getElementById('n8nAuthName').value = ig.n8n.authHeaderName || '';
  document.getElementById('n8nAuthVal').value = ig.n8n.authHeaderValue || '';
  document.getElementById('n8nStatus').textContent = ig.n8n.lastFiredAt ? ('Last: ' + fmtDate(ig.n8n.lastFiredAt) + ' (HTTP ' + (ig.n8n.lastStatus ?? '?') + ') ' + (ig.n8n.lastError || '')) : 'Not fired yet';

  var evs = ig.n8n.events || [];
  document.getElementById('n8nEvents').innerHTML = ALL_EVENTS.map(function(ev){
    return '<button type="button" class="day-pill n8n-ev ' + (evs.indexOf(ev) >= 0 ? 'on' : '') + '" data-ev="' + ev + '" onclick="this.classList.toggle(\\'on\\')">' + ev + '</button>';
  }).join('');

  document.getElementById('tgEnabled').checked = Boolean(ig.telegram.enabled);
  document.getElementById('tgToken').value = ig.telegram.botToken || '';
  document.getElementById('tgChatId').value = ig.telegram.chatId || '';
  document.getElementById('tgAllowedIds').value = ig.telegram.allowedChatIds || '';
  document.getElementById('tgCallAny').checked = ig.telegram.callOnAnyMessage !== false;
  document.getElementById('tgSendSummary').checked = Boolean(ig.telegram.sendSummary);
  document.getElementById('tgSendFail').checked = Boolean(ig.telegram.sendFailures);
  document.getElementById('tgStatus').textContent = ig.telegram.lastError
    ? ('Error: ' + ig.telegram.lastError)
    : (ig.telegram.webhookEnabled ? ('Webhook active' + (ig.telegram.webhookRegisteredAt ? ' · ' + fmtDate(ig.telegram.webhookRegisteredAt) : '')) : (ig.telegram.lastSentAt ? 'Last sent: ' + fmtDate(ig.telegram.lastSentAt) : 'Webhook not registered'));

  document.getElementById('waEnabled').checked = Boolean(ig.whatsapp.enabled);
  document.getElementById('waProvider').value = ig.whatsapp.provider || 'twilio';
  document.getElementById('waTo').value = ig.whatsapp.toNumber || '';
  document.getElementById('waTwilioFrom').value = ig.whatsapp.twilioFrom || '';
  document.getElementById('waMetaId').value = ig.whatsapp.metaPhoneNumberId || '';
  document.getElementById('waMetaToken').value = ig.whatsapp.metaAccessToken || '';
  document.getElementById('waN8nUrl').value = ig.whatsapp.n8nWebhookUrl || '';
  document.getElementById('waSendSummary').checked = Boolean(ig.whatsapp.sendSummary);
  document.getElementById('waStatus').textContent = ig.whatsapp.lastError ? ('Error: ' + ig.whatsapp.lastError) : (ig.whatsapp.lastSentAt ? 'Last sent: ' + fmtDate(ig.whatsapp.lastSentAt) : '');
  toggleWaFields();

  document.getElementById('ytEnabled').checked = Boolean(ig.youtube.enabled);
  document.getElementById('ytHandle').value = ig.youtube.channelHandle || '';
  document.getElementById('ytChannelId').value = ig.youtube.channelId || '';
  document.getElementById('ytApiKey').value = ig.youtube.apiKey || '';
  document.getElementById('ytN8nUrl').value = ig.youtube.n8nWebhookUrl || '';
  document.getElementById('ytIncludeCtx').checked = Boolean(ig.youtube.includeInContext);
  document.getElementById('ytStatus').textContent = ig.youtube.lastError ? ('Error: ' + ig.youtube.lastError) : (ig.youtube.lastSyncedAt ? 'Last synced: ' + fmtDate(ig.youtube.lastSyncedAt) : '');

  document.getElementById('igEnabled').checked = Boolean(ig.instagram.enabled);
  document.getElementById('igHandle').value = ig.instagram.handle || '';
  document.getElementById('igN8nUrl').value = ig.instagram.n8nWebhookUrl || '';
  document.getElementById('igNotes').value = ig.instagram.accountNotes || '';
  document.getElementById('igIncludeCtx').checked = Boolean(ig.instagram.includeInContext);

  renderCustomWebhooks();
}

function toggleWaFields() {
  var p = document.getElementById('waProvider').value;
  document.getElementById('waTwilioWrap').style.display = p === 'twilio' ? 'flex' : 'none';
  document.getElementById('waMetaWrap').style.display = p === 'meta' ? 'block' : 'none';
  document.getElementById('waN8nWrap').style.display = p === 'n8n' ? 'flex' : 'none';
}

function renderCustomWebhooks() {
  var list = STATE.integrations.webhooks || [];
  var wrap = document.getElementById('customWebhooksList');
  if (!list.length) {
    wrap.innerHTML = '<div class="empty">No custom webhooks added yet. Click "+ Add Webhook" to connect Notion, Google Sheets, Slack, Discord, Zapier, or Make.</div>';
    return;
  }
  wrap.innerHTML = list.map(function(w, i){
    return '<div class="list-item" style="cursor:default">' +
      '<div class="grow">' +
        '<div class="row"><strong>' + esc(w.name) + '</strong><span class="badge b-muted">' + esc(w.kind) + '</span>' +
        (w.lastStatus ? '<span class="badge ' + (w.lastStatus >= 200 && w.lastStatus < 300 ? 'b-green' : 'b-red') + '">HTTP ' + w.lastStatus + '</span>' : '') + '</div>' +
        '<div style="font-size:12px;color:var(--muted);margin-top:4px;word-break:break-all">' + esc(w.url) + '</div>' +
        '<div style="font-size:11.5px;color:var(--dim);margin-top:3px">Events: ' + esc((w.events || []).join(', ')) + '</div>' +
      '</div>' +
      '<div class="row">' +
        '<label class="switch"><input type="checkbox" ' + (w.enabled ? 'checked' : '') + ' onchange="toggleCustomWebhook(' + i + ',this.checked)" /></label>' +
        '<button class="btn btn-sm" onclick="testCustomWebhook(\\'' + esc(w.id) + '\\')">Test</button>' +
        '<button class="btn btn-sm btn-danger" onclick="deleteCustomWebhook(' + i + ')">Delete</button>' +
      '</div></div>';
  }).join('');
}

function addCustomWebhook() {
  openModal({
    title: 'Add Custom Webhook',
    message: 'Connect Notion, Google Sheets, Slack, Discord, Zapier, Make, or any HTTP endpoint.',
    bodyHtml:
      '<div class="field"><label>Webhook Name</label><input type="text" id="mWhName" placeholder="e.g. Notion Call Log" /></div>' +
      '<div class="field"><label>Platform Type</label><select id="mWhKind"><option value="custom">custom</option><option value="n8n">n8n</option><option value="instagram">instagram</option><option value="youtube">youtube</option><option value="whatsapp">whatsapp</option><option value="telegram">telegram</option></select></div>' +
      '<div class="field"><label>POST URL</label><input type="url" id="mWhUrl" placeholder="https://..." /></div>',
    okText: 'Add Webhook',
    onConfirm: function() {
      var name = document.getElementById('mWhName').value.trim();
      var url = document.getElementById('mWhUrl').value.trim();
      var kind = document.getElementById('mWhKind').value;
      if (!name || !url) { setModalError('Enter both a name and a valid webhook URL.'); return false; }
      var next = (STATE.integrations.webhooks || []).slice();
      next.push({
        id: 'wh_' + Date.now().toString(36),
        name: name,
        kind: kind,
        url: url,
        enabled: true,
        events: ['call.completed','call.summary']
      });
      api('/api/integrations', { method:'PUT', body: JSON.stringify({ webhooks: next }) })
        .then(function(res){ STATE.integrations = res.integrations; toast('Webhook added'); renderEcosystem(); })
        .catch(function(e){ toast(e.message, 'err'); });
    }
  });
}

async function toggleCustomWebhook(i, enabled) {
  var next = STATE.integrations.webhooks.slice();
  next[i] = Object.assign({}, next[i], { enabled: enabled });
  try {
    var res = await api('/api/integrations', { method:'PUT', body: JSON.stringify({ webhooks: next }) });
    STATE.integrations = res.integrations;
    renderAll();
  } catch(e) { toast(e.message, 'err'); }
}

function deleteCustomWebhook(i) {
  showConfirm({
    title: 'Delete Webhook',
    message: 'This outbound webhook endpoint will stop receiving events immediately.',
    okText: 'Delete Webhook',
    danger: true,
    onConfirm: async function() {
      var next = STATE.integrations.webhooks.slice();
      next.splice(i, 1);
      try {
        var res = await api('/api/integrations', { method:'PUT', body: JSON.stringify({ webhooks: next }) });
        STATE.integrations = res.integrations;
        toast('Webhook removed');
        renderAll();
      } catch(e) { toast(e.message, 'err'); }
    }
  });
}

async function testCustomWebhook(id) {
  try {
    var res = await api('/api/integrations/test', { method:'POST', body: JSON.stringify({ target:'webhook', webhookId: id }) });
    toast(res.ok ? 'Webhook ping succeeded!' : ('Webhook error: ' + res.error), res.ok ? 'ok' : 'err');
    refreshAll();
  } catch(e) { toast(e.message, 'err'); }
}

async function saveEcosystem() {
  var events = Array.from(document.querySelectorAll('.n8n-ev.on')).map(function(el){ return el.getAttribute('data-ev'); });
  var payload = {
    n8n: {
      enabled: document.getElementById('n8nEnabled').checked,
      webhookUrl: document.getElementById('n8nUrl').value.trim(),
      signingSecret: document.getElementById('n8nSecret').value.trim(),
      authHeaderName: document.getElementById('n8nAuthName').value.trim(),
      authHeaderValue: document.getElementById('n8nAuthVal').value.trim(),
      events: events
    },
    telegram: {
      enabled: document.getElementById('tgEnabled').checked,
      botToken: document.getElementById('tgToken').value.trim(),
      chatId: document.getElementById('tgChatId').value.trim(),
      allowedChatIds: document.getElementById('tgAllowedIds').value.trim(),
      callOnAnyMessage: document.getElementById('tgCallAny').checked,
      sendSummary: document.getElementById('tgSendSummary').checked,
      sendFailures: document.getElementById('tgSendFail').checked
    },
    whatsapp: {
      enabled: document.getElementById('waEnabled').checked,
      provider: document.getElementById('waProvider').value,
      toNumber: document.getElementById('waTo').value.trim(),
      twilioFrom: document.getElementById('waTwilioFrom').value.trim(),
      metaPhoneNumberId: document.getElementById('waMetaId').value.trim(),
      metaAccessToken: document.getElementById('waMetaToken').value.trim(),
      n8nWebhookUrl: document.getElementById('waN8nUrl').value.trim(),
      sendSummary: document.getElementById('waSendSummary').checked
    },
    youtube: {
      enabled: document.getElementById('ytEnabled').checked,
      channelHandle: document.getElementById('ytHandle').value.trim(),
      channelId: document.getElementById('ytChannelId').value.trim(),
      apiKey: document.getElementById('ytApiKey').value.trim(),
      n8nWebhookUrl: document.getElementById('ytN8nUrl').value.trim(),
      includeInContext: document.getElementById('ytIncludeCtx').checked
    },
    instagram: {
      enabled: document.getElementById('igEnabled').checked,
      handle: document.getElementById('igHandle').value.trim(),
      n8nWebhookUrl: document.getElementById('igN8nUrl').value.trim(),
      accountNotes: document.getElementById('igNotes').value.trim(),
      includeInContext: document.getElementById('igIncludeCtx').checked
    }
  };
  try {
    var res = await api('/api/integrations', { method:'PUT', body: JSON.stringify(payload) });
    STATE.integrations = res.integrations;
    toast('Ecosystem Hub saved!');
    renderAll();
  } catch(e) { toast(e.message, 'err'); }
}

async function testIntegration(target) {
  try {
    var res = await api('/api/integrations/test', { method:'POST', body: JSON.stringify({ target: target }) });
    toast(res.ok ? (target + ' test succeeded!') : (target + ' error: ' + res.error), res.ok ? 'ok' : 'err');
    refreshAll();
  } catch(e) { toast(e.message, 'err'); }
}

async function registerTelegramWebhook() {
  try {
    toast('Registering Telegram webhook...');
    var res = await api('/api/telegram/set-webhook', {
      method:'POST',
      body: JSON.stringify({
        botToken: document.getElementById('tgToken').value.trim() || undefined,
        chatId: document.getElementById('tgChatId').value.trim(),
        allowedChatIds: document.getElementById('tgAllowedIds').value.trim(),
        callOnAnyMessage: document.getElementById('tgCallAny').checked
      })
    });
    STATE.integrations = res.integrations;
    toast('Telegram bot webhook active! Message your bot to get a call.');
    renderAll();
  } catch(e) { toast(e.message, 'err'); }
}

function removeTelegramWebhook() {
  showConfirm({
    title: 'Unlink Telegram Bot Webhook',
    message: 'Your bot will stop triggering calls when you message it (outbound summaries still work if enabled).',
    okText: 'Unlink Webhook',
    danger: true,
    onConfirm: async function() {
      try {
        var res = await api('/api/telegram/delete-webhook', { method:'POST' });
        STATE.integrations = res.integrations;
        toast('Telegram webhook removed');
        renderAll();
      } catch(e) { toast(e.message, 'err'); }
    }
  });
}

async function syncYouTube() {
  try {
    var res = await api('/api/youtube/sync', { method:'POST' });
    STATE.youtubeSnapshot = res.snapshot;
    toast('YouTube stats synced: ' + res.snapshot.channelTitle);
    renderAll();
  } catch(e) { toast(e.message, 'err'); }
}

function copyN8nWorkflow() {
  var key = (STATE.integrations && STATE.integrations.integrationKey) || 'YOUR_KEY';
  var wf = {
    name: 'Claude Calls You — Trigger & Context Bridge',
    nodes: [
      {
        name: 'Manual Trigger',
        type: 'n8n-nodes-base.manualTrigger',
        typeVersion: 1,
        position: [200, 300],
        parameters: {}
      },
      {
        name: 'Trigger Claude Call',
        type: 'n8n-nodes-base.httpRequest',
        typeVersion: 4.2,
        position: [440, 300],
        parameters: {
          method: 'POST',
          url: STATE.workerOrigin + '/api/integrations/trigger',
          sendHeaders: true,
          headerParameters: {
            parameters: [{ name: 'X-API-Key', value: key }]
          },
          sendBody: true,
          specifyBody: 'json',
          jsonBody: JSON.stringify({ source: 'n8n', extraContext: 'Triggered from n8n workflow' })
        }
      }
    ],
    connections: {
      'Manual Trigger': { main: [[{ node: 'Trigger Claude Call', type: 'main', index: 0 }]] }
    }
  };
  copyText(JSON.stringify(wf, null, 2));
}

/* ---------- CONTEXT ---------- */
function renderContext() {
  var key = (STATE.integrations && STATE.integrations.integrationKey) || 'YOUR_KEY';
  document.getElementById('ctxCurl').textContent =
    'curl -X POST "' + STATE.workerOrigin + '/api/context" \\\\\\n' +
    '  -H "Content-Type: application/json" \\\\\\n' +
    '  -H "X-API-Key: ' + key + '" \\\\\\n' +
    '  -d \\'{"source":"instagram","title":"Unread DMs","content":"3 brand inquiries waiting"}\\'';

  var wrap = document.getElementById('ctxList');
  if (!STATE.context.length) {
    wrap.innerHTML = '<div class="empty">No live context items yet. Push notes from n8n, YouTube, Instagram, Telegram, or add one on the right.</div>';
    return;
  }
  wrap.innerHTML = STATE.context.map(function(c){
    return '<div class="list-item" style="cursor:default">' +
      '<div class="grow">' +
        '<div class="row"><span class="badge b-blue">' + esc(c.source) + '</span><strong>' + esc(c.title) + '</strong>' + (c.pinned ? '<span class="badge b-amber">Pinned</span>' : '') + '</div>' +
        '<div style="font-size:12.5px;color:#cbd5e1;margin-top:5px;white-space:pre-wrap">' + esc(c.content) + '</div>' +
        '<div style="font-size:11px;color:var(--dim);margin-top:4px">' + esc(fmtDate(c.updatedAt)) + '</div>' +
      '</div>' +
      '<div class="row">' +
        '<label class="switch"><input type="checkbox" ' + (c.enabled ? 'checked' : '') + ' onchange="toggleCtx(\\'' + esc(c.id) + '\\',this.checked)" /></label>' +
        '<button class="btn btn-sm btn-danger" onclick="deleteCtx(\\'' + esc(c.id) + '\\')">Delete</button>' +
      '</div></div>';
  }).join('');
}

async function addContextItem() {
  var title = document.getElementById('ctxTitle').value.trim();
  var content = document.getElementById('ctxContent').value.trim();
  if (!title || !content) return toast('Enter both title and content', 'err');
  try {
    var res = await api('/api/context', { method:'POST', body: JSON.stringify({
      source: document.getElementById('ctxSource').value,
      title: title,
      content: content,
      pinned: document.getElementById('ctxPinned').checked
    }) });
    STATE.context = res.items;
    document.getElementById('ctxTitle').value = '';
    document.getElementById('ctxContent').value = '';
    toast('Context pushed!');
    renderAll();
  } catch(e) { toast(e.message, 'err'); }
}

async function toggleCtx(id, enabled) {
  try {
    var res = await api('/api/context/' + encodeURIComponent(id), { method:'PUT', body: JSON.stringify({ enabled: enabled }) });
    STATE.context = res.items;
    renderAll();
  } catch(e) { toast(e.message, 'err'); }
}

async function deleteCtx(id) {
  try {
    var res = await api('/api/context/' + encodeURIComponent(id), { method:'DELETE' });
    STATE.context = res.items;
    renderAll();
  } catch(e) { toast(e.message, 'err'); }
}

function clearUnpinnedContext() {
  showConfirm({
    title: 'Clear Unpinned Context',
    message: 'All unpinned live context notes will be removed. Pinned notes will be kept.',
    okText: 'Clear Notes',
    danger: true,
    onConfirm: async function() {
      try {
        var res = await api('/api/context/clear', { method:'POST' });
        STATE.context = res.items;
        toast('Cleared unpinned items');
        renderAll();
      } catch(e) { toast(e.message, 'err'); }
    }
  });
}

/* ---------- USERS & ROLES ---------- */
function renderUsers() {
  var wrap = document.getElementById('usersList');
  if (!wrap) return;
  if (!STATE.currentUser || STATE.currentUser.role !== 'admin') {
    wrap.innerHTML = '<div class="empty">Only admins can manage users.</div>';
    return;
  }
  if (!STATE.users.length) {
    wrap.innerHTML = '<div class="empty">No email/password accounts yet. Add your first admin account on the right!</div>';
    return;
  }
  wrap.innerHTML = STATE.users.map(function(u){
    var rCls = u.role === 'admin' ? 'b-blue' : (u.role === 'editor' ? 'b-green' : 'b-muted');
    return '<div class="list-item" style="cursor:default">' +
      '<div class="grow">' +
        '<div class="row"><strong>' + esc(u.name) + '</strong><span class="badge ' + rCls + '">' + esc(u.role) + '</span>' +
        (u.active ? '' : '<span class="badge b-red">Disabled</span>') + '</div>' +
        '<div style="font-size:12px;color:var(--muted);margin-top:4px">' + esc(u.email) + '</div>' +
        '<div style="font-size:11px;color:var(--dim);margin-top:3px">Last login: ' + esc(u.lastLoginAt ? fmtDate(u.lastLoginAt) : 'Never') + '</div>' +
      '</div>' +
      '<div class="row">' +
        '<select style="width:100px;padding:5px 7px" onchange="changeUserRole(\\'' + esc(u.id) + '\\',this.value)">' +
          '<option value="admin"' + (u.role === 'admin' ? ' selected' : '') + '>admin</option>' +
          '<option value="editor"' + (u.role === 'editor' ? ' selected' : '') + '>editor</option>' +
          '<option value="viewer"' + (u.role === 'viewer' ? ' selected' : '') + '>viewer</option>' +
        '</select>' +
        '<label class="switch"><input type="checkbox" ' + (u.active ? 'checked' : '') + ' onchange="toggleUserActive(\\'' + esc(u.id) + '\\',this.checked)" /></label>' +
        '<button class="btn btn-sm" onclick="resetUserPassword(\\'' + esc(u.id) + '\\')">Reset PW</button>' +
        '<button class="btn btn-sm btn-danger" onclick="deleteUser(\\'' + esc(u.id) + '\\')">Delete</button>' +
      '</div></div>';
  }).join('');
}

async function createUser() {
  var name = document.getElementById('usrName').value.trim();
  var email = document.getElementById('usrEmail').value.trim();
  var password = document.getElementById('usrPassword').value;
  var role = document.getElementById('usrRole').value;
  if (!name || !email || password.length < 8) return toast('Enter name, valid email, and password (8+ chars)', 'err');
  try {
    var res = await api('/api/users', { method:'POST', body: JSON.stringify({ name: name, email: email, password: password, role: role }) });
    STATE.users = res.users;
    document.getElementById('usrName').value = '';
    document.getElementById('usrEmail').value = '';
    document.getElementById('usrPassword').value = '';
    toast('User added: ' + email);
    renderAll();
  } catch(e) { toast(e.message, 'err'); }
}

async function changeUserRole(id, role) {
  try {
    var res = await api('/api/users/' + encodeURIComponent(id), { method:'PUT', body: JSON.stringify({ role: role }) });
    STATE.users = res.users;
    toast('Role updated to ' + role);
    renderAll();
  } catch(e) { toast(e.message, 'err'); refreshAll(); }
}

async function toggleUserActive(id, active) {
  try {
    var res = await api('/api/users/' + encodeURIComponent(id), { method:'PUT', body: JSON.stringify({ active: active }) });
    STATE.users = res.users;
    toast(active ? 'User enabled' : 'User disabled');
    renderAll();
  } catch(e) { toast(e.message, 'err'); refreshAll(); }
}

function resetUserPassword(id) {
  var u = STATE.users.find(function(x){ return x.id === id; });
  openModal({
    title: 'Reset Password',
    message: 'Set a new password for ' + (u ? u.email : 'this user') + '.',
    bodyHtml:
      '<div class="field"><label>New Password (minimum 8 characters)</label>' +
      '<input type="password" id="mNewPw" placeholder="Enter new strong password" autocomplete="new-password" /></div>' +
      '<div class="field"><label>Confirm Password</label>' +
      '<input type="password" id="mNewPw2" placeholder="Re-enter new password" autocomplete="new-password" /></div>',
    okText: 'Update Password',
    onConfirm: function() {
      var pw = document.getElementById('mNewPw').value;
      var pw2 = document.getElementById('mNewPw2').value;
      if (pw.length < 8) { setModalError('Password must be at least 8 characters.'); return false; }
      if (pw !== pw2) { setModalError('Passwords do not match.'); return false; }
      api('/api/users/' + encodeURIComponent(id), { method:'PUT', body: JSON.stringify({ password: pw }) })
        .then(function(res){ STATE.users = res.users; toast('Password reset successfully'); })
        .catch(function(e){ toast(e.message, 'err'); });
    }
  });
}

function deleteUser(id) {
  var u = STATE.users.find(function(x){ return x.id === id; });
  showConfirm({
    title: 'Delete User',
    message: 'Delete ' + (u ? u.email : 'this user') + ' permanently? Their active sessions will stop working immediately.',
    okText: 'Delete User',
    danger: true,
    onConfirm: async function() {
      try {
        var res = await api('/api/users/' + encodeURIComponent(id), { method:'DELETE' });
        STATE.users = res.users;
        toast('User deleted');
        renderAll();
      } catch(e) { toast(e.message, 'err'); }
    }
  });
}

/* ---------- SETTINGS & BRANDING ---------- */
function applyBrandingToChrome(s) {
  if (!s) return;
  var name = (s.brandName || 'Claude Calls You').trim();
  var sub = (s.brandSubtitle || 'Ecosystem Command Center').trim();
  var txt = (s.brandLogoText || 'CC').trim().slice(0, 4) || 'CC';
  var url = (s.brandLogoUrl || '').trim();
  var c1 = /^#[0-9a-fA-F]{3,8}$/.test(s.brandColor1 || '') ? s.brandColor1 : '#6366f1';
  var c2 = /^#[0-9a-fA-F]{3,8}$/.test(s.brandColor2 || '') ? s.brandColor2 : '#10b981';

  document.title = name + ' — Admin Dashboard';
  var sideName = document.getElementById('sideBrandName');
  var sideSub = document.getElementById('sideBrandSub');
  var sideLogo = document.getElementById('sideLogo');
  if (sideName) sideName.textContent = name;
  if (sideSub) sideSub.textContent = sub;
  if (sideLogo) {
    sideLogo.style.background = 'linear-gradient(135deg,' + c1 + ',' + c2 + ')';
    sideLogo.innerHTML = /^https?:\\/\\//i.test(url)
      ? '<img src="' + esc(url) + '" alt="' + esc(name) + '" style="width:100%;height:100%;object-fit:cover;border-radius:inherit" />'
      : esc(txt);
  }
}

function renderSettingsView() {
  var s = STATE.settings;
  if (!s) return;
  document.getElementById('setBrandName').value = s.brandName || 'Claude Calls You';
  document.getElementById('setBrandSub').value = s.brandSubtitle || 'Ecosystem Command Center';
  document.getElementById('setBrandLogoText').value = s.brandLogoText || 'CC';
  document.getElementById('setBrandLogoUrl').value = s.brandLogoUrl || '';
  document.getElementById('setBrandC1').value = /^#[0-9a-fA-F]{6}$/.test(s.brandColor1 || '') ? s.brandColor1 : '#6366f1';
  document.getElementById('setBrandC2').value = /^#[0-9a-fA-F]{6}$/.test(s.brandColor2 || '') ? s.brandColor2 : '#10b981';
  updateBrandPreview();
}

function updateBrandPreview() {
  var name = document.getElementById('setBrandName').value.trim() || 'Claude Calls You';
  var sub = document.getElementById('setBrandSub').value.trim();
  var txt = document.getElementById('setBrandLogoText').value.trim().slice(0, 4) || 'CC';
  var url = document.getElementById('setBrandLogoUrl').value.trim();
  var c1 = document.getElementById('setBrandC1').value || '#6366f1';
  var c2 = document.getElementById('setBrandC2').value || '#10b981';
  document.getElementById('prevName').textContent = name;
  document.getElementById('prevSub').textContent = sub;
  var pl = document.getElementById('prevLogo');
  pl.style.background = 'linear-gradient(135deg,' + c1 + ',' + c2 + ')';
  pl.innerHTML = /^https?:\\/\\//i.test(url)
    ? '<img src="' + esc(url) + '" alt="' + esc(name) + '" style="width:100%;height:100%;object-fit:cover;border-radius:inherit" />'
    : esc(txt);
}

function applyBrandPreset(c1, c2) {
  document.getElementById('setBrandC1').value = c1;
  document.getElementById('setBrandC2').value = c2;
  updateBrandPreview();
}

function resetBrandDefaults() {
  document.getElementById('setBrandName').value = 'Claude Calls You';
  document.getElementById('setBrandSub').value = 'Ecosystem Command Center';
  document.getElementById('setBrandLogoText').value = 'CC';
  document.getElementById('setBrandLogoUrl').value = '';
  document.getElementById('setBrandC1').value = '#6366f1';
  document.getElementById('setBrandC2').value = '#10b981';
  updateBrandPreview();
}

async function saveBrandSettings() {
  var patch = {
    brandName: document.getElementById('setBrandName').value.trim() || 'Claude Calls You',
    brandSubtitle: document.getElementById('setBrandSub').value.trim(),
    brandLogoText: document.getElementById('setBrandLogoText').value.trim().slice(0, 4) || 'CC',
    brandLogoUrl: document.getElementById('setBrandLogoUrl').value.trim(),
    brandColor1: document.getElementById('setBrandC1').value,
    brandColor2: document.getElementById('setBrandC2').value
  };
  try {
    var res = await api('/api/settings', { method:'PUT', body: JSON.stringify(patch) });
    STATE.settings = res.settings;
    applyBrandingToChrome(STATE.settings);
    toast('Branding saved live!');
  } catch(e) { toast(e.message, 'err'); }
}

/* ---------- API & SECURITY ---------- */
function renderApi() {
  var key = (STATE.integrations && STATE.integrations.integrationKey) || '';
  document.getElementById('apiKeyVal').value = key;
  document.getElementById('apiTriggerCurl').textContent =
    'curl -X POST "' + STATE.workerOrigin + '/api/integrations/trigger" \\\\\\n' +
    '  -H "Content-Type: application/json" \\\\\\n' +
    '  -H "X-API-Key: ' + key + '" \\\\\\n' +
    '  -d \\'{"source":"n8n","agendaId":"' + ((STATE.settings && STATE.settings.activeAgendaId) || 'default-checkin') + '","extraContext":"Reminder: post reel at 6pm"}\\'';
  document.getElementById('apiContextCurl').textContent =
    'curl -X POST "' + STATE.workerOrigin + '/api/context" \\\\\\n' +
    '  -H "Content-Type: application/json" \\\\\\n' +
    '  -H "X-API-Key: ' + key + '" \\\\\\n' +
    '  -d \\'{"source":"youtube","title":"Top comment","content":"Viewer asked for n8n template"}\\'';
  document.getElementById('apiCallsCurl').textContent =
    'curl "' + STATE.workerOrigin + '/api/calls" -H "X-API-Key: ' + key + '"';
}

function rotateApiKey() {
  showConfirm({
    title: 'Rotate Integration API Key',
    message: 'Existing n8n, Telegram, Instagram, and webhook callers using the old key will stop working until updated.',
    okText: 'Rotate Key',
    danger: true,
    onConfirm: async function() {
      try {
        var res = await api('/api/integrations/rotate-key', { method:'POST' });
        STATE.integrations = res.integrations;
        toast('New integration key generated');
        renderAll();
      } catch(e) { toast(e.message, 'err'); }
    }
  });
}

async function exportBackup() {
  try {
    var data = await api('/api/backup');
    var blob = new Blob([JSON.stringify(data, null, 2)], { type:'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'claude-calls-backup-' + new Date().toISOString().slice(0,10) + '.json';
    a.click();
    toast('Backup downloaded');
  } catch(e) { toast(e.message, 'err'); }
}

async function importBackup(ev) {
  var file = ev.target.files && ev.target.files[0];
  if (!file) return;
  try {
    var text = await file.text();
    var json = JSON.parse(text);
    await api('/api/backup', { method:'POST', body: JSON.stringify(json) });
    toast('Backup restored!');
    refreshAll();
  } catch(e) { toast('Import failed: ' + e.message, 'err'); }
}

async function logout() {
  await fetch('/api/auth/logout', { method:'POST' });
  location.reload();
}

refreshAll();
</script>
</body>
</html>`;
}
