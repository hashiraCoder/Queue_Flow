import { describe, expect, it } from 'vitest';
import { validateDynamicIntake, type IntakeFieldRule } from './intake-validator.js';

describe('Dynamic Service Intake Validator', () => {
  const educationFields: IntakeFieldRule[] = [
    {
      key: 'studentId',
      label: 'Student Enrollment No.',
      fieldType: 'TEXT',
      required: true,
      options: [],
    },
    {
      key: 'documentType',
      label: 'Document Type',
      fieldType: 'SELECT',
      required: true,
      options: ['Bonafide Certificate', 'Transcript Pickup'],
    },
    {
      key: 'docsConfirmed',
      label: 'Required documents ready',
      fieldType: 'BOOLEAN',
      required: true,
      options: [],
    },
    {
      key: 'copies',
      label: 'Copies requested',
      fieldType: 'NUMBER',
      required: false,
      options: [],
    },
  ];

  it('validates and strips unknown keys from dynamic intake input', () => {
    const cleaned = validateDynamicIntake(educationFields, {
      studentId: ' 2026CS104 ',
      documentType: 'Bonafide Certificate',
      docsConfirmed: true,
      copies: '2',
      unexpectedHackerField: '<script>alert(1)</script>',
    });

    expect(cleaned).toEqual({
      studentId: '2026CS104',
      documentType: 'Bonafide Certificate',
      docsConfirmed: true,
      copies: 2,
    });
  });

  it('rejects missing required fields, false required booleans, and invalid select options', () => {
    expect(() =>
      validateDynamicIntake(educationFields, {
        studentId: '',
        documentType: 'Invalid Choice',
        docsConfirmed: false,
      }),
    ).toThrow(/required service check-in fields/i);
  });

  it('returns null when a service defines no active intake fields', () => {
    expect(validateDynamicIntake([], { random: 'value' })).toBeNull();
  });
});
