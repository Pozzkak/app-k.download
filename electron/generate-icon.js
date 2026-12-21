// Generates Windows icon (build/icon.ico, build/icon.png) and frontend logo/favicon from build/logo-source.jpg
const { app, BrowserWindow, nativeImage } = require('electron');
const fs = require('fs');
const path = require('path');

function buildIcoFromPngs(pngBuffers) {
  const count = pngBuffers.length;
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);     // Reserved
  header.writeUInt16LE(1, 2);     // Type: 1 = ICO
  header.writeUInt16LE(count, 4); // Image count

  const dirEntries = [];
  let offset = 6 + count * 16;

  for (const { size, buf } of pngBuffers) {
    const entry = Buffer.alloc(16);
    entry.writeUInt8(size >= 256 ? 0 : size, 0); // Width (0 means 256)
    entry.writeUInt8(size >= 256 ? 0 : size, 1); // Height (0 means 256)
    entry.writeUInt8(0, 2);                      // Color palette
    entry.writeUInt8(0, 3);                      // Reserved
    entry.writeUInt16LE(1, 4);                   // Color planes
    entry.writeUInt16LE(32, 6);                  // Bits per pixel
    entry.writeUInt32LE(buf.length, 8);          // Size of PNG data
    entry.writeUInt32LE(offset, 12);             // Offset of PNG data
    dirEntries.push(entry);
    offset += buf.length;
  }

  return Buffer.concat([header, ...dirEntries, ...pngBuffers.map(p => p.buf)]);
}

app.whenReady().then(async () => {
  try {
    const rootDir = path.resolve(__dirname, '..');
    const srcPath = path.join(rootDir, 'build', 'logo-source.jpg');
    const outDir = path.join(rootDir, 'build');
    const publicDir = path.join(rootDir, 'frontend', 'public');
    fs.mkdirSync(outDir, { recursive: true });
    fs.mkdirSync(publicDir, { recursive: true });

    const imgB64 = fs.readFileSync(srcPath).toString('base64');
    const html = `<!doctype html><html><body><canvas id="c" width="512" height="512"></canvas></body></html>`;

    const win = new BrowserWindow({
      width: 512,
      height: 512,
      show: false,
      webPreferences: { offscreen: true },
    });

    await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);

    // Render rounded-square 512x512 PNG for crisp desktop icon and UI logo
    const dataUrl = await win.webContents.executeJavaScript(`
      new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
          const c = document.getElementById('c');
          const ctx = c.getContext('2d');
          const s = 512;
          const r = 84;
          ctx.clearRect(0, 0, s, s);
          ctx.save();
          ctx.beginPath();
          ctx.moveTo(r, 0);
          ctx.lineTo(s - r, 0);
          ctx.quadraticCurveTo(s, 0, s, r);
          ctx.lineTo(s, s - r);
          ctx.quadraticCurveTo(s, s, s - r, s);
          ctx.lineTo(r, s);
          ctx.quadraticCurveTo(0, s, 0, s - r);
          ctx.lineTo(0, r);
          ctx.quadraticCurveTo(0, 0, r, 0);
          ctx.closePath();
          ctx.clip();
          ctx.drawImage(img, 0, 0, s, s);
          ctx.restore();
          resolve(c.toDataURL('image/png'));
        };
        img.onerror = () => reject(new Error('Image load failed'));
        img.src = 'data:image/jpeg;base64,${imgB64}';
      });
    `);

    const png512 = Buffer.from(dataUrl.replace(/^data:image\/png;base64,/, ''), 'base64');
    const baseImg = nativeImage.createFromBuffer(png512);

    // Save frontend logo (512x512) and favicon (64x64)
    fs.writeFileSync(path.join(publicDir, 'logo.png'), png512);
    const fav64 = baseImg.resize({ width: 64, height: 64, quality: 'best' }).toPNG();
    fs.writeFileSync(path.join(publicDir, 'favicon.png'), fav64);

    // Save build/icon.png (256x256) and multi-size build/icon.ico
    const png256 = baseImg.resize({ width: 256, height: 256, quality: 'best' }).toPNG();
    fs.writeFileSync(path.join(outDir, 'icon.png'), png256);

    const sizes = [16, 32, 48, 64, 128, 256];
    const frames = sizes.map(size => {
      const resized = baseImg.resize({ width: size, height: size, quality: 'best' });
      return { size, buf: resized.toPNG() };
    });

    const icoBuf = buildIcoFromPngs(frames);
    fs.writeFileSync(path.join(outDir, 'icon.ico'), icoBuf);
    console.log(`Generated build/icon.png (${png256.length} B), build/icon.ico (${icoBuf.length} B), frontend/public/logo.png (${png512.length} B), frontend/public/favicon.png (${fav64.length} B)`);
    app.exit(0);
  } catch (err) {
    console.error('Failed to generate icons:', err);
    app.exit(1);
  }
});
