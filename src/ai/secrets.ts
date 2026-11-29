import { spawn } from 'node:child_process';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { AppError } from '../types.js';

/**
 * The API key is never stored in plain text. On Windows it is protected with
 * DPAPI under the current user account, so copying the file to another account
 * or machine cannot reveal it. Other platforms use AES-256-GCM with a separate
 * key file. Neither file is part of backups or logs.
 */

const CIPHER_FILE = 'ai-key.dat';
const MASTER_FILE = '.ai-master';

function cipherPath(homeDir: string): string {
  return path.join(homeDir, CIPHER_FILE);
}

function masterPath(homeDir: string): string {
  return path.join(homeDir, MASTER_FILE);
}

const KEY_OP_TIMEOUT_MS = 3000;

/** Only an errno code is safe to surface; stderr/text can echo the key or a path. */
function safeReason(error: unknown): string {
  const code = (error as NodeJS.ErrnoException | null)?.code;
  return typeof code === 'string' && /^[A-Z_]+$/.test(code) ? ` (${code})` : '';
}

/**
 * Run PowerShell hidden with piped stdio — no console window, no argv secrets.
 * A hard 3 s deadline stops a hung DPAPI call from stalling a chat turn.
 * stderr is deliberately drained and never included in an error message.
 */
function runHidden(script: string, input: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', script],
      { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] },
    );
    let stdout = '';
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      child.kill();
      reject(new AppError('INTERNAL', 500, 'Windows key protection timed out. Try again in Settings.'));
    }, KEY_OP_TIMEOUT_MS);
    timer.unref?.();
    child.stdout.on('data', (chunk: Buffer) => {
      stdout = (stdout + chunk.toString()).slice(0, 8192);
    });
    child.stderr.resume();
    child.stdin.on('error', () => {
      // A killed child can close the pipe before the input is written.
    });
    child.once('error', () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(new AppError('INTERNAL', 500, 'Windows key protection is unavailable. Re-enter the key in Settings.'));
    });
    child.once('close', (code) => {
      clearTimeout(timer);
      if (settled) return;
      settled = true;
      if (code === 0) resolve(stdout.trim());
      else {
        reject(
          new AppError(
            'INTERNAL',
            500,
            `Windows key protection failed (exit ${code}). Re-enter the key in Settings.`,
          ),
        );
      }
    });
    child.stdin.end(input);
  });
}

const PROTECT =
  "$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.Security; " +
  '$p=[Console]::In.ReadToEnd(); $b=[Text.Encoding]::UTF8.GetBytes($p); ' +
  '$e=[Security.Cryptography.ProtectedData]::Protect($b,$null,' +
  '[Security.Cryptography.DataProtectionScope]::CurrentUser); [Convert]::ToBase64String($e)';

const UNPROTECT =
  "$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.Security; " +
  '$c=[Console]::In.ReadToEnd().Trim(); $b=[Convert]::FromBase64String($c); ' +
  '$p=[Security.Cryptography.ProtectedData]::Unprotect($b,$null,' +
  '[Security.Cryptography.DataProtectionScope]::CurrentUser); [Text.Encoding]::UTF8.GetString($p)';

async function encrypt(homeDir: string, value: string): Promise<string> {
  if (process.platform === 'win32') return runHidden(PROTECT, value);
  const keyFile = masterPath(homeDir);
  let master: Buffer;
  try {
    master = await fs.readFile(keyFile);
  } catch {
    master = randomBytes(32);
    await fs.writeFile(keyFile, master, { mode: 0o600 });
  }
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', master, iv);
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), encrypted].map((part) => part.toString('base64')).join(':');
}

async function decrypt(homeDir: string, stored: string): Promise<string> {
  if (process.platform === 'win32') return runHidden(UNPROTECT, stored);
  const [iv, tag, data] = stored.split(':').map((part) => Buffer.from(part, 'base64'));
  if (!iv || !tag || !data) throw new Error('Invalid encrypted key file.');
  const master = await fs.readFile(masterPath(homeDir));
  const decipher = createDecipheriv('aes-256-gcm', master, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}

export async function saveSecret(homeDir: string, value: string): Promise<void> {
  try {
    const encrypted = await encrypt(homeDir, value);
    await fs.mkdir(homeDir, { recursive: true });
    const target = cipherPath(homeDir);
    const tmp = `${target}.tmp-${process.pid}`;
    await fs.writeFile(tmp, `${encrypted}\n`, { mode: 0o600 });
    await fs.rename(tmp, target);
  } catch (error) {
    throw new AppError(
      'INTERNAL',
      500,
      `Could not encrypt and save the API key${safeReason(error)}. Re-enter it in Settings.`,
    );
  }
}

export async function readSecret(homeDir: string): Promise<string | null> {
  let stored: string;
  try {
    stored = await fs.readFile(cipherPath(homeDir), 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
  try {
    return await decrypt(homeDir, stored.trim());
  } catch (error) {
    throw new AppError(
      'INTERNAL',
      500,
      `Could not decrypt the saved API key${safeReason(error)}. Re-enter it in Settings.`,
    );
  }
}

export async function clearSecret(homeDir: string): Promise<void> {
  await fs.rm(cipherPath(homeDir), { force: true });
}

/** Show only enough of the key to confirm which one is configured. */
export function maskSecret(value: string | null): string | null {
  if (!value) return null;
  if (value.length <= 8) return '••••••••';
  return `${value.slice(0, 3)}…${value.slice(-4)}`;
}
