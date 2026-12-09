export * from './industries.js';
import type {
  IndustryFeatureFlags,
  IndustryTemplateDto,
  IndustryType,
  IntakeFieldType,
} from './industries.js';

export const ROLES = {
  PLATFORM_SUPER_ADMIN: 'PLATFORM_SUPER_ADMIN',
  ORGANIZATION_OWNER: 'ORGANIZATION_OWNER',
  BRANCH_MANAGER: 'BRANCH_MANAGER',
  COUNTER_OPERATOR: 'COUNTER_OPERATOR',
  CUSTOMER: 'CUSTOMER',
} as const;

export type Role = (typeof ROLES)[keyof typeof ROLES];

export const TICKET_STATUS = {
  WAITING: 'WAITING',
  CALLED: 'CALLED',
  SERVING: 'SERVING',
  COMPLETED: 'COMPLETED',
  NO_SHOW: 'NO_SHOW',
  CANCELLED: 'CANCELLED',
  ABORTED: 'ABORTED',
} as const;

export type TicketStatus = (typeof TICKET_STATUS)[keyof typeof TICKET_STATUS];

export const QUEUE_STATUS = {
  OPEN: 'OPEN',
  PAUSED: 'PAUSED',
  CLOSED: 'CLOSED',
} as const;

export type QueueStatus = (typeof QUEUE_STATUS)[keyof typeof QUEUE_STATUS];

export const COUNTER_STATUS = {
  AVAILABLE: 'AVAILABLE',
  BUSY: 'BUSY',
  BREAK: 'BREAK',
  OFFLINE: 'OFFLINE',
} as const;

export type CounterStatus = (typeof COUNTER_STATUS)[keyof typeof COUNTER_STATUS];

export const ORGANIZATION_STATUS = {
  DRAFT: 'DRAFT',
  ACTIVE: 'ACTIVE',
  PAUSED: 'PAUSED',
  ARCHIVED: 'ARCHIVED',
} as const;

export type OrganizationStatus = (typeof ORGANIZATION_STATUS)[keyof typeof ORGANIZATION_STATUS];

export const BRANCH_OPERATIONAL_STATUS = {
  OPEN: 'OPEN',
  CLOSED: 'CLOSED',
  PAUSED: 'PAUSED',
  TEMPORARILY_UNAVAILABLE: 'TEMPORARILY_UNAVAILABLE',
  FULLY_BOOKED: 'FULLY_BOOKED',
  NOT_ACCEPTING_WALK_INS: 'NOT_ACCEPTING_WALK_INS',
} as const;

export type BranchOperationalStatus =
  (typeof BRANCH_OPERATIONAL_STATUS)[keyof typeof BRANCH_OPERATIONAL_STATUS];

export const SERVICE_AVAILABILITY_STATUS = {
  AVAILABLE: 'AVAILABLE',
  PAUSED: 'PAUSED',
  UNAVAILABLE: 'UNAVAILABLE',
} as const;

export type ServiceAvailabilityStatus =
  (typeof SERVICE_AVAILABILITY_STATUS)[keyof typeof SERVICE_AVAILABILITY_STATUS];

export const STAFF_AVAILABILITY_STATUS = {
  AVAILABLE: 'AVAILABLE',
  BUSY: 'BUSY',
  ON_BREAK: 'ON_BREAK',
  OFF_DUTY: 'OFF_DUTY',
  UNAVAILABLE: 'UNAVAILABLE',
} as const;

export type StaffAvailabilityStatus =
  (typeof STAFF_AVAILABILITY_STATUS)[keyof typeof STAFF_AVAILABILITY_STATUS];

export const VISIT_TYPES = {
  WALK_IN: 'WALK_IN',
  APPOINTMENT: 'APPOINTMENT',
  STAFF_ASSISTED: 'STAFF_ASSISTED',
  KIOSK: 'KIOSK',
} as const;

export type VisitType = (typeof VISIT_TYPES)[keyof typeof VISIT_TYPES];

export const APPOINTMENT_STATUS = {
  BOOKED: 'BOOKED',
  CHECKED_IN: 'CHECKED_IN',
  COMPLETED: 'COMPLETED',
  CANCELLED: 'CANCELLED',
  NO_SHOW: 'NO_SHOW',
} as const;

export type AppointmentStatus = (typeof APPOINTMENT_STATUS)[keyof typeof APPOINTMENT_STATUS];

export const ERROR_CODES = {
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  UNAUTHORIZED: 'UNAUTHORIZED',
  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
  SESSION_EXPIRED: 'SESSION_EXPIRED',
  SESSION_REVOKED: 'SESSION_REVOKED',
  FORBIDDEN: 'FORBIDDEN',
  CSRF_INVALID: 'CSRF_INVALID',
  NOT_FOUND: 'NOT_FOUND',
  CONFLICT_STATE_TRANSITION: 'CONFLICT_STATE_TRANSITION',
  CONFLICT_IDEMPOTENCY: 'CONFLICT_IDEMPOTENCY',
  CONFLICT_QUEUE_CLOSED: 'CONFLICT_QUEUE_CLOSED',
  CONFLICT_QUEUE_FULL: 'CONFLICT_QUEUE_FULL',
  CONFLICT_DUPLICATE_ACTIVE_TICKET: 'CONFLICT_DUPLICATE_ACTIVE_TICKET',
  CONFLICT_OPTIMISTIC_LOCK: 'CONFLICT_OPTIMISTIC_LOCK',
  CONFLICT_COUNTER_UNAVAILABLE: 'CONFLICT_COUNTER_UNAVAILABLE',
  CONFLICT_ACCOUNT_EXISTS: 'CONFLICT_ACCOUNT_EXISTS',
  CONFLICT_RESOURCE_EXISTS: 'CONFLICT_RESOURCE_EXISTS',
  INVITATION_INVALID: 'INVITATION_INVALID',
  RECOVERY_CODE_INVALID: 'RECOVERY_CODE_INVALID',
  GOOGLE_OIDC_DISABLED: 'GOOGLE_OIDC_DISABLED',
  RATE_LIMITED: 'RATE_LIMITED',
  DATABASE_UNAVAILABLE: 'DATABASE_UNAVAILABLE',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
} as const;

export type ErrorCode = (typeof ERROR_CODES)[keyof typeof ERROR_CODES];

export const SOCKET_EVENTS = {
  QUEUE_UPDATED: 'queue.updated',
  TICKET_CALLED: 'ticket.called',
  TICKET_UPDATED: 'ticket.updated',
  ETA_UPDATED: 'eta.updated',
  COUNTER_STATUS_CHANGED: 'counter.status_changed',
  DISPLAY_UPDATED: 'display.updated',
  QUEUE_CLOSED: 'queue.closed',
} as const;

export type SocketEventName = (typeof SOCKET_EVENTS)[keyof typeof SOCKET_EVENTS];

export interface RealtimeEventEnvelope<T = Record<string, unknown>> {
  eventId: string;
  eventType: SocketEventName | string;
  aggregateType: string;
  aggregateId: string;
  entityVersion: number;
  occurredAt: string;
  payload: T;
}

export type RealtimeConnectionState = 'connected' | 'reconnecting' | 'offline';

export interface ApiErrorBody {
  error: {
    code: ErrorCode | string;
    message: string;
    requestId: string;
    details?: Record<string, unknown>;
  };
}

export interface HealthLiveResponse {
  status: 'ok';
  service: string;
  uptimeSeconds: number;
  timestamp: string;
}

export interface HealthReadyResponse {
  status: 'ready' | 'degraded';
  database: 'up' | 'down';
  timestamp: string;
}

export interface MembershipSummaryDto {
  id: string;
  organizationId: string;
  organizationSlug: string;
  organizationName: string;
  branchId: string | null;
  role: Role;
}

export interface UserProfileDto {
  id: string;
  username: string | null;
  email: string | null;
  displayName: string;
  platformRole: Role;
  memberships: MembershipSummaryDto[];
}

export interface GuestProfileDto {
  id: string;
  displayLabel: string | null;
  expiresAt: string;
}

export interface AuthMeResponse {
  authenticated: boolean;
  actorType: 'user' | 'guest' | null;
  googleOidcEnabled: boolean;
  csrfToken: string | null;
  user: UserProfileDto | null;
  guest: GuestProfileDto | null;
}

export interface AuthSuccessResponse {
  actorType: 'user' | 'guest';
  csrfToken: string;
  user?: UserProfileDto;
  guest?: GuestProfileDto;
  recoveryCodes?: string[];
}

export interface OrganizationDto {
  id: string;
  slug: string;
  name: string;
  industry: IndustryType;
  status: OrganizationStatus;
  description: string | null;
  logoUrl: string | null;
  coverImageUrl: string | null;
  contactPhone: string | null;
  contactEmail: string | null;
  website: string | null;
  publicEnabled: boolean;
  featureOverrides: Partial<IndustryFeatureFlags> | null;
  onboardingCompletedAt: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface VapidPublicKeyDto {
  enabled: boolean;
  publicKey: string | null;
}

export interface NotificationSubscriptionDto {
  id: string;
  endpoint: string;
  ticketId: string | null;
  isActive: boolean;
  createdAt: string;
}

export interface BranchOperatingHoursDto {
  id: string;
  branchId: string;
  dayOfWeek: number;
  openTime: string | null;
  closeTime: string | null;
  isClosed: boolean;
}

export interface HolidayExceptionDto {
  id: string;
  organizationId: string;
  branchId: string;
  holidayDate: string;
  name: string;
  isClosed: boolean;
  openTime: string | null;
  closeTime: string | null;
}

export interface BranchDto {
  id: string;
  organizationId: string;
  slug: string;
  name: string;
  timezone: string;
  address: string | null;
  contactPhone: string | null;
  customerInstructions: string | null;
  operationalStatus: BranchOperationalStatus;
  temporaryClosureReason: string | null;
  reopensAt: string | null;
  operatingHours: Record<string, unknown> | null;
  weeklyHours?: BranchOperatingHoursDto[];
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface VapidPublicKeyDto {
  enabled: boolean;
  publicKey: string | null;
}

export interface NotificationSubscriptionDto {
  id: string;
  endpoint: string;
  ticketId: string | null;
  isActive: boolean;
  createdAt: string;
}

export interface ServiceIntakeFieldDto {
  id: string;
  serviceId: string;
  key: string;
  label: string;
  fieldType: IntakeFieldType;
  required: boolean;
  options: string[];
  placeholder: string | null;
  helpText: string | null;
  sortOrder: number;
  isActive: boolean;
}

export interface ServiceDto {
  id: string;
  organizationId: string;
  branchId: string;
  code: string;
  slug: string;
  name: string;
  category: string | null;
  description: string | null;
  defaultDurationSeconds: number;
  ewmaDurationSeconds: number;
  ewmaAlpha: number;
  noShowGraceSeconds: number;
  allowRejoinOnNoShow: boolean;
  maxQueueCapacity: number | null;
  oneActiveTicketPerCustomer: boolean;
  priceMinor: number | null;
  currency: string;
  publicVisible: boolean;
  walkInEnabled: boolean;
  appointmentsEnabled: boolean;
  allowStaffSelection: boolean;
  availabilityStatus: ServiceAvailabilityStatus;
  requiredDocuments: string[];
  customerInstructions: string | null;
  intakeFields?: ServiceIntakeFieldDto[];
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface VapidPublicKeyDto {
  enabled: boolean;
  publicKey: string | null;
}

export interface NotificationSubscriptionDto {
  id: string;
  endpoint: string;
  ticketId: string | null;
  isActive: boolean;
  createdAt: string;
}

export interface StaffScheduleDto {
  id: string;
  staffId: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  isWorking: boolean;
}

export interface StaffProfileDto {
  id: string;
  organizationId: string;
  branchId: string | null;
  userId: string | null;
  displayName: string;
  title: string | null;
  bio: string | null;
  photoUrl: string | null;
  publicVisible: boolean;
  status: StaffAvailabilityStatus;
  assignedCounterId: string | null;
  assignedCounterName?: string | null;
  breakRequested: boolean;
  version: number;
  isActive: boolean;
  serviceIds: string[];
  schedules?: StaffScheduleDto[];
  createdAt: string;
  updatedAt: string;
}

export interface VapidPublicKeyDto {
  enabled: boolean;
  publicKey: string | null;
}

export interface NotificationSubscriptionDto {
  id: string;
  endpoint: string;
  ticketId: string | null;
  isActive: boolean;
  createdAt: string;
}

export interface PublicStaffSummaryDto {
  id: string;
  displayName: string;
  title: string | null;
  photoUrl: string | null;
  status: StaffAvailabilityStatus;
  serviceIds: string[];
}

export interface CounterDto {
  id: string;
  organizationId: string;
  branchId: string;
  name: string;
  status: CounterStatus;
  activeServiceId: string | null;
  assignedOperatorUserId: string | null;
  breakRequested: boolean;
  version: number;
  isActive: boolean;
  serviceIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface VapidPublicKeyDto {
  enabled: boolean;
  publicKey: string | null;
}

export interface NotificationSubscriptionDto {
  id: string;
  endpoint: string;
  ticketId: string | null;
  isActive: boolean;
  createdAt: string;
}

export interface OrganizationMemberDto {
  id: string;
  organizationId: string;
  userId: string;
  username: string | null;
  email: string | null;
  displayName: string;
  branchId: string | null;
  role: Role;
  isActive: boolean;
  createdAt: string;
}

export interface InvitationDto {
  id: string;
  organizationId: string;
  branchId: string | null;
  role: Role;
  intendedUsername: string | null;
  intendedEmail: string | null;
  expiresAt: string;
  acceptedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

export interface AuditLogDto {
  id: string;
  organizationId: string;
  branchId: string | null;
  actorUserId: string | null;
  action: string;
  resourceType: string;
  resourceId: string | null;
  metadata: Record<string, unknown> | null;
  requestId: string | null;
  createdAt: string;
}

export interface QueueDto {
  id: string;
  organizationId: string;
  branchId: string;
  serviceId: string;
  name: string;
  status: QueueStatus;
  version: number;
  waitingCount: number;
  calledCount: number;
  servingCount: number;
  openedAt: string | null;
  closedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface VapidPublicKeyDto {
  enabled: boolean;
  publicKey: string | null;
}

export interface NotificationSubscriptionDto {
  id: string;
  endpoint: string;
  ticketId: string | null;
  isActive: boolean;
  createdAt: string;
}

export interface TicketDto {
  id: string;
  organizationId: string;
  branchId: string;
  queueId: string;
  serviceId: string;
  tokenNumber: number;
  displayToken: string;
  arrivalSequence: number;
  status: TicketStatus;
  visitType: VisitType;
  customerDisplayName: string | null;
  intakeData: Record<string, unknown> | null;
  counterId: string | null;
  counterName: string | null;
  preferredStaffId: string | null;
  preferredStaffName?: string | null;
  assignedStaffId: string | null;
  assignedStaffName?: string | null;
  organizationName?: string;
  branchName?: string;
  branchAddress?: string | null;
  serviceName?: string;
  recallCount: number;
  lastRecalledAt: string | null;
  transferredFromTicketId: string | null;
  appointmentId?: string | null;
  feedbackRating?: number | null;
  feedbackComment?: string | null;
  feedbackSubmittedAt?: string | null;
  callGeneration: number;
  version: number;
  peopleAhead: number;
  joinedAt: string;
  calledAt: string | null;
  servingStartedAt: string | null;
  completedAt: string | null;
  cancelledAt: string | null;
  noShowAt: string | null;
  abortedAt: string | null;
  noShowDeadlineAt: string | null;
  abortReason: string | null;
  estimatedServiceAt: string | null;
  estimatedWaitSeconds: number | null;
  etaConfidence?: 'HIGH' | 'LOW' | 'UNAVAILABLE';
  etaCalculatedAt: string | null;
  queueVersion: number;
}

export interface TicketEventDto {
  id: string;
  ticketId: string;
  fromStatus: TicketStatus | null;
  toStatus: TicketStatus;
  actorType: string;
  counterId: string | null;
  callGeneration: number;
  reason: string | null;
  createdAt: string;
}

export interface PublicBranchDirectoryDto {
  organization: {
    id: string;
    slug: string;
    name: string;
    industry: IndustryType;
    description: string | null;
    logoUrl: string | null;
    website: string | null;
    contactPhone: string | null;
    template: IndustryTemplateDto;
  };
  branch: {
    id: string;
    slug: string;
    name: string;
    timezone: string;
    address: string | null;
    contactPhone: string | null;
    customerInstructions: string | null;
    operationalStatus: BranchOperationalStatus;
    temporaryClosureReason: string | null;
    reopensAt: string | null;
    weeklyHours: BranchOperatingHoursDto[];
  };
  staff: PublicStaffSummaryDto[];
  services: Array<{
    id: string;
    code: string;
    slug: string;
    name: string;
    category: string | null;
    description: string | null;
    defaultDurationSeconds: number;
    ewmaDurationSeconds: number;
    priceMinor: number | null;
    currency: string;
    walkInEnabled: boolean;
    appointmentsEnabled: boolean;
    allowStaffSelection: boolean;
    availabilityStatus: ServiceAvailabilityStatus;
    requiredDocuments: string[];
    customerInstructions: string | null;
    intakeFields: ServiceIntakeFieldDto[];
    openQueue: {
      id: string;
      name: string;
      status: QueueStatus;
      waitingCount: number;
    } | null;
  }>;
}

export interface PublicOrganizationPortalDto {
  organization: {
    id: string;
    slug: string;
    name: string;
    industry: IndustryType;
    description: string | null;
    logoUrl: string | null;
    coverImageUrl: string | null;
    website: string | null;
    contactPhone: string | null;
    contactEmail: string | null;
    template: IndustryTemplateDto;
  };
  branches: Array<{
    id: string;
    slug: string;
    name: string;
    timezone: string;
    address: string | null;
    operationalStatus: BranchOperationalStatus;
    temporaryClosureReason: string | null;
    reopensAt: string | null;
  }>;
}

export interface PublicDisplayEntryDto {
  ticketId: string;
  displayToken: string;
  status: TicketStatus;
  counterId: string | null;
  counterName: string | null;
  serviceName: string;
  calledAt: string | null;
  servingStartedAt: string | null;
}

export interface PublicDisplayBoardDto {
  branch: {
    id: string;
    slug: string;
    name: string;
    timezone: string;
  };
  activeTokens: PublicDisplayEntryDto[];
  waitingCountsByService: Array<{
    serviceId: string;
    serviceName: string;
    serviceCode: string;
    waitingCount: number;
  }>;
  updatedAt: string;
}

export interface PublicBranchSummaryDto {
  id: string;
  slug: string;
  name: string;
  organizationSlug: string;
  organizationName: string;
  industry: IndustryType;
  operationalStatus: BranchOperationalStatus;
  timezone: string;
  address: string | null;
}

export interface CounterWorkspaceDto {
  counter: CounterDto;
  assignedStaff?: StaffProfileDto | null;
  activeTicket: TicketDto | null;
  activeQueue: QueueDto | null;
  waitingPreview: Array<{
    id: string;
    displayToken: string;
    arrivalSequence: number;
    visitType?: VisitType;
    customerDisplayName?: string | null;
    preferredStaffId?: string | null;
    preferredStaffName?: string | null;
    joinedAt: string;
    estimatedServiceAt: string | null;
  }>;
  recentEvents: TicketEventDto[];
}

export type CapacityRecommendationStatus =
  | 'SETUP_REQUIRED'
  | 'UNAVAILABLE'
  | 'INSUFFICIENT_DATA'
  | 'OPTIMAL'
  | 'OVERLOADED'
  | 'OVER_PROVISIONED';

export interface CapacityRecommendationDto {
  branchId: string;
  branchName: string;
  serviceId: string;
  serviceCode: string;
  serviceName: string;
  totalJoinedInWindow: number;
  arrivalRatePerHour: number;
  avgServiceDurationSeconds: number;
  eligibleCountersCount: number;
  onlineCountersCount: number;
  offeredLoadErlangs: number;
  utilizationRatio: number;
  recommendedCounters: number;
  status: CapacityRecommendationStatus;
}

export interface DailyMetricPointDto {
  date: string;
  totalJoined: number;
  completedCount: number;
  noShowCount: number;
  cancelledCount: number;
  abortedCount: number;
  avgWaitSeconds: number | null;
  p50WaitSeconds: number | null;
  p90WaitSeconds: number | null;
  p95WaitSeconds: number | null;
  avgServiceDurationSeconds: number | null;
  etaMaeSeconds: number | null;
  slaComplianceRate: number | null;
}

export interface AnalyticsOverviewDto {
  organizationId: string;
  branchId: string | null;
  serviceId: string | null;
  from: string;
  to: string;
  slaWaitSeconds: number;
  targetUtilization: number;
  summary: {
    totalJoined: number;
    completedCount: number;
    noShowCount: number;
    cancelledCount: number;
    abortedCount: number;
    activeWaitingCount: number;
    throughputPerHour: number;
    avgWaitSeconds: number | null;
    p50WaitSeconds: number | null;
    p90WaitSeconds: number | null;
    p95WaitSeconds: number | null;
    avgServiceDurationSeconds: number | null;
    etaMaeSeconds: number | null;
    slaComplianceRate: number | null;
    noShowRate: number | null;
    abandonmentRate: number | null;
    completionRate: number | null;
  };
  dailySeries: DailyMetricPointDto[];
  recommendations: CapacityRecommendationDto[];
  visitTypeBreakdown?: Array<{
    visitType: VisitType;
    count: number;
    completedCount: number;
  }>;
  feedbackSummary?: {
    averageRating: number | null;
    sampleCount: number;
  };
}

export interface AnalyticsWaitingTimesDto {
  organizationId: string;
  branchId: string | null;
  serviceId: string | null;
  from: string;
  to: string;
  slaWaitSeconds: number;
  dailyTrends: DailyMetricPointDto[];
  byService: Array<{
    serviceId: string;
    serviceCode: string;
    serviceName: string;
    branchName: string;
    sampleCount: number;
    avgWaitSeconds: number | null;
    p50WaitSeconds: number | null;
    p90WaitSeconds: number | null;
    p95WaitSeconds: number | null;
    avgServiceDurationSeconds: number | null;
    etaMaeSeconds: number | null;
    slaComplianceRate: number | null;
  }>;
}

export interface AnalyticsPeakHoursDto {
  organizationId: string;
  branchId: string | null;
  serviceId: string | null;
  from: string;
  to: string;
  hours: Array<{
    hour: number;
    hourLabel: string;
    arrivals: number;
    completedCount: number;
    noShowCount: number;
    avgWaitSeconds: number | null;
  }>;
}

export interface AnalyticsCounterUtilizationDto {
  organizationId: string;
  branchId: string | null;
  from: string;
  to: string;
  windowSeconds: number;
  counters: Array<{
    counterId: string;
    counterName: string;
    branchId: string;
    branchName: string;
    status: CounterStatus;
    ticketsServed: number;
    totalServingSeconds: number;
    avgServiceDurationSeconds: number | null;
    utilizationRatio: number;
  }>;
}

export interface AppointmentSlotDto {
  startsAt: string;
  endsAt: string;
  label: string;
  availableStaffIds: string[];
}

export interface AppointmentDto {
  id: string;
  organizationId: string;
  branchId: string;
  serviceId: string;
  staffId: string | null;
  staffName: string | null;
  organizationName: string;
  branchName: string;
  branchSlug: string;
  serviceName: string;
  serviceCode: string;
  bookingCode: string;
  customerDisplayName: string | null;
  intakeData: Record<string, unknown> | null;
  startsAt: string;
  endsAt: string;
  status: AppointmentStatus;
  ticketId: string | null;
  notes: string | null;
  version: number;
  checkedInAt: string | null;
  cancelledAt: string | null;
  completedAt: string | null;
  noShowAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface VapidPublicKeyDto {
  enabled: boolean;
  publicKey: string | null;
}

export interface NotificationSubscriptionDto {
  id: string;
  endpoint: string;
  ticketId: string | null;
  isActive: boolean;
  createdAt: string;
}
