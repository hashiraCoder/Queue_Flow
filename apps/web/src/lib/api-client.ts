import type {
  AnalyticsCounterUtilizationDto,
  AnalyticsOverviewDto,
  AnalyticsPeakHoursDto,
  AnalyticsWaitingTimesDto,
  ApiErrorBody,
  AppointmentDto,
  AppointmentSlotDto,
  AuditLogDto,
  AuthMeResponse,
  AuthSuccessResponse,
  BranchDto,
  BranchOperatingHoursDto,
  BranchOperationalStatus,
  CounterDto,
  CounterStatus,
  CounterWorkspaceDto,
  HealthLiveResponse,
  HealthReadyResponse,
  HolidayExceptionDto,
  IndustryFeatureFlags,
  IndustryTemplateDto,
  IndustryType,
  IntakeFieldType,
  InvitationDto,
  MembershipSummaryDto,
  NotificationSubscriptionDto,
  OrganizationDto,
  OrganizationMemberDto,
  OrganizationStatus,
  PublicBranchDirectoryDto,
  PublicBranchSummaryDto,
  PublicDisplayBoardDto,
  PublicOrganizationPortalDto,
  QueueDto,
  Role,
  ServiceAvailabilityStatus,
  ServiceDto,
  ServiceIntakeFieldDto,
  StaffAvailabilityStatus,
  StaffProfileDto,
  StaffScheduleDto,
  TicketDto,
  TicketEventDto,
  VapidPublicKeyDto,
  VisitType,
} from '@queueflow/shared-types';

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '/api/v1').replace(/\/+$/, '');

let memoryCsrfToken: string | null = null;

const ANONYMOUS_AUTH_PATHS = new Set([
  '/auth/login',
  '/auth/register',
  '/auth/guest',
  '/auth/google',
  '/auth/recovery',
]);

async function hydrateCsrfFromAuthMe(): Promise<string | null> {
  try {
    const res = await fetch(`${API_BASE}/auth/me`, {
      credentials: 'include',
    });
    if (!res.ok) return null;
    const data = (await res.json()) as Partial<AuthMeResponse>;
    if (typeof data.csrfToken === 'string' && data.csrfToken.length > 0) {
      memoryCsrfToken = data.csrfToken;
      return data.csrfToken;
    }
  } catch {
    // Let the caller surface the actual network/HTTP failure
  }
  return null;
}

function captureCsrfFromPayload(path: string, payload: unknown): void {
  if (typeof payload !== 'object' || payload === null) return;
  if ('csrfToken' in payload) {
    const token = (payload as { csrfToken?: unknown }).csrfToken;
    if (typeof token === 'string' && token.length > 0) {
      memoryCsrfToken = token;
      return;
    }
    if (path === '/auth/me') {
      memoryCsrfToken = null;
    }
  }
}

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly requestId?: string;

  constructor(status: number, code: string, message: string, requestId?: string) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
    this.requestId = requestId;
  }
}

export function readCsrfCookie(): string | null {
  if (typeof document === 'undefined') return null;
  const match = document.cookie.match(/(?:^|;\s*)qf_csrf=([^;]+)/);
  return match?.[1] ? decodeURIComponent(match[1]) : null;
}

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const { headers: customHeaders, ...restInit } = init ?? {};
  const method = (restInit.method ?? 'GET').toUpperCase();
  const isUnsafe = method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS';
  let csrfToken = isUnsafe ? readCsrfCookie() || memoryCsrfToken : null;
  if (isUnsafe && !csrfToken && !ANONYMOUS_AUTH_PATHS.has(path)) {
    csrfToken = await hydrateCsrfFromAuthMe();
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...restInit,
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(csrfToken ? { 'X-CSRF-Token': csrfToken } : {}),
        ...(customHeaders ?? {}),
      },
    });
  } catch {
    throw new ApiClientError(
      503,
      'SERVICE_UNAVAILABLE',
      'Unable to reach the QueueFlow service. Verify the backend server and PostgreSQL database are running.',
    );
  }

  if (!response.ok) {
    let errorBody: ApiErrorBody | null = null;
    try {
      errorBody = (await response.json()) as ApiErrorBody;
    } catch {
      // Ignore non-JSON error body
    }
    const fallbackMessage =
      response.status >= 502
        ? 'QueueFlow service is temporarily unavailable. Please verify the API and database are running.'
        : response.statusText || 'Request failed';
    throw new ApiClientError(
      response.status,
      errorBody?.error?.code ?? (response.status >= 502 ? 'SERVICE_UNAVAILABLE' : 'HTTP_ERROR'),
      errorBody?.error?.message ?? fallbackMessage,
      errorBody?.error?.requestId,
    );
  }

  if (response.status === 204) {
    if (path === '/auth/logout') {
      memoryCsrfToken = null;
    }
    return undefined as T;
  }

  const data = (await response.json()) as T;
  captureCsrfFromPayload(path, data);
  return data;
}

export function fetchHealthLive(): Promise<HealthLiveResponse> {
  return apiFetch<HealthLiveResponse>('/health/live');
}

export function fetchHealthReady(): Promise<HealthReadyResponse> {
  return apiFetch<HealthReadyResponse>('/health/ready');
}

export function fetchAuthMe(): Promise<AuthMeResponse> {
  return apiFetch<AuthMeResponse>('/auth/me');
}

export function registerAccount(payload: {
  username: string;
  displayName: string;
  email?: string;
  password: string;
}): Promise<AuthSuccessResponse> {
  return apiFetch<AuthSuccessResponse>('/auth/register', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function loginAccount(payload: {
  identifier: string;
  password: string;
}): Promise<AuthSuccessResponse> {
  return apiFetch<AuthSuccessResponse>('/auth/login', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function loginWithGoogle(idToken: string): Promise<AuthSuccessResponse> {
  return apiFetch<AuthSuccessResponse>('/auth/google', {
    method: 'POST',
    body: JSON.stringify({ idToken }),
  });
}

export function startGuestSession(displayLabel?: string): Promise<AuthSuccessResponse> {
  return apiFetch<AuthSuccessResponse>('/auth/guest', {
    method: 'POST',
    body: JSON.stringify(displayLabel ? { displayLabel } : {}),
  });
}

export function logoutSession(): Promise<void> {
  return apiFetch<void>('/auth/logout', { method: 'POST' });
}

export function recoverAccount(payload: {
  identifier: string;
  recoveryCode: string;
  newPassword: string;
}): Promise<AuthSuccessResponse> {
  return apiFetch<AuthSuccessResponse>('/auth/recovery', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function acceptInvitation(token: string): Promise<{ membership: MembershipSummaryDto }> {
  return apiFetch<{ membership: MembershipSummaryDto }>('/invitations/accept', {
    method: 'POST',
    body: JSON.stringify({ token }),
  });
}

export interface UserOrgListItem {
  id: string;
  slug: string;
  name: string;
  industry: IndustryType;
  status: OrganizationStatus;
  description?: string | null;
  publicEnabled?: boolean;
  onboardingCompletedAt?: string | null;
  isActive: boolean;
  role: Role;
  branchId: string | null;
}

export function listIndustries(): Promise<{ industries: IndustryTemplateDto[] }> {
  return apiFetch('/industries');
}

export function getIndustryTemplate(
  industry: IndustryType,
): Promise<{ industry: IndustryTemplateDto }> {
  return apiFetch(`/industries/${industry}`);
}

export function listOrganizations(): Promise<{ organizations: UserOrgListItem[] }> {
  return apiFetch('/organizations');
}

export function getOrganization(
  organizationId: string,
): Promise<{ organization: OrganizationDto }> {
  return apiFetch(`/organizations/${organizationId}`);
}

export function createOrganization(payload: {
  name: string;
  slug: string;
  industry?: IndustryType;
  description?: string;
  contactPhone?: string;
  contactEmail?: string;
  website?: string;
  publicEnabled?: boolean;
}): Promise<{ organization: OrganizationDto }> {
  return apiFetch('/organizations', { method: 'POST', body: JSON.stringify(payload) });
}

export function updateOrganization(
  organizationId: string,
  payload: {
    name?: string;
    industry?: IndustryType;
    status?: OrganizationStatus;
    description?: string | null;
    logoUrl?: string | null;
    coverImageUrl?: string | null;
    contactPhone?: string | null;
    contactEmail?: string | null;
    website?: string | null;
    publicEnabled?: boolean;
    featureOverrides?: Partial<IndustryFeatureFlags> | null;
    markOnboardingComplete?: boolean;
    isActive?: boolean;
  },
): Promise<{ organization: OrganizationDto }> {
  return apiFetch(`/organizations/${organizationId}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function listBranches(organizationId: string): Promise<{ branches: BranchDto[] }> {
  return apiFetch(`/organizations/${organizationId}/branches`);
}

export function createBranch(
  organizationId: string,
  payload: {
    name: string;
    slug: string;
    timezone: string;
    address?: string;
    contactPhone?: string;
    customerInstructions?: string;
    operationalStatus?: BranchOperationalStatus;
  },
): Promise<{ branch: BranchDto }> {
  return apiFetch(`/organizations/${organizationId}/branches`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function getBranch(branchId: string): Promise<{ branch: BranchDto }> {
  return apiFetch(`/branches/${branchId}`);
}

export function updateBranch(
  branchId: string,
  payload: {
    name?: string;
    timezone?: string;
    address?: string | null;
    operationalStatus?: BranchOperationalStatus;
    temporaryClosureReason?: string | null;
    reopensAt?: string | null;
    contactPhone?: string | null;
    customerInstructions?: string | null;
    isActive?: boolean;
  },
): Promise<{ branch: BranchDto }> {
  return apiFetch(`/branches/${branchId}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function getBranchHours(branchId: string): Promise<{ hours: BranchOperatingHoursDto[] }> {
  return apiFetch(`/branches/${branchId}/hours`);
}

export function updateBranchHours(
  branchId: string,
  days: Array<{
    dayOfWeek: number;
    openTime: string | null;
    closeTime: string | null;
    isClosed: boolean;
  }>,
): Promise<{ hours: BranchOperatingHoursDto[] }> {
  return apiFetch(`/branches/${branchId}/hours`, {
    method: 'PUT',
    body: JSON.stringify({ days }),
  });
}

export function listBranchHolidays(branchId: string): Promise<{ holidays: HolidayExceptionDto[] }> {
  return apiFetch(`/branches/${branchId}/holidays`);
}

export function createBranchHoliday(
  branchId: string,
  payload: {
    holidayDate: string;
    name: string;
    isClosed: boolean;
    openTime?: string | null;
    closeTime?: string | null;
  },
): Promise<{ holiday: HolidayExceptionDto }> {
  return apiFetch(`/branches/${branchId}/holidays`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function deleteBranchHoliday(branchId: string, holidayId: string): Promise<void> {
  return apiFetch(`/branches/${branchId}/holidays/${holidayId}`, {
    method: 'DELETE',
  });
}

export function listBranchServices(branchId: string): Promise<{ services: ServiceDto[] }> {
  return apiFetch(`/branches/${branchId}/services`);
}

export function applyStarterServices(branchId: string): Promise<{ services: ServiceDto[] }> {
  return apiFetch(`/branches/${branchId}/services/apply-starter`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export interface IntakeFieldUpsertInput {
  key: string;
  label: string;
  fieldType: IntakeFieldType;
  required: boolean;
  options?: string[];
  placeholder?: string | null;
  helpText?: string | null;
  sortOrder?: number;
  isActive?: boolean;
}

export function createBranchService(
  branchId: string,
  payload: {
    code: string;
    slug?: string;
    name: string;
    category?: string;
    description?: string;
    defaultDurationSeconds: number;
    noShowGraceSeconds: number;
    allowRejoinOnNoShow: boolean;
    maxQueueCapacity?: number | null;
    oneActiveTicketPerCustomer: boolean;
    priceMinor?: number | null;
    currency?: string;
    publicVisible?: boolean;
    walkInEnabled?: boolean;
    appointmentsEnabled?: boolean;
    allowStaffSelection?: boolean;
    availabilityStatus?: ServiceAvailabilityStatus;
    requiredDocuments?: string[];
    customerInstructions?: string;
    intakeFields?: IntakeFieldUpsertInput[];
  },
): Promise<{ service: ServiceDto }> {
  return apiFetch(`/branches/${branchId}/services`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateService(
  serviceId: string,
  payload: {
    name?: string;
    slug?: string;
    category?: string | null;
    description?: string | null;
    isActive?: boolean;
    defaultDurationSeconds?: number;
    noShowGraceSeconds?: number;
    allowRejoinOnNoShow?: boolean;
    oneActiveTicketPerCustomer?: boolean;
    priceMinor?: number | null;
    currency?: string;
    publicVisible?: boolean;
    walkInEnabled?: boolean;
    appointmentsEnabled?: boolean;
    allowStaffSelection?: boolean;
    availabilityStatus?: ServiceAvailabilityStatus;
    requiredDocuments?: string[] | null;
    customerInstructions?: string | null;
  },
): Promise<{ service: ServiceDto }> {
  return apiFetch(`/services/${serviceId}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function replaceServiceIntakeFields(
  serviceId: string,
  fields: IntakeFieldUpsertInput[],
): Promise<{ intakeFields: ServiceIntakeFieldDto[] }> {
  return apiFetch(`/services/${serviceId}/intake-fields`, {
    method: 'PUT',
    body: JSON.stringify({ fields }),
  });
}

export function listBranchStaff(branchId: string): Promise<{ staff: StaffProfileDto[] }> {
  return apiFetch(`/branches/${branchId}/staff`);
}

export function createBranchStaff(
  branchId: string,
  payload: {
    displayName: string;
    title?: string;
    bio?: string;
    userId?: string | null;
    publicVisible?: boolean;
    serviceIds?: string[];
  },
): Promise<{ staff: StaffProfileDto }> {
  return apiFetch(`/branches/${branchId}/staff`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateStaffProfile(
  staffId: string,
  payload: {
    displayName?: string;
    title?: string | null;
    bio?: string | null;
    publicVisible?: boolean;
    isActive?: boolean;
    serviceIds?: string[];
  },
): Promise<{ staff: StaffProfileDto }> {
  return apiFetch(`/staff/${staffId}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function updateStaffSchedules(
  staffId: string,
  schedules: Array<{
    dayOfWeek: number;
    startTime: string;
    endTime: string;
    isWorking: boolean;
  }>,
): Promise<{ schedules: StaffScheduleDto[] }> {
  return apiFetch(`/staff/${staffId}/schedules`, {
    method: 'PUT',
    body: JSON.stringify({ schedules }),
  });
}

export function updateStaffAvailability(
  staffId: string,
  payload: { status: StaffAvailabilityStatus; breakRequested?: boolean },
): Promise<{ staff: StaffProfileDto }> {
  return apiFetch(`/staff/${staffId}/availability`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function assignStaffCounter(
  staffId: string,
  counterId: string | null,
): Promise<{ staff: StaffProfileDto }> {
  return apiFetch(`/staff/${staffId}/assign-counter`, {
    method: 'POST',
    body: JSON.stringify({ counterId }),
  });
}

export function listBranchCounters(branchId: string): Promise<{ counters: CounterDto[] }> {
  return apiFetch(`/branches/${branchId}/counters`);
}

export function createBranchCounter(
  branchId: string,
  payload: { name: string; serviceIds: string[]; activeServiceId?: string | null },
): Promise<{ counter: CounterDto }> {
  return apiFetch(`/branches/${branchId}/counters`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateCounterStatus(
  counterId: string,
  payload: { status: CounterStatus; activeServiceId?: string | null; breakRequested?: boolean },
): Promise<{ counter: CounterDto }> {
  return apiFetch(`/counters/${counterId}/status`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function listOrganizationMembers(
  organizationId: string,
): Promise<{ members: OrganizationMemberDto[] }> {
  return apiFetch(`/organizations/${organizationId}/members`);
}

export function updateOrganizationMember(
  organizationId: string,
  memberId: string,
  payload: { role?: Role; branchId?: string | null; isActive?: boolean },
): Promise<{ member: OrganizationMemberDto }> {
  return apiFetch(`/organizations/${organizationId}/members/${memberId}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function listOrganizationInvitations(
  organizationId: string,
): Promise<{ invitations: InvitationDto[] }> {
  return apiFetch(`/organizations/${organizationId}/invitations`);
}

export function issueOrganizationInvitation(
  organizationId: string,
  payload: {
    role: 'ORGANIZATION_OWNER' | 'BRANCH_MANAGER' | 'COUNTER_OPERATOR';
    branchId?: string;
    intendedUsername?: string;
    intendedEmail?: string;
    expiresInHours: number;
  },
): Promise<InvitationDto & { inviteToken: string }> {
  return apiFetch(`/organizations/${organizationId}/invitations`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function revokeOrganizationInvitation(
  organizationId: string,
  invitationId: string,
): Promise<void> {
  return apiFetch(`/organizations/${organizationId}/invitations/${invitationId}/revoke`, {
    method: 'POST',
  });
}

export function listAuditLogs(
  organizationId: string,
): Promise<{ items: AuditLogDto[]; nextCursor: string | null }> {
  return apiFetch(`/organizations/${organizationId}/audit-logs`);
}

export function getPublicOrganizationPortal(slug: string): Promise<PublicOrganizationPortalDto> {
  return apiFetch(`/public/organizations/${encodeURIComponent(slug)}`);
}

export function listPublicBranches(): Promise<{ branches: PublicBranchSummaryDto[] }> {
  return apiFetch('/public/branches');
}

export function getPublicBranchDirectory(slug: string): Promise<PublicBranchDirectoryDto> {
  return apiFetch(`/public/branches/${encodeURIComponent(slug)}/services`);
}

export function getPublicDisplayBoard(slug: string): Promise<PublicDisplayBoardDto> {
  return apiFetch(`/public/display/${encodeURIComponent(slug)}`);
}

export function getPublicServiceSlots(
  branchSlug: string,
  params: { serviceId: string; date: string; staffId?: string },
): Promise<{ slots: AppointmentSlotDto[] }> {
  const qs = new URLSearchParams({
    serviceId: params.serviceId,
    date: params.date,
  });
  if (params.staffId) qs.set('staffId', params.staffId);
  return apiFetch(`/public/branches/${encodeURIComponent(branchSlug)}/slots?${qs.toString()}`);
}

export function createAppointment(payload: {
  serviceId: string;
  staffId?: string;
  startsAt: string;
  customerDisplayName?: string;
  notes?: string;
  intakeData?: Record<string, string | boolean>;
}): Promise<{ appointment: AppointmentDto }> {
  return apiFetch('/appointments', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function listMyAppointments(): Promise<{ appointments: AppointmentDto[] }> {
  return apiFetch('/appointments/my');
}

export function listBranchAppointments(
  branchId: string,
  date?: string,
): Promise<{ appointments: AppointmentDto[] }> {
  const qs = date ? `?date=${encodeURIComponent(date)}` : '';
  return apiFetch(`/branches/${branchId}/appointments${qs}`);
}

export function cancelAppointment(
  appointmentId: string,
  payload?: { expectedVersion?: number; reason?: string },
): Promise<{ appointment: AppointmentDto }> {
  return apiFetch(`/appointments/${appointmentId}/cancel`, {
    method: 'POST',
    body: JSON.stringify(payload ?? {}),
  });
}

export function rescheduleAppointment(
  appointmentId: string,
  payload: { startsAt: string; staffId?: string; expectedVersion?: number },
): Promise<{ appointment: AppointmentDto }> {
  return apiFetch(`/appointments/${appointmentId}/reschedule`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function checkInAppointment(appointmentId: string): Promise<{
  appointment: AppointmentDto;
  ticketId: string;
  displayToken: string;
  queueId: string;
}> {
  return apiFetch(`/appointments/${appointmentId}/check-in`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export function listBranchQueues(branchId: string): Promise<{ queues: QueueDto[] }> {
  return apiFetch(`/branches/${branchId}/queues`);
}

export function createServiceQueue(
  serviceId: string,
  payload: { name: string },
): Promise<{ queue: QueueDto }> {
  return apiFetch(`/services/${serviceId}/queues`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function transitionQueueState(
  queueId: string,
  action: 'open' | 'pause' | 'resume' | 'close',
): Promise<{ queue: QueueDto }> {
  return apiFetch(`/queues/${queueId}/${action}`, { method: 'POST' });
}

export function joinQueue(
  queueId: string,
  idempotencyKey: string,
  payload?: {
    notes?: string;
    customerDisplayName?: string;
    visitType?: VisitType;
    preferredStaffId?: string;
    intakeData?: Record<string, string | boolean>;
  },
): Promise<{ ticket: TicketDto }> {
  return apiFetch(`/queues/${queueId}/join`, {
    method: 'POST',
    headers: { 'Idempotency-Key': idempotencyKey },
    body: JSON.stringify(payload ?? {}),
  });
}

export function listMyTickets(): Promise<{ tickets: TicketDto[] }> {
  return apiFetch('/tickets/my');
}

export function getTicketSnapshot(ticketId: string): Promise<{ ticket: TicketDto }> {
  return apiFetch(`/tickets/${ticketId}`);
}

export function getTicketEvents(ticketId: string): Promise<{ events: TicketEventDto[] }> {
  return apiFetch(`/tickets/${ticketId}/events`);
}

export function cancelTicket(
  ticketId: string,
  expectedVersion?: number,
): Promise<{ ticket: TicketDto }> {
  return apiFetch(`/tickets/${ticketId}/cancel`, {
    method: 'POST',
    body: JSON.stringify({ expectedVersion }),
  });
}

export function rejoinTicket(
  ticketId: string,
  expectedVersion?: number,
): Promise<{ ticket: TicketDto }> {
  return apiFetch(`/tickets/${ticketId}/rejoin`, {
    method: 'POST',
    body: JSON.stringify({ expectedVersion }),
  });
}

export function getCounterWorkspace(counterId: string): Promise<CounterWorkspaceDto> {
  return apiFetch(`/counters/${counterId}/workspace`);
}

export function callNextTicket(
  counterId: string,
  idempotencyKey: string,
  queueId?: string,
): Promise<{ queueEmpty: boolean; ticket: TicketDto | null }> {
  return apiFetch(`/counters/${counterId}/call-next`, {
    method: 'POST',
    headers: { 'Idempotency-Key': idempotencyKey },
    body: JSON.stringify(queueId ? { queueId } : {}),
  });
}

export function checkInTicket(
  ticketId: string,
  expectedVersion?: number,
): Promise<{ ticket: TicketDto }> {
  return apiFetch(`/tickets/${ticketId}/check-in`, {
    method: 'POST',
    body: JSON.stringify({ expectedVersion }),
  });
}

export function completeTicket(
  ticketId: string,
  expectedVersion?: number,
): Promise<{ ticket: TicketDto }> {
  return apiFetch(`/tickets/${ticketId}/complete`, {
    method: 'POST',
    body: JSON.stringify({ expectedVersion }),
  });
}

export function markTicketNoShow(
  ticketId: string,
  expectedVersion?: number,
): Promise<{ ticket: TicketDto }> {
  return apiFetch(`/tickets/${ticketId}/mark-no-show`, {
    method: 'POST',
    body: JSON.stringify({ expectedVersion }),
  });
}

export function abortTicket(
  ticketId: string,
  reason: string,
  expectedVersion?: number,
): Promise<{ ticket: TicketDto }> {
  return apiFetch(`/tickets/${ticketId}/abort`, {
    method: 'POST',
    body: JSON.stringify({ reason, expectedVersion }),
  });
}

export function recallTicket(
  ticketId: string,
  expectedVersion?: number,
): Promise<{ ticket: TicketDto }> {
  return apiFetch(`/tickets/${ticketId}/recall`, {
    method: 'POST',
    body: JSON.stringify({ expectedVersion }),
  });
}

export function transferTicket(
  ticketId: string,
  payload: {
    targetQueueId: string;
    targetStaffId?: string;
    reason?: string;
    expectedVersion?: number;
  },
): Promise<{ ticket: TicketDto }> {
  return apiFetch(`/tickets/${ticketId}/transfer`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function submitTicketFeedback(
  ticketId: string,
  payload: { rating: number; comment?: string },
): Promise<{ ticket: TicketDto }> {
  return apiFetch(`/tickets/${ticketId}/feedback`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function getVapidPublicKey(): Promise<VapidPublicKeyDto> {
  return apiFetch('/notifications/vapid-key');
}

export function subscribePushNotifications(payload: {
  endpoint: string;
  keys: { p256dh: string; auth: string };
  ticketId?: string;
}): Promise<{ subscription: NotificationSubscriptionDto }> {
  return apiFetch('/notifications/subscribe', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function unsubscribePushNotifications(endpoint: string): Promise<{ removed: number }> {
  return apiFetch('/notifications/unsubscribe', {
    method: 'POST',
    body: JSON.stringify({ endpoint }),
  });
}

export function adminRecoverUser(payload: {
  organizationId: string;
  targetUserId: string;
  temporaryPassword: string;
}): Promise<{ reset: boolean; targetUserId: string; recoveryCodes: string[] }> {
  return apiFetch('/auth/admin-recovery', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export interface AnalyticsFilterParams {
  organizationId: string;
  branchId?: string;
  serviceId?: string;
  from?: string;
  to?: string;
  slaWaitSeconds?: number;
  targetUtilization?: number;
}

function buildAnalyticsSearchParams(params: AnalyticsFilterParams): string {
  const qs = new URLSearchParams();
  qs.set('organizationId', params.organizationId);
  if (params.branchId) qs.set('branchId', params.branchId);
  if (params.serviceId) qs.set('serviceId', params.serviceId);
  if (params.from) qs.set('from', params.from);
  if (params.to) qs.set('to', params.to);
  if (params.slaWaitSeconds !== undefined) qs.set('slaWaitSeconds', String(params.slaWaitSeconds));
  if (params.targetUtilization !== undefined) {
    qs.set('targetUtilization', String(params.targetUtilization));
  }
  return qs.toString();
}

export function getAnalyticsOverview(params: AnalyticsFilterParams): Promise<AnalyticsOverviewDto> {
  return apiFetch(`/analytics/overview?${buildAnalyticsSearchParams(params)}`);
}

export function getAnalyticsWaitingTimes(
  params: AnalyticsFilterParams,
): Promise<AnalyticsWaitingTimesDto> {
  return apiFetch(`/analytics/waiting-times?${buildAnalyticsSearchParams(params)}`);
}

export function getAnalyticsPeakHours(
  params: AnalyticsFilterParams,
): Promise<AnalyticsPeakHoursDto> {
  return apiFetch(`/analytics/peak-hours?${buildAnalyticsSearchParams(params)}`);
}

export function getAnalyticsCounterUtilization(params: {
  organizationId: string;
  branchId?: string;
  from?: string;
  to?: string;
  operatingHoursPerDay?: number;
}): Promise<AnalyticsCounterUtilizationDto> {
  const qs = new URLSearchParams();
  qs.set('organizationId', params.organizationId);
  if (params.branchId) qs.set('branchId', params.branchId);
  if (params.from) qs.set('from', params.from);
  if (params.to) qs.set('to', params.to);
  if (params.operatingHoursPerDay !== undefined) {
    qs.set('operatingHoursPerDay', String(params.operatingHoursPerDay));
  }
  return apiFetch(`/analytics/counter-utilization?${qs.toString()}`);
}

export function recomputeDailyAnalytics(payload: {
  organizationId: string;
  from?: string;
  to?: string;
  slaWaitSeconds?: number;
}): Promise<{ upsertedRows: number; from: string; to: string }> {
  return apiFetch('/analytics/recompute-daily', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}
