import type { IntakeFieldType } from '@queueflow/shared-types';
import { AppError } from '../../shared/errors.js';

export interface IntakeFieldRule {
  key: string;
  label: string;
  fieldType: IntakeFieldType;
  required: boolean;
  options: string[];
  isActive?: boolean;
}

export function validateDynamicIntake(
  fields: IntakeFieldRule[],
  rawInput: unknown,
): Record<string, string | number | boolean> | null {
  const activeFields = fields.filter((f) => f.isActive !== false);
  if (activeFields.length === 0) {
    return null;
  }

  const inputObj =
    rawInput && typeof rawInput === 'object' && !Array.isArray(rawInput)
      ? (rawInput as Record<string, unknown>)
      : {};

  const cleaned: Record<string, string | number | boolean> = {};
  const fieldErrors: Record<string, string> = {};

  for (const field of activeFields) {
    const val = inputObj[field.key];
    const isMissing = val === undefined || val === null || val === '';

    if (field.required && isMissing) {
      fieldErrors[field.key] = `${field.label} is required`;
      continue;
    }

    if (isMissing) {
      continue;
    }

    if (field.fieldType === 'TEXT' || field.fieldType === 'TEXTAREA') {
      if (typeof val !== 'string') {
        fieldErrors[field.key] = `${field.label} must be text`;
        continue;
      }
      const trimmed = val.trim();
      if (field.required && trimmed.length === 0) {
        fieldErrors[field.key] = `${field.label} is required`;
        continue;
      }
      if (trimmed.length > 500) {
        fieldErrors[field.key] = `${field.label} exceeds maximum length`;
        continue;
      }
      if (trimmed.length > 0) {
        cleaned[field.key] = trimmed;
      }
    } else if (field.fieldType === 'SELECT') {
      if (typeof val !== 'string' || !field.options.includes(val)) {
        fieldErrors[field.key] = `${field.label} must match an allowed option`;
        continue;
      }
      cleaned[field.key] = val;
    } else if (field.fieldType === 'BOOLEAN') {
      if (typeof val !== 'boolean') {
        fieldErrors[field.key] = `${field.label} must be confirmed as true or false`;
        continue;
      }
      if (field.required && val !== true) {
        fieldErrors[field.key] = `${field.label} must be confirmed`;
        continue;
      }
      cleaned[field.key] = val;
    } else if (field.fieldType === 'NUMBER') {
      const num = typeof val === 'number' ? val : Number(val);
      if (!Number.isFinite(num)) {
        fieldErrors[field.key] = `${field.label} must be a valid number`;
        continue;
      }
      cleaned[field.key] = num;
    }
  }

  if (Object.keys(fieldErrors).length > 0) {
    throw AppError.badRequest('Please complete required service check-in fields', {
      fields: fieldErrors,
    });
  }

  return Object.keys(cleaned).length > 0 ? cleaned : null;
}
