// Renders frontend/public/favicon.svg into build/icon.png and multi-size build/icon.ico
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
    const svgPath = path.resolve(__dirname, '..', 'frontend', 'public', 'favicon.svg');
    const outDir = path.resolve(__dirname, '..', 'build');
    fs.mkdirSync(outDir, { recursive: true });

    const svgB64 = fs.readFileSync(svgPath).toString('base64');
    const html = `<!doctype html><html><body><canvas id="c" width="256" height="256"></canvas></body></html>`;

    const win = new BrowserWindow({
      width: 256,
      height: 256,
      show: false,
      webPreferences: { offscreen: true },
    });

    await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);

    const dataUrl = await win.webContents.executeJavaScript(`
      new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
          const c = document.getElementById('c');
          const ctx = c.getContext('2d');
          ctx.clearRect(0, 0, 256, 256);
          ctx.drawImage(img, 0, 0, 256, 256);
          resolve(c.toDataURL('image/png'));
        };
        img.onerror = (e) => reject(new Error('SVG load failed'));
        img.src = 'data:image/svg+xml;base64,${svgB64}';
      });
    `);

    const png256 = Buffer.from(dataUrl.replace(/^data:image\/png;base64,/, ''), 'base64');
    fs.writeFileSync(path.join(outDir, 'icon.png'), png256);

    const baseImg = nativeImage.createFromBuffer(png256);
    const sizes = [16, 32, 48, 64, 128, 256];
    const frames = sizes.map(size => {
      const resized = size === 256 ? baseImg : baseImg.resize({ width: size, height: size, quality: 'best' });
      return { size, buf: resized.toPNG() };
    });

    const icoBuf = buildIcoFromPngs(frames);
    fs.writeFileSync(path.join(outDir, 'icon.ico'), icoBuf);
    console.log(`Generated build/icon.png (${png256.length} bytes) and build/icon.ico (${icoBuf.length} bytes)`);
    app.exit(0);
  } catch (err) {
    console.error('Failed to generate icon:', err);
    app.exit(1);
  }
});
