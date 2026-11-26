import { spawn } from 'node:child_process';
import ffmpegStatic from 'ffmpeg-static';
import ffprobeStatic from 'ffprobe-static';

export const FFMPEG_BIN = ffmpegStatic as unknown as string;
export const FFPROBE_BIN = ffprobeStatic.path;

export interface BinaryResult {
  stdout: string;
  stderr: string;
}

/** Spawn with argv arrays only — no shell interpolation (SECURITY.md §4). */
export function runBinary(
  binary: string,
  args: string[],
  timeoutMs: number,
): Promise<BinaryResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(binary, args, { windowsHide: true });
    let stdout = '';
    let stderr = '';
    let settled = false;
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      if (!settled) {
        settled = true;
        reject(new Error(`Command timed out after ${timeoutMs} ms.`));
      }
    }, timeoutMs);
    child.stdout.on('data', (chunk: Buffer) => {
      if (stdout.length < 1024 * 1024) stdout += chunk.toString();
    });
    child.stderr.on('data', (chunk: Buffer) => {
      if (stderr.length < 1024 * 1024) stderr += chunk.toString();
    });
    child.once('error', (error) => {
      clearTimeout(timer);
      if (!settled) {
        settled = true;
        reject(error);
      }
    });
    child.once('close', (code) => {
      clearTimeout(timer);
      if (settled) return;
      settled = true;
      if (code === 0) resolve({ stdout, stderr });
      else reject(new Error(`Command exited with code ${code}: ${stderr.slice(-2000)}`));
    });
  });
}
