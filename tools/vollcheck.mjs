// Komplett-Test der Tafel in unsichtbarem Edge: jedes Element, jeder Einstellungs-Dialog, jede Vorlage.
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
// Aufruf: node tools/vollcheck.mjs <breite> <höhe> <name> [start,dialoge,vorlagen,fenster]  (Bilder in %TEMP%\\vc)
// Braucht: python -m http.server 8935 im Projektordner
const SP = tmpdir();
const [W = '1366', H = '768', name = 'desktop', shots = ''] = process.argv.slice(2);
mkdirSync(SP + '\\vc', { recursive: true });
const port = 9300 + Math.floor(Math.random() * 400);
const edge = spawn('C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', ['--headless=new', '--disable-gpu', '--no-first-run',
  '--user-data-dir=' + SP + '\\edge-vc-' + port, '--remote-debugging-port=' + port, '--window-size=' + W + ',' + H, '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let ws, id = 0; const pend = new Map(); let errs = [];
const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pend.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expr) => { const r = await send('Runtime.evaluate', { expression: '(async()=>{' + expr + '})()', awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception?.description || r.exceptionDetails.text).slice(0, 300)); return r.result.value; };
const shot = async f => { const s = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(SP + '\\vc\\' + name + '-' + f + '.png', Buffer.from(s.data, 'base64')); };
try {
  let t; for (let i = 0; i < 40 && !t; i++) { await sleep(400); try { t = (await (await fetch('http://127.0.0.1:' + port + '/json')).json()).find(x => x.type === 'page'); } catch {} }
  ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
  ws.onmessage = e => { const m = JSON.parse(e.data);
    if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.rej(new Error(m.error.message)) : p.res(m.result); }
    if (m.method === 'Runtime.exceptionThrown') errs.push('AUSNAHME ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text).split('\n').slice(0, 2).join(' ').slice(0, 220));
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errs.push('KONSOLE ' + m.params.args.map(a => a.value || a.description || '').join(' ').slice(0, 220)); };
  await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: +W, height: +H, deviceScaleFactor: 1, mobile: +W < 600 });
  await send('Page.navigate', { url: 'http://127.0.0.1:8935/index.html' }); await sleep(5000);
  const take = () => { const e = errs; errs = []; return [...new Set(e)]; };
  console.log('START', take());
  if (shots.includes('start')) await shot('start');
  await ev("window.confirm=()=>true; window.alert=()=>{}; window.prompt=()=>null; window.openLoginModal0=openLoginModal; setEditMode(true);");
  const types = await ev('return Object.keys(REGISTRY)');
  console.log('ELEMENTE', types.length);
  for (const ty of types) {
    let r; try {
      r = await ev(`document.querySelectorAll('.modal-overlay').forEach(x=>x.remove()); const b=createBoard('T-${ty}'); b.widgets=[]; const ok=addWidget('${ty}'); await new Promise(r=>setTimeout(r,350));
        const w=APP.activeBoard().widgets[0]; if(!w) return {fehlt:true, ok:String(ok), dialog: !!document.querySelector('.modal-overlay')};
        document.querySelectorAll('.modal-overlay').forEach(x=>x.remove());
        const el=document.querySelector('[data-id="'+w.id+'"],[data-wid="'+w.id+'"],#w-'+w.id)||document.querySelector('.widget'); const bd=el&&el.querySelector('.widget-body');
        const o={}; if(!el) o.keinElement=true; if(bd){ if(bd.scrollHeight>bd.clientHeight+3) o.hoch=bd.scrollHeight+'/'+bd.clientHeight; if(bd.scrollWidth>bd.clientWidth+3) o.breit=bd.scrollWidth+'/'+bd.clientWidth; if(!bd.innerText.trim() && !bd.querySelector('svg,img,canvas,input,button,video,iframe')) o.leer=true; const tx=bd.innerText; if(/undefined|NaN|\\[object/.test(tx)) o.text=tx.slice(0,60); }
        let se=null; try { openWidgetSettings(w.id); } catch(e){ se=e.message; } await new Promise(r=>setTimeout(r,300));
        const m=document.querySelector('.modal-overlay .modal'); if(se) o.dialogFehler=se; if(m){ const tx=m.innerText; if(/undefined|NaN|\\[object/.test(tx)) o.dialogText=tx.match(/.{0,20}(undefined|NaN|\\[object).{0,20}/)[0]; if(m.scrollWidth>m.clientWidth+3) o.dialogBreit=m.scrollWidth+'/'+m.clientWidth; const em=(tx.match(/[\\u{1F300}-\\u{1FAFF}\\u{2600}-\\u{27BF}]/gu)||[]).length; if(em) o.emojis=em; } else o.keinDialog=true;
        return o;`);
    } catch (e) { r = { ABSTURZ: e.message }; }
    const e = take(); if (Object.keys(r).length || e.length) console.log(ty.padEnd(13), JSON.stringify(r), e.length ? e : '');
    if (shots.includes('dialoge')) await shot('dlg-' + ty);
    await ev(`document.querySelectorAll('.modal-overlay').forEach(x=>x.remove()); APP.state.boards=APP.state.boards.filter(b=>!b.name.startsWith('T-')); APP.state.activeBoardId=APP.state.boards[0]?.id;`).catch(() => {});
  }
  const n = await ev('return BUILT_IN_TEMPLATES.map(t=>t.name)'); console.log('VORLAGEN', n.length);
  for (let i = 0; i < n.length; i++) {
    let r; try { r = await ev(`const b=createBoard('T-v'); applyTemplate(BUILT_IN_TEMPLATES[${i}],'replace'); await new Promise(r=>setTimeout(r,450)); document.querySelectorAll('.modal-overlay').forEach(x=>x.remove()); const o=[]; document.querySelectorAll('.widget').forEach(e=>{ const bd=e.querySelector('.widget-body'); const t=e.dataset.type; const rr=e.getBoundingClientRect(); if(rr.right>innerWidth+4) o.push(t+' rechts raus '+Math.round(rr.right)); if(bd&&bd.scrollHeight>bd.clientHeight+3) o.push(t+' hoch '+bd.scrollHeight+'/'+bd.clientHeight); if(bd&&/undefined|NaN|\\[object/.test(bd.innerText)) o.push(t+' TEXT'); }); return o;`); } catch (e) { r = ['ABSTURZ ' + e.message]; }
    const e = take(); if (r.length || e.length) console.log('  ' + n[i], JSON.stringify(r), e.length ? e : '');
    if (shots.includes('vorlagen')) await shot('tpl-' + String(i).padStart(2, '0'));
  }
  for (const f of ["openStartDialog('new')", 'openBgModal()', 'openExportModal()', 'openLoginModal()', "openLoginModal('register')", 'openNewPasswordModal()', 'openAiBoardGenerator()', 'openMoreMenu()', 'openWidgetMenu()', 'openDockCustomizer()', 'openBoardOverview()', 'openInstallHelp()', 'openResetDialog()', 'openTimetableFromMenu()', 'toggleKiPanel()', 'PHONE.toggle()']) {
    let r = ''; try { await ev("document.querySelectorAll('.modal-overlay').forEach(x=>x.remove());" + f + ';await new Promise(r=>setTimeout(r,900));'); r = await ev("const m=document.querySelector('.modal-overlay .modal, .modal-overlay>*'); return m && m.scrollWidth>m.clientWidth+3 ? 'zu breit '+m.scrollWidth+'/'+m.clientWidth : ''"); } catch (e) { r = 'ABSTURZ ' + e.message; }
    const e = take(); console.log('DIALOG', f, r || 'ok', e.length ? e : '');
    if (shots.includes('fenster')) await shot('win-' + f.replace(/\W+/g, '_'));
  }
} catch (e) { console.log('FEHLER', e.message); } finally { try { ws.close(); } catch {} spawn('taskkill', ['/F', '/T', '/PID', String(edge.pid)], { stdio: 'ignore' }); setTimeout(() => process.exit(0), 800); }
