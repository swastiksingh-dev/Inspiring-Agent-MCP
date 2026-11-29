import { promises as fs } from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import ffmpegStatic from 'ffmpeg-static';
import sharp from 'sharp';

const dir = path.dirname(fileURLToPath(import.meta.url));

function run(binary: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(binary, args, { windowsHide: true });
    child.once('error', reject);
    child.once('close', (code) => (code === 0 ? resolve() : reject(new Error(`${binary} exited ${code}`))));
  });
}

function minimalPdf(): Buffer {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] >>',
  ];
  let body = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(body));
    body += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = Buffer.byteLength(body);
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) body += `${String(offset).padStart(10, '0')} 00000 n \n`;
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(body, 'latin1');
}

async function main(): Promise<void> {
  await fs.mkdir(dir, { recursive: true });
  await run(ffmpegStatic as unknown as string, [
    '-y',
    '-f', 'lavfi', '-i', 'color=c=red:s=320x180:r=10:d=1',
    '-f', 'lavfi', '-i', 'color=c=blue:s=320x180:r=10:d=1',
    '-filter_complex', '[0:v][1:v]concat=n=2:v=1:a=0[v]',
    '-map', '[v]', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-an',
    path.join(dir, 'sample.mp4'),
  ]);
  // A 2.5s clip with a tone, a silent gap, then the tone again — used for audio analysis tests.
  await run(ffmpegStatic as unknown as string, [
    '-y',
    '-f', 'lavfi', '-i', 'color=c=green:s=320x180:r=10:d=2.5',
    '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=44100:d=1',
    '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=mono:d=0.5',
    '-f', 'lavfi', '-i', 'sine=frequency=660:sample_rate=44100:d=1',
    '-filter_complex', '[1:a][2:a][3:a]concat=n=3:v=0:a=1[a]',
    '-map', '0:v', '-map', '[a]', '-t', '2.5',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest',
    path.join(dir, 'sample-audio.mp4'),
  ]);
  await sharp({ create: { width: 320, height: 180, channels: 3, background: '#E8805F' } })
    .jpeg({ quality: 85 })
    .toFile(path.join(dir, 'sample.jpg'));
  await sharp({ create: { width: 320, height: 180, channels: 3, background: '#3E6FB0' } })
    .png()
    .toFile(path.join(dir, 'sample.png'));
  // A real 3-frame animated GIF (red → green → blue), used to verify GIF analysis.
  await run(ffmpegStatic as unknown as string, [
    '-y',
    '-f', 'lavfi', '-i', 'color=c=red:s=64x64:r=1:d=1',
    '-f', 'lavfi', '-i', 'color=c=green:s=64x64:r=1:d=1',
    '-f', 'lavfi', '-i', 'color=c=blue:s=64x64:r=1:d=1',
    '-filter_complex', '[0:v][1:v][2:v]concat=n=3:v=1:a=0[v]',
    '-map', '[v]', '-loop', '0', '-fps_mode', 'passthrough',
    path.join(dir, 'sample.gif'),
  ]);
  await fs.writeFile(path.join(dir, 'sample.pdf'), minimalPdf());
  await fs.writeFile(path.join(dir, 'sample.md'), '# Sample note\n\nA fixture note for tests.\n');
  // A valid-looking MP4 header (passes magic-byte sniffing) with no usable media:
  // ingest succeeds, but ffprobe/ffmpeg analysis fails and must be retryable.
  const corrupt = Buffer.concat([
    Buffer.from([0x00, 0x00, 0x00, 0x18]),
    Buffer.from('ftypmp42', 'latin1'),
    Buffer.alloc(16),
    Buffer.from('no playable streams in this file', 'latin1'),
  ]);
  await fs.writeFile(path.join(dir, 'corrupt.mp4'), corrupt);
  await fs.writeFile(path.join(dir, 'fake.jpg'), '<html><body>not a jpg</body></html>\n');
  process.stdout.write('Fixtures generated.\n');
}

main().catch((error: unknown) => {
  process.stderr.write(`Fixture generation failed: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
