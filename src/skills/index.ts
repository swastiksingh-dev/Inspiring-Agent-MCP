import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AppError } from '../types.js';
import { atomicWriteFile, exists, readJsonFile, safeJoin } from '../core/paths.js';

/** Bundled craft guides ship with the app; user guides live in the library. */
export type SkillSource = 'bundled' | 'user';

export interface SkillInfo {
  name: string;
  title: string;
  description: string;
  source: SkillSource;
}

export interface Skill extends SkillInfo {
  content: string;
}

// src/skills/index.ts and dist/skills/index.js are both two levels below root.
const BUNDLED_DIR = fileURLToPath(new URL('../../skills/bundled/', import.meta.url));

const NAME = /^[a-z0-9][a-z0-9-]{0,79}$/;

function skillName(raw: string): string {
  const original = raw.trim();
  if (original.includes('/') || original.includes('\\') || original.includes('..')) {
    throw new AppError('VALIDATION_ERROR', 400, 'Use a simple skill name without paths or dots.');
  }
  const name = original.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '');
  if (!NAME.test(name)) {
    throw new AppError(
      'VALIDATION_ERROR',
      400,
      'Skill names may only use lowercase letters, numbers and dashes.',
    );
  }
  return name;
}

function parse(content: string, fallback: string): Omit<Skill, 'name' | 'source'> {
  const lines = content.split(/\r?\n/);
  let title = fallback.replace(/-/g, ' ');
  let description = '';
  if (lines[0]?.trim() === '---') {
    const end = lines.indexOf('---', 1);
    if (end > 0) {
      for (const line of lines.slice(1, end)) {
        const match = /^(name|title|description):\s*(.*)$/.exec(line.trim());
        if (!match) continue;
        const value = match[2]?.replace(/^['"]|['"]$/g, '') ?? '';
        if (match[1] === 'name') title = value;
        if (match[1] === 'description') description = value;
      }
    }
  }
  // Prefer the first markdown heading as a human-friendly title.
  const heading = /^#\s+(.+)$/m.exec(content);
  if (heading?.[1]) title = heading[1].trim();
  return { title, description, content };
}

async function loadFile(file: string, name: string, source: SkillSource): Promise<Skill> {
  const content = await fs.readFile(file, 'utf8');
  return { name, source, ...parse(content, name) };
}

function userDir(homeDir: string): string {
  return safeJoin(homeDir, 'skills');
}

export async function listSkills(homeDir: string): Promise<SkillInfo[]> {
  const skills: SkillInfo[] = [];
  try {
    for (const entry of await fs.readdir(BUNDLED_DIR, { withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.endsWith('.md')) continue;
      const name = entry.name.slice(0, -3);
      const skill = await loadFile(path.join(BUNDLED_DIR, entry.name), name, 'bundled');
      skills.push({ name: skill.name, title: skill.title, description: skill.description, source: 'bundled' });
    }
  } catch {
    // A missing bundled folder is a packaging problem; do not crash the server.
  }
  const dir = userDir(homeDir);
  if (await exists(dir)) {
    for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.endsWith('.md')) continue;
      const name = entry.name.slice(0, -3);
      const skill = await loadFile(path.join(dir, entry.name), name, 'user');
      skills.push({ name: skill.name, title: skill.title, description: skill.description, source: 'user' });
    }
  }
  return skills.sort((a, b) => a.source.localeCompare(b.source) || a.name.localeCompare(b.name));
}

export async function getSkill(homeDir: string, rawName: string): Promise<Skill | null> {
  const name = skillName(rawName);
  const bundled = path.join(BUNDLED_DIR, `${name}.md`);
  if (await exists(bundled)) return loadFile(bundled, name, 'bundled');
  const user = safeJoin(userDir(homeDir), `${name}.md`);
  if (await exists(user)) return loadFile(user, name, 'user');
  return null;
}

export async function saveUserSkill(homeDir: string, rawName: string, content: string): Promise<Skill> {
  const name = skillName(rawName);
  if (content.length > 200_000) {
    throw new AppError('PAYLOAD_TOO_LARGE', 413, 'A skill cannot exceed 200 KB.');
  }
  if (await exists(path.join(BUNDLED_DIR, `${name}.md`))) {
    throw new AppError('CONFLICT', 409, `The name '${name}' belongs to a bundled skill. Choose another name.`);
  }
  const file = safeJoin(userDir(homeDir), `${name}.md`);
  await atomicWriteFile(file, content);
  return loadFile(file, name, 'user');
}

export async function deleteUserSkill(homeDir: string, rawName: string): Promise<void> {
  const name = skillName(rawName);
  const file = safeJoin(userDir(homeDir), `${name}.md`);
  if (!(await exists(file))) {
    throw new AppError('NOT_FOUND', 404, `Skill '${name}' not found in your library.`);
  }
  await fs.rm(file);
}

/** Read a skill by name and return just the text — used by MCP and the AI tool loop. */
export async function skillText(homeDir: string, name: string): Promise<string> {
  const skill = await getSkill(homeDir, name);
  if (!skill) {
    const available = (await listSkills(homeDir)).map((entry) => entry.name);
    throw new AppError(
      'NOT_FOUND',
      404,
      `Skill '${name}' not found. Available skills: ${available.join(', ')}.`,
    );
  }
  return skill.content;
}

// Kept for parity with other modules that persist JSON next to the library.
export async function readSkillMeta(homeDir: string): Promise<Record<string, unknown> | null> {
  return readJsonFile<Record<string, unknown>>(safeJoin(userDir(homeDir), 'skills.json'));
}
