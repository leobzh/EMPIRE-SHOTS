/**
 * EMPIRE SHOTS — Serveur Node.js (zéro dépendance)
 * Lance avec : node server.js
 * Accès : http://localhost:3000
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = 3000;
const ROOT = __dirname;
const IMAGES_DIR = path.join(ROOT, 'Images');
const DATA_FILE = path.join(ROOT, 'Infos', 'data.json');

// Assure que les dossiers existent
if (!fs.existsSync(IMAGES_DIR)) fs.mkdirSync(IMAGES_DIR, { recursive: true });
if (!fs.existsSync(path.join(ROOT, 'Infos'))) fs.mkdirSync(path.join(ROOT, 'Infos'), { recursive: true });
if (!fs.existsSync(DATA_FILE)) fs.writeFileSync(DATA_FILE, JSON.stringify({ photos: [] }, null, 2));

// ——— Helpers ———

function readData() {
  try { return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')); }
  catch { return { photos: [] }; }
}

function writeData(data) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2), 'utf8');
}

function mime(ext) {
  return { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif' }[ext.toLowerCase()] || 'application/octet-stream';
}

function sendJSON(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
  res.end(body);
}

function sendFile(res, filePath) {
  const ext = path.extname(filePath);
  fs.readFile(filePath, (err, data) => {
    if (err) { res.writeHead(404); res.end('Not found'); return; }
    const ct = ext === '.html' ? 'text/html' : ext === '.js' ? 'application/javascript' : ext === '.css' ? 'text/css' : mime(ext);
    res.writeHead(200, { 'Content-Type': ct });
    res.end(data);
  });
}

// Parse multipart/form-data sans dépendances externes
function parseMultipart(req, callback) {
  const chunks = [];
  req.on('data', c => chunks.push(c));
  req.on('end', () => {
    const buf = Buffer.concat(chunks);
    const ct = req.headers['content-type'] || '';
    const boundaryMatch = ct.match(/boundary=(.+)$/);
    if (!boundaryMatch) return callback(null, {});

    const boundary = Buffer.from('--' + boundaryMatch[1]);
    const fields = {};
    let file = null;

    // Split par boundary
    let start = 0;
    const parts = [];
    while (true) {
      const idx = buf.indexOf(boundary, start);
      if (idx === -1) break;
      if (start > 0) parts.push(buf.slice(start, idx - 2)); // -2 pour \r\n
      start = idx + boundary.length + 2; // +2 pour \r\n
    }

    for (const part of parts) {
      if (part.length < 4) continue;
      const headerEnd = part.indexOf('\r\n\r\n');
      if (headerEnd === -1) continue;
      const headerStr = part.slice(0, headerEnd).toString();
      const body = part.slice(headerEnd + 4);

      const nameMatch = headerStr.match(/name="([^"]+)"/);
      const filenameMatch = headerStr.match(/filename="([^"]+)"/);
      if (!nameMatch) continue;
      const name = nameMatch[1];

      if (filenameMatch) {
        const filename = filenameMatch[1];
        const ctMatch = headerStr.match(/Content-Type:\s*(.+)/i);
        file = { fieldname: name, filename, data: body, contentType: ctMatch ? ctMatch[1].trim() : 'application/octet-stream' };
      } else {
        fields[name] = body.toString().trim();
      }
    }
    callback(file, fields);
  });
}

// ——— Router ———

const server = http.createServer((req, res) => {
  // CORS preflight
  if (req.method === 'OPTIONS') {
    res.writeHead(204, { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET,POST,DELETE,OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' });
    return res.end();
  }

  const url = new URL(req.url, `http://localhost:${PORT}`);
  const pathname = url.pathname;

  // ——— Servir les fichiers statiques ———

  // Page principale
  if (req.method === 'GET' && pathname === '/') {
    return sendFile(res, path.join(ROOT, 'index.html'));
  }

  // Images du dossier Images/
  if (req.method === 'GET' && pathname.startsWith('/Images/')) {
    const imgPath = path.join(ROOT, pathname);
    if (!imgPath.startsWith(IMAGES_DIR)) { res.writeHead(403); return res.end(); }
    return sendFile(res, imgPath);
  }

  // ——— API ———

  // GET /api/photos — liste toutes les photos
  if (req.method === 'GET' && pathname === '/api/photos') {
    const data = readData();
    return sendJSON(res, 200, data.photos);
  }

  // POST /api/photos — upload une nouvelle photo
  if (req.method === 'POST' && pathname === '/api/photos') {
    parseMultipart(req, (file, fields) => {
      if (!file) return sendJSON(res, 400, { error: 'Aucun fichier reçu' });

      const { car, author, type } = fields;
      if (!car || !author || !type) return sendJSON(res, 400, { error: 'Champs manquants' });

      // Extension du fichier
      const extMap = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif' };
      const ext = extMap[file.contentType] || path.extname(file.filename) || '.jpg';
      const id = crypto.randomUUID();
      const filename = `${id}${ext}`;
      const filePath = path.join(IMAGES_DIR, filename);

      fs.writeFile(filePath, file.data, err => {
        if (err) return sendJSON(res, 500, { error: 'Erreur sauvegarde image' });

        const data = readData();
        const photo = {
          id,
          filename,
          car,
          author,
          type,      // 'vanilla' | 'shader' | 'ai'
          likes: 0,
          likedBy: [],  // liste de fingerprints anonymes
          date: new Date().toISOString()
        };
        data.photos.unshift(photo);
        writeData(data);

        sendJSON(res, 201, photo);
      });
    });
    return;
  }

  // POST /api/photos/:id/like — like/unlike
  if (req.method === 'POST' && pathname.match(/^\/api\/photos\/(.+)\/like$/)) {
    const id = pathname.match(/^\/api\/photos\/(.+)\/like$/)[1];
    let body = '';
    req.on('data', c => body += c);
    req.on('end', () => {
      let fingerprint;
      try { fingerprint = JSON.parse(body).fingerprint; } catch {}
      if (!fingerprint) return sendJSON(res, 400, { error: 'fingerprint manquant' });

      const data = readData();
      const photo = data.photos.find(p => p.id === id);
      if (!photo) return sendJSON(res, 404, { error: 'Photo introuvable' });

      const already = photo.likedBy.includes(fingerprint);
      if (already) {
        // Unlike
        photo.likedBy = photo.likedBy.filter(f => f !== fingerprint);
        photo.likes = Math.max(0, photo.likes - 1);
      } else {
        // Like
        photo.likedBy.push(fingerprint);
        photo.likes++;
      }
      writeData(data);
      sendJSON(res, 200, { liked: !already, likes: photo.likes });
    });
    return;
  }

  // DELETE /api/photos/:id — supprimer une photo
  if (req.method === 'DELETE' && pathname.match(/^\/api\/photos\/(.+)$/)) {
    const id = pathname.match(/^\/api\/photos\/(.+)$/)[1];
    const data = readData();
    const idx = data.photos.findIndex(p => p.id === id);
    if (idx === -1) return sendJSON(res, 404, { error: 'Photo introuvable' });

    const photo = data.photos[idx];
    const imgPath = path.join(IMAGES_DIR, photo.filename);
    data.photos.splice(idx, 1);
    writeData(data);

    // Supprimer le fichier image (non-bloquant)
    fs.unlink(imgPath, () => {});
    return sendJSON(res, 200, { deleted: true });
  }

  // 404
  res.writeHead(404, { 'Content-Type': 'text/plain' });
  res.end('Not found');
});

server.listen(PORT, () => {
  console.log(`\n🏎  EMPIRE SHOTS — Serveur démarré`);
  console.log(`   → http://localhost:${PORT}\n`);
  console.log(`   Images  : ${IMAGES_DIR}`);
  console.log(`   JSON    : ${DATA_FILE}\n`);
});
