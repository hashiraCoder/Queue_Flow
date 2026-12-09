import { INTAKE_FIELD_TYPES, type ServiceIntakeFieldDto } from '@queueflow/shared-types';

export function DynamicIntakeInputs({
  idPrefix,
  fields,
  values,
  onChange,
}: {
  idPrefix: string;
  fields: ServiceIntakeFieldDto[];
  values: Record<string, string | boolean>;
  onChange: (key: string, nextValue: string | boolean) => void;
}) {
  const activeFields = fields.filter((f) => f.isActive);
  if (activeFields.length === 0) return null;

  return (
    <div className="space-y-2.5">
      {activeFields.map((field) => {
        const inputId = `${idPrefix}-${field.key}`;
        const val = values[field.key];

        if (field.fieldType === INTAKE_FIELD_TYPES.BOOLEAN) {
          return (
            <label
              key={field.id}
              htmlFor={inputId}
              className="flex cursor-pointer items-start gap-2 rounded-lg border border-[var(--qf-border)] px-2.5 py-2 text-xs"
            >
              <input
                id={inputId}
                type="checkbox"
                checked={Boolean(val)}
                onChange={(e) => onChange(field.key, e.target.checked)}
                className="mt-0.5"
              />
              <div>
                <span>
                  {field.label}
                  {field.required && <span className="ml-0.5 text-rose-500">*</span>}
                </span>
                {field.helpText && (
                  <p className="mt-0.5 text-[11px] text-[var(--qf-text-muted)]">{field.helpText}</p>
                )}
              </div>
            </label>
          );
        }

        if (field.fieldType === INTAKE_FIELD_TYPES.SELECT) {
          return (
            <div key={field.id}>
              <label htmlFor={inputId} className="mb-1 block text-xs font-medium">
                {field.label}
                {field.required && <span className="ml-0.5 text-rose-500">*</span>}
              </label>
              <select
                id={inputId}
                value={typeof val === 'string' ? val : ''}
                onChange={(e) => onChange(field.key, e.target.value)}
                className="h-9 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-2.5 text-xs"
              >
                <option value="">Select an option...</option>
                {field.options.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
              {field.helpText && (
                <p className="mt-1 text-[11px] text-[var(--qf-text-muted)]">{field.helpText}</p>
              )}
            </div>
          );
        }

        if (field.fieldType === INTAKE_FIELD_TYPES.TEXTAREA) {
          return (
            <div key={field.id}>
              <label htmlFor={inputId} className="mb-1 block text-xs font-medium">
                {field.label}
                {field.required && <span className="ml-0.5 text-rose-500">*</span>}
              </label>
              <textarea
                id={inputId}
                rows={2}
                value={typeof val === 'string' ? val : ''}
                placeholder={field.placeholder ?? undefined}
                onChange={(e) => onChange(field.key, e.target.value)}
                className="w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] p-2 text-xs"
              />
            </div>
          );
        }

        return (
          <div key={field.id}>
            <label htmlFor={inputId} className="mb-1 block text-xs font-medium">
              {field.label}
              {field.required && <span className="ml-0.5 text-rose-500">*</span>}
            </label>
            <input
              id={inputId}
              type={field.fieldType === INTAKE_FIELD_TYPES.NUMBER ? 'number' : 'text'}
              value={typeof val === 'string' ? val : ''}
              placeholder={field.placeholder ?? undefined}
              onChange={(e) => onChange(field.key, e.target.value)}
              className="h-9 w-full rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-2.5 text-xs"
            />
            {field.helpText && (
              <p className="mt-1 text-[11px] text-[var(--qf-text-muted)]">{field.helpText}</p>
            )}
          </div>
        );
      })}
    </div>
  );
}
