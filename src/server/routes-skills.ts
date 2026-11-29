import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { searchAssets, type AssetKind } from '../assets/openverse.js';
import {
  deleteUserSkill,
  getSkill,
  listSkills,
  saveUserSkill,
} from '../skills/index.js';
import { AppError } from '../types.js';
import type { AppDeps } from './app.js';

const nameParam = z.object({ name: z.string().min(1) });

export function registerSkillRoutes(app: FastifyInstance, deps: AppDeps): void {
  // Read the live config: moving the library changes homeDir without a restart.
  const getHome = () => deps.ctx.config.homeDir;

  app.get('/api/skills', async () => ({ skills: await listSkills(getHome()) }));

  app.get('/api/skills/:name', async (request) => {
    const { name } = nameParam.parse(request.params);
    const skill = await getSkill(getHome(), name);
    if (!skill) {
      throw new AppError('NOT_FOUND', 404, `Skill '${name}' not found. Use GET /api/skills to list guides.`);
    }
    return skill;
  });

  app.put('/api/skills/:name', async (request, reply) => {
    const { name } = nameParam.parse(request.params);
    const { content } = z.object({ content: z.string().max(200_000) }).parse(request.body);
    return reply.code(201).send(await saveUserSkill(getHome(), name, content));
  });

  app.delete('/api/skills/:name', async (request, reply) => {
    const { name } = nameParam.parse(request.params);
    await deleteUserSkill(getHome(), name);
    return reply.code(204).send();
  });

  app.get('/api/assets', async (request) => {
    const query = z
      .object({
        kind: z.enum(['image', 'audio', 'font', 'text']).default('image'),
        q: z.string().min(1),
        license: z.string().optional(),
        limit: z.coerce.number().int().min(1).max(20).default(8),
      })
      .parse(request.query);
    return searchAssets(query.kind as AssetKind, {
      query: query.q,
      license: query.license,
      limit: query.limit,
    });
  });
}
