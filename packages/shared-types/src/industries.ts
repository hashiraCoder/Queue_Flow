export const INDUSTRIES = {
  HEALTHCARE: 'HEALTHCARE',
  SALON: 'SALON',
  EDUCATION: 'EDUCATION',
  GENERAL: 'GENERAL',
} as const;

export type IndustryType = (typeof INDUSTRIES)[keyof typeof INDUSTRIES];

export const INTAKE_FIELD_TYPES = {
  TEXT: 'TEXT',
  TEXTAREA: 'TEXTAREA',
  SELECT: 'SELECT',
  BOOLEAN: 'BOOLEAN',
  NUMBER: 'NUMBER',
} as const;

export type IntakeFieldType = (typeof INTAKE_FIELD_TYPES)[keyof typeof INTAKE_FIELD_TYPES];

export interface IndustryStarterService {
  code: string;
  slug: string;
  name: string;
  category: string;
  description: string;
  defaultDurationSeconds: number;
  priceMinor: number | null;
  currency: string;
  allowStaffSelection: boolean;
  walkInEnabled: boolean;
  appointmentsEnabled: boolean;
  requiredDocuments: string[];
  customerInstructions: string | null;
  intakeFields: Array<{
    key: string;
    label: string;
    fieldType: IntakeFieldType;
    required: boolean;
    options?: string[];
    placeholder?: string;
    helpText?: string;
  }>;
}

export interface IndustryFeatureFlags {
  enableStaffSelection: boolean;
  enableAppointments: boolean;
  enableServicePricing: boolean;
  enableDocumentChecklists: boolean;
  enableKiosk: boolean;
}

export interface IndustryTemplateDto {
  id: IndustryType;
  displayName: string;
  summary: string;
  terminology: {
    customerLabel: string;
    customerLabelPlural: string;
    staffLabel: string;
    staffLabelPlural: string;
    resourceLabel: string;
    resourceLabelPlural: string;
    visitLabel: string;
  };
  suggestedRoles: string[];
  features: IndustryFeatureFlags;
  defaultQueuePolicy: {
    noShowGraceSeconds: number;
    allowRejoinOnNoShow: boolean;
    oneActiveTicketPerCustomer: boolean;
  };
  starterServices: IndustryStarterService[];
}

export const INDUSTRY_TEMPLATES: Record<IndustryType, IndustryTemplateDto> = {
  HEALTHCARE: {
    id: 'HEALTHCARE',
    displayName: 'Clinics & Healthcare',
    summary:
      'Administrative patient check-in, doctor queues, consultation rooms, and scheduled clinic visits.',
    terminology: {
      customerLabel: 'Patient',
      customerLabelPlural: 'Patients',
      staffLabel: 'Doctor',
      staffLabelPlural: 'Doctors',
      resourceLabel: 'Consultation Room',
      resourceLabelPlural: 'Consultation Rooms',
      visitLabel: 'Consultation Visit',
    },
    suggestedRoles: ['Clinic Owner', 'Branch Manager', 'Doctor / Clinician', 'Front Desk'],
    features: {
      enableStaffSelection: true,
      enableAppointments: true,
      enableServicePricing: true,
      enableDocumentChecklists: true,
      enableKiosk: true,
    },
    defaultQueuePolicy: {
      noShowGraceSeconds: 300,
      allowRejoinOnNoShow: true,
      oneActiveTicketPerCustomer: true,
    },
    starterServices: [
      {
        code: 'GEN',
        slug: 'general-consultation',
        name: 'General Consultation',
        category: 'Consultations',
        description: 'Standard walk-in or booked outpatient consultation.',
        defaultDurationSeconds: 900,
        priceMinor: 50000,
        currency: 'INR',
        allowStaffSelection: true,
        walkInEnabled: true,
        appointmentsEnabled: true,
        requiredDocuments: ['Photo ID or clinic card', 'Previous visit summary (if follow-up)'],
        customerInstructions: 'Please check in 10 minutes before your estimated turn.',
        intakeFields: [
          {
            key: 'visitCategory',
            label: 'Visit type',
            fieldType: 'SELECT',
            required: true,
            options: ['New Consultation', 'Follow-up Visit', 'Report Review'],
          },
          {
            key: 'patientRef',
            label: 'Clinic card or file number (optional)',
            fieldType: 'TEXT',
            required: false,
            placeholder: 'e.g. CP-2041',
          },
        ],
      },
      {
        code: 'SPEC',
        slug: 'specialist-consultation',
        name: 'Specialist Consultation',
        category: 'Specialists',
        description: 'Scheduled or priority specialist consultation.',
        defaultDurationSeconds: 1200,
        priceMinor: 80000,
        currency: 'INR',
        allowStaffSelection: true,
        walkInEnabled: true,
        appointmentsEnabled: true,
        requiredDocuments: ['Referral note or prior test reports'],
        customerInstructions: 'Select your preferred specialist when checking in.',
        intakeFields: [
          {
            key: 'visitCategory',
            label: 'Visit type',
            fieldType: 'SELECT',
            required: true,
            options: ['Initial Consult', 'Follow-up'],
          },
        ],
      },
      {
        code: 'DIAG',
        slug: 'diagnostic-sample-collection',
        name: 'Diagnostic Sample & Lab Desk',
        category: 'Diagnostics',
        description: 'Blood sample collection and diagnostic requisition desk.',
        defaultDurationSeconds: 480,
        priceMinor: null,
        currency: 'INR',
        allowStaffSelection: false,
        walkInEnabled: true,
        appointmentsEnabled: false,
        requiredDocuments: ['Lab test requisition slip'],
        customerInstructions: 'Keep your requisition slip ready when called.',
        intakeFields: [],
      },
    ],
  },
  SALON: {
    id: 'SALON',
    displayName: 'Salons & Barbershops',
    summary:
      'Stylist selection, transparent service pricing and durations, chair assignments, and walk-in queues.',
    terminology: {
      customerLabel: 'Client',
      customerLabelPlural: 'Clients',
      staffLabel: 'Stylist',
      staffLabelPlural: 'Stylists',
      resourceLabel: 'Chair',
      resourceLabelPlural: 'Chairs',
      visitLabel: 'Salon Visit',
    },
    suggestedRoles: ['Salon Owner', 'Studio Manager', 'Stylist', 'Receptionist'],
    features: {
      enableStaffSelection: true,
      enableAppointments: true,
      enableServicePricing: true,
      enableDocumentChecklists: false,
      enableKiosk: true,
    },
    defaultQueuePolicy: {
      noShowGraceSeconds: 240,
      allowRejoinOnNoShow: false,
      oneActiveTicketPerCustomer: true,
    },
    starterServices: [
      {
        code: 'CUT',
        slug: 'haircut-styling',
        name: 'Haircut & Finish',
        category: 'Hair',
        description: 'Wash, precision cut, and blow-dry finish.',
        defaultDurationSeconds: 1500,
        priceMinor: 25000,
        currency: 'INR',
        allowStaffSelection: true,
        walkInEnabled: true,
        appointmentsEnabled: true,
        requiredDocuments: [],
        customerInstructions: 'Select a stylist or choose First Available.',
        intakeFields: [],
      },
      {
        code: 'BRD',
        slug: 'beard-grooming',
        name: 'Beard Trim & Hot Towel',
        category: 'Grooming',
        description: 'Beard shaping, line-up, and soothing hot towel finish.',
        defaultDurationSeconds: 900,
        priceMinor: 15000,
        currency: 'INR',
        allowStaffSelection: true,
        walkInEnabled: true,
        appointmentsEnabled: true,
        requiredDocuments: [],
        customerInstructions: null,
        intakeFields: [],
      },
      {
        code: 'CLR',
        slug: 'hair-color-package',
        name: 'Hair Color & Care',
        category: 'Color',
        description: 'Global or root color with conditioning treatment.',
        defaultDurationSeconds: 2700,
        priceMinor: 120000,
        currency: 'INR',
        allowStaffSelection: true,
        walkInEnabled: true,
        appointmentsEnabled: true,
        requiredDocuments: [],
        customerInstructions: 'Allow 45+ minutes for full color processing.',
        intakeFields: [],
      },
    ],
  },
  EDUCATION: {
    id: 'EDUCATION',
    displayName: 'Colleges & Educational Institutions',
    summary:
      'Student service desks, fee verification, admissions, document checklists, and certificate collection.',
    terminology: {
      customerLabel: 'Student',
      customerLabelPlural: 'Students',
      staffLabel: 'Officer',
      staffLabelPlural: 'Officers',
      resourceLabel: 'Service Desk',
      resourceLabelPlural: 'Service Desks',
      visitLabel: 'Desk Visit',
    },
    suggestedRoles: ['Administrator', 'Office Supervisor', 'Service Desk Officer'],
    features: {
      enableStaffSelection: false,
      enableAppointments: true,
      enableServicePricing: false,
      enableDocumentChecklists: true,
      enableKiosk: true,
    },
    defaultQueuePolicy: {
      noShowGraceSeconds: 180,
      allowRejoinOnNoShow: true,
      oneActiveTicketPerCustomer: true,
    },
    starterServices: [
      {
        code: 'FEE',
        slug: 'fee-verification',
        name: 'Fee Verification & Receipts',
        category: 'Accounts',
        description: 'Semester fee challan verification, installment clearance, and fee receipts.',
        defaultDurationSeconds: 240,
        priceMinor: null,
        currency: 'INR',
        allowStaffSelection: false,
        walkInEnabled: true,
        appointmentsEnabled: false,
        requiredDocuments: ['Student ID card', 'Bank challan or payment reference slip'],
        customerInstructions: 'Ensure your fee receipt or challan number is handy.',
        intakeFields: [
          {
            key: 'studentId',
            label: 'Student Enrollment / Roll No.',
            fieldType: 'TEXT',
            required: true,
            placeholder: 'e.g. 2026CS104',
          },
          {
            key: 'docsConfirmed',
            label: 'I have my Student ID and payment reference ready',
            fieldType: 'BOOLEAN',
            required: true,
          },
        ],
      },
      {
        code: 'DOC',
        slug: 'bonafide-certificates',
        name: 'Bonafide & Certificate Desk',
        category: 'Academic Records',
        description: 'Bonafide letters, official transcripts, migration, and ID card pickup.',
        defaultDurationSeconds: 300,
        priceMinor: null,
        currency: 'INR',
        allowStaffSelection: false,
        walkInEnabled: true,
        appointmentsEnabled: true,
        requiredDocuments: ['Student ID card', 'Signed request form or clearance slip'],
        customerInstructions: 'Verify required signatures before joining the queue.',
        intakeFields: [
          {
            key: 'studentId',
            label: 'Student Enrollment / Roll No.',
            fieldType: 'TEXT',
            required: true,
            placeholder: 'e.g. 2026CS104',
          },
          {
            key: 'documentType',
            label: 'Request type',
            fieldType: 'SELECT',
            required: true,
            options: ['Bonafide Certificate', 'Transcript Pickup', 'ID Card Collection'],
          },
          {
            key: 'docsConfirmed',
            label: 'I have all required documents ready',
            fieldType: 'BOOLEAN',
            required: true,
          },
        ],
      },
      {
        code: 'ADM',
        slug: 'admissions-scholarship',
        name: 'Admissions & Scholarship Enquiry',
        category: 'Student Affairs',
        description:
          'Admission counseling, scholarship verification, and hostel allotment helpdesk.',
        defaultDurationSeconds: 600,
        priceMinor: null,
        currency: 'INR',
        allowStaffSelection: false,
        walkInEnabled: true,
        appointmentsEnabled: true,
        requiredDocuments: [
          'Application acknowledgment or admit card',
          'Originals for verification',
        ],
        customerInstructions: null,
        intakeFields: [
          {
            key: 'applicantRef',
            label: 'Application or Roll Number',
            fieldType: 'TEXT',
            required: false,
            placeholder: 'e.g. ADM-8841',
          },
        ],
      },
    ],
  },
  GENERAL: {
    id: 'GENERAL',
    displayName: 'General Service Business',
    summary:
      'Flexible walk-in queues, service counters, optional staff selection, and operational insights.',
    terminology: {
      customerLabel: 'Customer',
      customerLabelPlural: 'Customers',
      staffLabel: 'Staff Member',
      staffLabelPlural: 'Staff Members',
      resourceLabel: 'Counter',
      resourceLabelPlural: 'Counters',
      visitLabel: 'Service Visit',
    },
    suggestedRoles: ['Organization Owner', 'Branch Manager', 'Counter Operator'],
    features: {
      enableStaffSelection: true,
      enableAppointments: true,
      enableServicePricing: false,
      enableDocumentChecklists: false,
      enableKiosk: true,
    },
    defaultQueuePolicy: {
      noShowGraceSeconds: 180,
      allowRejoinOnNoShow: true,
      oneActiveTicketPerCustomer: true,
    },
    starterServices: [
      {
        code: 'GEN',
        slug: 'general-service',
        name: 'General Service Desk',
        category: 'General',
        description: 'Walk-in inquiries, support, and account assistance.',
        defaultDurationSeconds: 300,
        priceMinor: null,
        currency: 'INR',
        allowStaffSelection: false,
        walkInEnabled: true,
        appointmentsEnabled: true,
        requiredDocuments: [],
        customerInstructions: null,
        intakeFields: [],
      },
    ],
  },
};

export function resolveIndustryTemplate(
  industry: IndustryType,
  featureOverrides?: Partial<IndustryFeatureFlags> | null,
): IndustryTemplateDto {
  const base = INDUSTRY_TEMPLATES[industry] ?? INDUSTRY_TEMPLATES.GENERAL;
  if (!featureOverrides) return base;
  return {
    ...base,
    features: {
      ...base.features,
      ...Object.fromEntries(
        Object.entries(featureOverrides).filter(([, v]) => typeof v === 'boolean'),
      ),
    },
  };
}
