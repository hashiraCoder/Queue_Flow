import { INDUSTRIES, INDUSTRY_TEMPLATES, resolveIndustryTemplate } from '@queueflow/shared-types';
import { describe, expect, it } from 'vitest';

describe('Industry Configuration Registry', () => {
  it('provides distinct terminology and starter services per supported industry', () => {
    expect(INDUSTRY_TEMPLATES.HEALTHCARE.terminology.customerLabel).toBe('Patient');
    expect(INDUSTRY_TEMPLATES.HEALTHCARE.terminology.staffLabel).toBe('Doctor');
    expect(INDUSTRY_TEMPLATES.HEALTHCARE.terminology.resourceLabel).toBe('Consultation Room');

    expect(INDUSTRY_TEMPLATES.SALON.terminology.customerLabel).toBe('Client');
    expect(INDUSTRY_TEMPLATES.SALON.terminology.staffLabel).toBe('Stylist');
    expect(INDUSTRY_TEMPLATES.SALON.terminology.resourceLabel).toBe('Chair');

    expect(INDUSTRY_TEMPLATES.EDUCATION.terminology.customerLabel).toBe('Student');
    expect(INDUSTRY_TEMPLATES.EDUCATION.terminology.staffLabel).toBe('Officer');
    expect(INDUSTRY_TEMPLATES.EDUCATION.terminology.resourceLabel).toBe('Service Desk');
    expect(INDUSTRY_TEMPLATES.EDUCATION.starterServices.some((s) => s.code === 'FEE')).toBe(true);
  });

  it('applies validated organization feature overrides on top of industry defaults', () => {
    const resolved = resolveIndustryTemplate(INDUSTRIES.EDUCATION, {
      enableStaffSelection: true,
      enableDocumentChecklists: false,
    });
    expect(resolved.features.enableStaffSelection).toBe(true);
    expect(resolved.features.enableDocumentChecklists).toBe(false);
    expect(resolved.features.enableKiosk).toBe(true);
  });
});
