
import { $, $$, uid, fmtDate, monthName, createToast, ensureQRCode, sha256Hex } from './utils.js';
import { getAll, set, del, get, indexGetAll } from './idb.js';
import { dbDecInventory } from './inventory.js';

let currentEntry = null;
let currentUser = null;

export function setCurrentUser(u){ currentUser = u; }

export async function listEntries(render){
  const entries = await getAll('entries');
  entries.sort((a,b)=> (b.fecha||'').localeCompare(a.fecha||''));
  render(entries);
}

function canEdit(entry){
  if (!currentUser) return false;
  if (currentUser.rol === 'Admin') return true;
  return entry.ownerId === currentUser.id;
}

export function renderEntryRow(e){
  const tr = document.createElement('tr');
  tr.innerHTML = `<td>${e.fecha||''}</td>
    <td>${e.mes||''}</td>
    <td>${e.numeroPractica||''}</td>
    <td>${e.titulo||''}</td>
    <td><span class="badge">${e.estado||'Borrador'}</span></td>
    <td>${e.ownerName||''}</td>
    <td class="right">
      <button class="btn" data-act="edit">Editar</button>
      <button class="btn" data-act="report">Reporte</button>
    </td>`;
  tr.querySelector('[data-act="edit"]').onclick = ()=> openEntryForm(e);
  tr.querySelector('[data-act="report"]').onclick = ()=> openReport(e);
  return tr;
}

export function buildEntryForm(e){
  const isNew = !e;
  const entry = e || {
    id: uid('entry-'),
    fecha: fmtDate(new Date()),
    mes: monthName(new Date()),
    numeroPractica: '',
    estado: 'Borrador',
    titulo: '',
    analista: currentUser?.nombre || '',
    metodo: '', muestraId:'',
    temp:'', humedad:'', equipo:'',
    controles:{positivo:'',negativo:'',blanco:''},
    observaciones:'',
    resultados:[],
    materiales:[],
    imagenes:[],
    signatures:{},
    ownerId: currentUser?.id || '',
    ownerName: currentUser?.nombre || '',
    audit:[]
  };
  currentEntry = entry;
  const el = $('#entry-form');
  el.classList.remove('hide');
  el.innerHTML = `
  <div class="grid cols-3">
    <div><label>Fecha</label><input type="date" id="en-fecha" value="${entry.fecha||''}"></div>
    <div><label>Mes</label><input id="en-mes" value="${entry.mes||''}"></div>
    <div><label>N° práctica</label><input type="number" id="en-num" value="${entry.numeroPractica||''}"></div>
    <div><label>Estado</label>
      <select id="en-estado">
        <option ${entry.estado==='Borrador'?'selected':''}>Borrador</option>
        <option ${entry.estado==='Firmado'?'selected':''}>Firmado</option>
        <option ${entry.estado==='Aprobado'?'selected':''}>Aprobado</option>
      </select>
    </div>
    <div><label>Título</label><input id="en-titulo" value="${entry.titulo||''}"></div>
    <div><label>Analista</label><input id="en-analista" value="${entry.analista||''}"></div>
    <div><label>Método</label><input id="en-metodo" value="${entry.metodo||''}"></div>
    <div><label>Muestra ID</label><input id="en-muestra" value="${entry.muestraId||''}"></div>
    <div><label>Temp (°C)</label><input id="en-temp" value="${entry.temp||''}"></div>
    <div><label>Humedad (%)</label><input id="en-hum" value="${entry.humedad||''}"></div>
    <div><label>Equipo</label><input id="en-equipo" value="${entry.equipo||''}"></div>
    <div><label>Controles (positivo)</label><input id="en-cpos" value="${entry.controles?.positivo||''}"></div>
    <div><label>Controles (negativo)</label><input id="en-cneg" value="${entry.controles?.negativo||''}"></div>
    <div><label>Controles (blanco)</label><input id="en-cbla" value="${entry.controles?.blanco||''}"></div>
  </div>
  <div class="mt-3"><label>Observaciones</label><textarea id="en-obs">${entry.observaciones||''}</textarea></div>

  <h4 class="mt-4">Resultados</h4>
  <div class="right"><button class="btn" id="en-add-res">Agregar fila</button></div>
  <table class="table"><thead><tr><th>Parámetro</th><th>Unidad</th><th>Valor</th><th>Límite</th><th></th></tr></thead>
    <tbody id="en-res"></tbody></table>

  <h4 class="mt-4">Materiales usados</h4>
  <div class="right"><button class="btn" id="en-add-mat">Agregar material</button></div>
  <table class="table"><thead><tr><th>Nombre</th><th>Cantidad</th><th>Unidad</th><th></th></tr></thead>
    <tbody id="en-mat"></tbody></table>

  <h4 class="mt-4">Imágenes adjuntas</h4>
  <input type="file" id="en-img" accept="image/*" multiple>
  <div id="en-imgs" class="row mt-2"></div>

  <h4 class="mt-4">Firmas</h4>
  <div class="grid cols-3">
    ${renderSignatureBox('elaboro','Analista', entry.signatures?.elaboro)}
    ${renderSignatureBox('reviso','Revisor', entry.signatures?.reviso)}
    ${renderSignatureBox('aprobo','Aprobador', entry.signatures?.aprobo)}
  </div>

  <div class="flex right gap-2 mt-4">
    <button class="btn" id="en-cancel">Cerrar</button>
    <button class="btn primary" id="en-save">Guardar</button>
  </div>
  `;

  // resultados
  const resT = $('#en-res');
  function renderRes(){
    resT.innerHTML = '';
    (entry.resultados||[]).forEach((r,idx)=>{
      const tr = document.createElement('tr');
      tr.innerHTML = `<td><input value="${r.param||''}" data-k="param"></td>
      <td><input value="${r.unidad||''}" data-k="unidad"></td>
      <td><input value="${r.valor||''}" data-k="valor"></td>
      <td><input value="${r.limite||''}" data-k="limite"></td>
      <td><button class="btn danger" data-act="rm">✕</button></td>`;
      tr.oninput = (ev)=>{
        const inp = ev.target.closest('input');
        if (!inp) return;
        entry.resultados[idx][inp.dataset.k] = inp.value;
      };
      tr.querySelector('[data-act="rm"]').onclick = ()=>{ entry.resultados.splice(idx,1); renderRes(); };
      resT.appendChild(tr);
    });
  }
  $('#en-add-res').onclick = ()=>{ entry.resultados.push({param:'',unidad:'',valor:'',limite:''}); renderRes(); };
  renderRes();

  // materiales
  const matT = $('#en-mat');
  function renderMat(){
    matT.innerHTML = '';
    (entry.materiales||[]).forEach((m,idx)=>{
      const tr = document.createElement('tr');
      tr.innerHTML = `<td><input value="${m.nombre||''}" data-k="nombre" list="inv-names"></td>
      <td><input type="number" value="${m.cantidad||''}" data-k="cantidad"></td>
      <td><input value="${m.unidad||''}" data-k="unidad"></td>
      <td><button class="btn danger" data-act="rm">✕</button></td>`;
      tr.oninput = (ev)=>{
        const inp = ev.target.closest('input'); if (!inp) return;
        entry.materiales[idx][inp.dataset.k] = inp.type==='number' ? Number(inp.value) : inp.value;
      };
      tr.querySelector('[data-act="rm"]').onclick = ()=>{ entry.materiales.splice(idx,1); renderMat(); };
      matT.appendChild(tr);
    });
  }
  $('#en-add-mat').onclick = ()=>{ entry.materiales.push({id:'',nombre:'',unidad:'',cantidad:0}); renderMat(); };
  renderMat();

  // images
  $('#en-img').onchange = async (ev)=>{
    const files = Array.from(ev.target.files||[]);
    for (const f of files){
      const id = uid('img-');
      const buf = await f.arrayBuffer();
      const worker = new Worker('image-worker.js');
      const maxSize = 1600;
      const quality = 0.8;
      const result = await new Promise((resolve, reject)=>{
        worker.onmessage = (e)=> resolve(e.data);
        worker.onerror = reject;
        worker.postMessage({buffer:buf, type:f.type, maxSize, quality}, [buf]);
      });
      // Save to images store
      const blob = new Blob([result.buffer], {type: result.type || 'image/jpeg'});
      await set('images', {id, blob});
      entry.imagenes.push(id);
      const img = document.createElement('img');
      img.src = URL.createObjectURL(blob);
      img.style.maxWidth = '160px'; img.style.borderRadius='8px'; img.style.border='1px solid #1a2140'; img.title = id;
      $('#en-imgs').appendChild(img);
    }
  };

  // signatures
  $$('#entry-form [data-role]').forEach(btn=>{
    btn.onclick = ()=> openSignature(entry, btn.dataset.kind, btn.dataset.role);
  });

  // close/save
  $('#en-cancel').onclick = ()=> { $('#entry-form').classList.add('hide'); };
  $('#en-save').onclick = async ()=>{
    // collect fields
    entry.fecha = $('#en-fecha').value || fmtDate(new Date());
    entry.mes = $('#en-mes').value || monthName(entry.fecha);
    entry.numeroPractica = Number($('#en-num').value||0);
    entry.estado = $('#en-estado').value;
    entry.titulo = $('#en-titulo').value;
    entry.analista = $('#en-analista').value;
    entry.metodo = $('#en-metodo').value;
    entry.muestraId = $('#en-muestra').value;
    entry.temp = $('#en-temp').value;
    entry.humedad = $('#en-hum').value;
    entry.equipo = $('#en-equipo').value;
    entry.controles = {positivo:$('#en-cpos').value, negativo:$('#en-cneg').value, blanco:$('#en-cbla').value};
    // audit
    entry.audit.push({ts:new Date().toISOString(), user: currentUser?.nombre||'Invitado', action:'guardar', details:{}});

    // auto stock discount only once per saved entry version (simple approach: always discount on save based on a "applied" flag stored in material row)
    for (const m of entry.materiales){
      if (!m._discountApplied && m.nombre && m.cantidad>0){
        await dbDecInventory(m.nombre, m.cantidad);
        m._discountApplied = true;
      }
    }

    await set('entries', entry);
    createToast('Entrada guardada');
    document.dispatchEvent(new CustomEvent('entries:changed'));
  };
}

function renderSignatureBox(kind, role, signed){
  const label = {'elaboro':'Elaboró','reviso':'Revisó','aprobo':'Aprobó'}[kind];
  const info = signed ? `<div><small>${signed.nombre} (${signed.rol})</small><br/><small>${new Date(signed.ts).toLocaleString()}</small></div><img src="${signed.image}" style="max-width:100%;background:white;border-radius:8px;border:1px solid #1a2140">`
                      : `<div class="badge">Sin firma</div>`;
  return `<div class="card">
    <div class="flex gap-2 center" style="justify-content:space-between">
      <strong>${label}</strong>
      <button class="btn" data-role="${role}" data-kind="${kind}">Firmar</button>
    </div>
    <div class="mt-2">${info}</div>
  </div>`;
}

function openSignature(entry, kind, roleReq){
  // Permissions
  if (!currentUser){ createToast('Inicia sesión para firmar'); return; }
  if (!(currentUser.rol === roleReq || currentUser.rol === 'Admin')){
    createToast('No tienes permiso para esta firma'); return;
  }
  // Modal simple via prompt-like UI
  const modal = document.createElement('div');
  modal.className = 'modal open';
  modal.innerHTML = `<div class="panel">
    <h3>Firma (${kind})</h3>
    <label>Confirma tu PIN</label>
    <input id="sig-pin" type="password" class="mb-2" />
    <canvas id="sig-pad" width="500" height="180" style="background:white;border-radius:8px;border:1px solid #1a2140"></canvas>
    <div class="flex right gap-2 mt-3">
      <button class="btn" id="sig-clear">Borrar</button>
      <button class="btn primary" id="sig-ok">Firmar</button>
      <button class="btn" id="sig-cancel">Cancelar</button>
    </div>
  </div>`;
  document.body.appendChild(modal);
  const pad = modal.querySelector('#sig-pad');
  const ctx = pad.getContext('2d');
  ctx.strokeStyle = '#000'; ctx.lineWidth=2;
  let drawing=false, lx=0, ly=0;
  function start(e){ drawing=true; const r=pad.getBoundingClientRect(); const x=(e.touches?e.touches[0].clientX:e.clientX)-r.left; const y=(e.touches?e.touches[0].clientY:e.clientY)-r.top; lx=x; ly=y; }
  function move(e){ if(!drawing) return; const r=pad.getBoundingClientRect(); const x=(e.touches?e.touches[0].clientX:e.clientX)-r.left; const y=(e.touches?e.touches[0].clientY:e.clientY)-r.top; ctx.beginPath(); ctx.moveTo(lx,ly); ctx.lineTo(x,y); ctx.stroke(); lx=x; ly=y; }
  function end(){ drawing=false; }
  pad.addEventListener('mousedown', start); pad.addEventListener('mousemove', move); window.addEventListener('mouseup', end);
  pad.addEventListener('touchstart', start); pad.addEventListener('touchmove', move); window.addEventListener('touchend', end);
  modal.querySelector('#sig-clear').onclick = ()=>{ ctx.clearRect(0,0,pad.width,pad.height); };
  modal.querySelector('#sig-cancel').onclick = ()=> modal.remove();
  modal.querySelector('#sig-ok').onclick = async ()=>{
    const pin = modal.querySelector('#sig-pin').value||'';
    // Validate PIN (serverless): compare hash
    const users = await getAll('users');
    const me = users.find(u=>u.id===currentUser.id);
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(me.salt + pin));
    const hex = [...new Uint8Array(hash)].map(b=>b.toString(16).padStart(2,'0')).join('');
    if (hex !== me.pinHash){ createToast('PIN inválido'); return; }
    // create image
    const dataURL = pad.toDataURL('image/png');
    // compute content hash (optional): hash of JSON sans signatures
    const clone = structuredClone(entry);
    clone.signatures = {...clone.signatures, [kind]: undefined};
    const contentHash = await sha256Hex(JSON.stringify(clone));
    entry.signatures = entry.signatures || {};
    entry.signatures[kind] = {
      userId: me.id, nombre: me.nombre, rol: me.rol, ts: new Date().toISOString(),
      image: dataURL, hash: contentHash
    };
    // Update status transitions
    if (kind==='reviso') entry.estado = 'Firmado';
    if (kind==='aprobo') entry.estado = 'Aprobado';
    await set('entries', entry);
    document.dispatchEvent(new CustomEvent('entries:changed'));
    createToast('Firmado');
    modal.remove();
  };
}

async function openReport(entry){
  const w = window.open('', '_blank');
  if (!w){ alert('Permitir popups para ver el reporte'); return; }
  // Build report HTML
  await ensureQRCode();
  const idText = entry.id;
  const canvas = document.createElement('canvas');
  await window.QRCode.toCanvas(canvas, idText, {margin:1, scale:6});
  const qrData = canvas.toDataURL('image/png');

  function sigBlock(sig, label){
    if (!sig) return `<div><strong>${label}:</strong> _____________________</div>`;
    return `<div><strong>${label}:</strong><br/><img src="${sig.image}" style="max-width:220px;background:white;border:1px solid #ccc"></div>`;
  }

  // Validate hash (optional)
  let validity = 'N/A';
  if (entry.signatures?.aprobo || entry.signatures?.reviso || entry.signatures?.elaboro){
    const clone = structuredClone(entry);
    // keep the signature object but ignore hashes during recompute by setting to undefined
    clone.signatures = {...clone.signatures};
    if (clone.signatures.elaboro) clone.signatures.elaboro.hash = undefined;
    if (clone.signatures.reviso) clone.signatures.reviso.hash = undefined;
    if (clone.signatures.aprobo) clone.signatures.aprobo.hash = undefined;
    const recompute = await sha256Hex(JSON.stringify(clone));
    const target = entry.signatures.aprobo?.hash || entry.signatures.reviso?.hash || entry.signatures.elaboro?.hash;
    validity = (target && target === recompute) ? 'válida' : 'alterada';
  }

  const html = `<!doctype html>
<html><head><meta charset="utf-8"><title>Reporte/CoA</title>
  <style>
    body{font-family:system-ui,Segoe UI,Roboto,Helvetica,Arial,sans-serif;padding:24px; color:#111}
    h1,h2,h3{margin:0 0 8px 0}
    table{width:100%;border-collapse:collapse;margin:8px 0}
    th,td{border:1px solid #999;padding:6px 8px;font-size:14px}
    .sig{display:flex;gap:16px}
    .muted{color:#555}
    .grid{display:grid;grid-template-columns:1fr 1fr;gap:10px}
    .right{text-align:right}
  </style>
</head>
<body>
  <h1>Certificado de Análisis (CoA)</h1>
  <div class="muted">ID: ${entry.id} &nbsp;|&nbsp; Estado: ${entry.estado} &nbsp;|&nbsp; Validez: ${validity}</div>
  <div class="grid">
    <div>
      <h3>Datos</h3>
      <table>
        <tr><th>Fecha</th><td>${entry.fecha||''}</td></tr>
        <tr><th>N° práctica</th><td>${entry.numeroPractica||''}</td></tr>
        <tr><th>Título</th><td>${entry.titulo||''}</td></tr>
        <tr><th>Analista</th><td>${entry.analista||''}</td></tr>
        <tr><th>Método</th><td>${entry.metodo||''}</td></tr>
        <tr><th>Muestra</th><td>${entry.muestraId||''}</td></tr>
        <tr><th>Condiciones</th><td>T:${entry.temp||''} °C, H:${entry.humedad||''}%</td></tr>
        <tr><th>Equipo</th><td>${entry.equipo||''}</td></tr>
        <tr><th>Controles</th><td>+ ${entry.controles?.positivo||''} / - ${entry.controles?.negativo||''} / blanco ${entry.controles?.blanco||''}</td></tr>
      </table>
    </div>
    <div class="right"><img src="${qrData}" alt="QR"></div>
  </div>

  <h3>Resultados</h3>
  <table><thead><tr><th>Parámetro</th><th>Unidad</th><th>Valor</th><th>Límite</th></tr></thead>
  <tbody>
    ${(entry.resultados||[]).map(r=>`<tr><td>${r.param||''}</td><td>${r.unidad||''}</td><td>${r.valor||''}</td><td>${r.limite||''}</td></tr>`).join('')}
  </tbody></table>

  <h3>Materiales usados</h3>
  <table><thead><tr><th>Nombre</th><th>Cantidad</th><th>Unidad</th></tr></thead>
  <tbody>
    ${(entry.materiales||[]).map(m=>`<tr><td>${m.nombre||''}</td><td>${m.cantidad||''}</td><td>${m.unidad||''}</td></tr>`).join('')}
  </tbody></table>

  <h3>Observaciones</h3>
  <div>${(entry.observaciones||'').replace(/</g,'&lt;')}</div>

  <h3>Firmas</h3>
  <div class="sig">
    ${sigBlock(entry.signatures?.elaboro, 'Elaboró')}
    ${sigBlock(entry.signatures?.reviso, 'Revisó')}
    ${sigBlock(entry.signatures?.aprobo, 'Aprobó')}
  </div>

  <p class="muted">Generado: ${new Date().toLocaleString()}</p>
  <script>window.print()</script>
</body></html>`;

  w.document.write(html);
  w.document.close();
}

// Public API
export function openEntryForm(e){
  if (e && !canEdit(e)) { createToast('Solo el propietario o Admin pueden editar'); return; }
  buildEntryForm(e);
}

export async function saveEntry(entry){
  await set('entries', entry);
}

export async function deleteEntry(id){
  if (!confirm('¿Borrar entrada?')) return;
  await del('entries', id);
  document.dispatchEvent(new CustomEvent('entries:changed'));
}
