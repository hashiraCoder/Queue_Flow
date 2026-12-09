import { INDUSTRIES, INDUSTRY_TEMPLATES, type IndustryType } from '@queueflow/shared-types';
import type { Request, Response } from 'express';
import { Router } from 'express';
import { z } from 'zod';
import { validateParams } from '../../middleware/validate.js';
import { AppError } from '../../shared/errors.js';

const industryParamSchema = z.object({
  industry: z.string().trim().min(1).max(32),
});

export function createIndustriesRouter(): Router {
  const router = Router();

  router.get('/industries', (_req: Request, res: Response): void => {
    res.status(200).json({
      industries: Object.values(INDUSTRY_TEMPLATES),
    });
  });

  router.get(
    '/industries/:industry',
    validateParams(industryParamSchema),
    (req: Request, res: Response): void => {
      const key = String(req.params.industry).toUpperCase() as IndustryType;
      if (!(key in INDUSTRIES)) {
        throw AppError.notFound('Industry template not found');
      }
      res.status(200).json({
        industry: INDUSTRY_TEMPLATES[key],
      });
    },
  );

  return router;
}
