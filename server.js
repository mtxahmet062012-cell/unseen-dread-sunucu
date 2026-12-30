const http = require('http');
const { WebSocketServer } = require('ws');

const odalar = new Map();

// Test sayfası: sahte 2. oyuncu
const sayfa = `<meta charset="utf-8"><meta name="viewport" content="width=device-width">
<input id="k" maxlength="5" placeholder="ODA KODU"> <button onclick="katil()">KATIL</button>
<p id="s"></p>
<script>
let w;
function katil() {
  if (w) w.close();
  w = new WebSocket('wss://' + location.host);
  w.onopen = () => w.send(JSON.stringify({ t: 'katil', kod: k.value }));
  w.onmessage = (e) => { s.textContent = e.data; };
}
</script>`;
const web = http.createServer((istek, cevap) => {
  cevap.setHeader('Content-Type', 'text/html; charset=utf-8');
  cevap.end(sayfa);
});
const wss = new WebSocketServer({ server: web, maxPayload: 16384 });

function gonder(ws, mesaj) {
  if (ws.readyState === 1) ws.send(JSON.stringify(mesaj));
}

function yeniKod() {
  const harfler = 'ABCDEFGHJKLMNPRSTUVYZ23456789';
  let kod;
  do {
    kod = '';
    for (let i = 0; i < 5; i++) kod += harfler[Math.floor(Math.random() * harfler.length)];
  } while (odalar.has(kod));
  return kod;
}

wss.on('connection', (ws) => {
  ws.canli = true;
  ws.on('pong', () => { ws.canli = true; });
  ws.on('error', () => {});

  ws.on('message', (ham) => {
    let m;
    try { m = JSON.parse(ham); } catch { return; }
    if (!m) return;

    if (m.t === 'kur' && !ws.kod) {
      ws.kod = yeniKod();
      ws.no = 1;
      odalar.set(ws.kod, { sonNo: 1, oyuncular: new Map([[1, ws]]) });
      gonder(ws, { t: 'oda', kod: ws.kod, no: 1 });
    } else if (m.t === 'katil' && !ws.kod) {
      const kod = String(m.kod).trim().toUpperCase();
      const oda = odalar.get(kod);
      if (!oda) return gonder(ws, { t: 'hata', neden: 'oda_yok' });
      if (oda.oyuncular.size >= 4) return gonder(ws, { t: 'hata', neden: 'oda_dolu' });
      ws.kod = kod;
      ws.no = ++oda.sonNo;
      gonder(ws, { t: 'katildi', kod, no: ws.no, digerleri: [...oda.oyuncular.keys()] });
      oda.oyuncular.forEach((o) => gonder(o, { t: 'geldi', no: ws.no }));
      oda.oyuncular.set(ws.no, ws);
    } else if (m.t === 'veri') {
      const oda = odalar.get(ws.kod);
      if (!oda) return;
      oda.oyuncular.forEach((o, no) => {
        if (no !== ws.no && (!m.kime || m.kime === no)) {
          gonder(o, { t: 'veri', kimden: ws.no, veri: m.veri });
        }
      });
    }
  });

  ws.on('close', () => {
    const oda = odalar.get(ws.kod);
    if (!oda) return;
    oda.oyuncular.delete(ws.no);
    if (ws.no === 1) {
      odalar.delete(ws.kod);
      oda.oyuncular.forEach((o) => { gonder(o, { t: 'kapandi' }); o.close(); });
    } else {
      oda.oyuncular.forEach((o) => gonder(o, { t: 'gitti', no: ws.no }));
    }
  });
});

setInterval(() => {
  wss.clients.forEach((ws) => {
    if (!ws.canli) return ws.terminate();
    ws.canli = false;
    ws.ping();
  });
}, 30000);

web.listen(process.env.PORT || 3000);

      
