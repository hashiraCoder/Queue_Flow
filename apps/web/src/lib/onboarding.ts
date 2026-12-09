export type OnboardingStepKey =
  'industry' | 'organization' | 'branch' | 'services' | 'resources' | 'policies' | 'publish';

export interface OnboardingProgressState {
  dismissedForOrgIds: string[];
  lastStepByOrgId: Record<string, OnboardingStepKey>;
}

const ONBOARDING_KEY = 'queueflow_onboarding_progress_v2';

export function readOnboardingState(): OnboardingProgressState {
  if (typeof window === 'undefined') {
    return { dismissedForOrgIds: [], lastStepByOrgId: {} };
  }
  try {
    const raw = window.localStorage.getItem(ONBOARDING_KEY);
    if (!raw) return { dismissedForOrgIds: [], lastStepByOrgId: {} };
    const parsed = JSON.parse(raw) as Partial<OnboardingProgressState>;
    return {
      dismissedForOrgIds: Array.isArray(parsed.dismissedForOrgIds) ? parsed.dismissedForOrgIds : [],
      lastStepByOrgId:
        parsed.lastStepByOrgId && typeof parsed.lastStepByOrgId === 'object'
          ? parsed.lastStepByOrgId
          : {},
    };
  } catch {
    return { dismissedForOrgIds: [], lastStepByOrgId: {} };
  }
}

export function saveOnboardingStep(orgId: string, step: OnboardingStepKey) {
  const state = readOnboardingState();
  state.lastStepByOrgId[orgId] = step;
  try {
    window.localStorage.setItem(ONBOARDING_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage write error
  }
}

export function setOnboardingDismissed(orgId: string, dismissed: boolean) {
  const state = readOnboardingState();
  const next = new Set(state.dismissedForOrgIds);
  if (dismissed) {
    next.add(orgId);
  } else {
    next.delete(orgId);
  }
  state.dismissedForOrgIds = Array.from(next);
  try {
    window.localStorage.setItem(ONBOARDING_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage write error
  }
}
