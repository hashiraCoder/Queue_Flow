import {
  resolveIndustryTemplate,
  ROLES,
  type BranchDto,
  type IndustryTemplateDto,
  type OrganizationDto,
  type Role,
} from '@queueflow/shared-types';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useAuth } from '../hooks/useAuth';
import {
  getOrganization,
  listBranches,
  listOrganizations,
  type UserOrgListItem,
} from '../lib/api-client';

const ORG_STORAGE_KEY = 'queueflow_active_org_id';
const BRANCH_STORAGE_KEY = 'queueflow_active_branch_id';

interface WorkspaceContextValue {
  organizations: UserOrgListItem[];
  activeOrg: UserOrgListItem | null;
  activeOrgDetail: OrganizationDto | null;
  activeIndustry: IndustryTemplateDto;
  activeOrgId: string | null;
  activeRole: Role | null;
  isSuperAdmin: boolean;
  canManageOrg: boolean;
  canAdministerOrg: boolean;
  canOperateDesk: boolean;
  branches: BranchDto[];
  activeBranch: BranchDto | null;
  activeBranchId: string | null;
  isLoadingOrgs: boolean;
  isLoadingBranches: boolean;
  setActiveOrgId: (organizationId: string) => void;
  setActiveBranchId: (branchId: string | null) => void;
  refreshWorkspaces: () => Promise<void>;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

function readStorage(key: string): string | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string | null) {
  try {
    if (typeof window === 'undefined') return;
    if (value) {
      window.localStorage.setItem(key, value);
    } else {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage failures
  }
}

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const { auth } = useAuth();
  const isStaffCapableUser = Boolean(auth?.authenticated && auth.actorType === 'user' && auth.user);
  const isSuperAdmin = auth?.user?.platformRole === ROLES.PLATFORM_SUPER_ADMIN;

  const [selectedOrgId, setSelectedOrgId] = useState<string | null>(() =>
    readStorage(ORG_STORAGE_KEY),
  );
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(() =>
    readStorage(BRANCH_STORAGE_KEY),
  );

  const orgsQuery = useQuery({
    queryKey: ['organizations', auth?.user?.id],
    queryFn: listOrganizations,
    enabled: isStaffCapableUser,
  });

  const organizations = useMemo(
    () => orgsQuery.data?.organizations ?? [],
    [orgsQuery.data?.organizations],
  );

  const activeOrg = useMemo(() => {
    if (organizations.length === 0) return null;
    if (selectedOrgId) {
      const matched = organizations.find((o) => o.id === selectedOrgId);
      if (matched) return matched;
    }
    return organizations[0] ?? null;
  }, [organizations, selectedOrgId]);

  const activeOrgId = activeOrg?.id ?? null;

  const orgDetailQuery = useQuery({
    queryKey: ['organization', activeOrgId],
    queryFn: () => getOrganization(activeOrgId!),
    enabled: Boolean(activeOrgId),
  });

  const activeOrgDetail = orgDetailQuery.data?.organization ?? null;
  const activeIndustry = useMemo(
    () =>
      resolveIndustryTemplate(
        activeOrgDetail?.industry ?? activeOrg?.industry ?? 'GENERAL',
        activeOrgDetail?.featureOverrides,
      ),
    [activeOrgDetail?.industry, activeOrgDetail?.featureOverrides, activeOrg?.industry],
  );

  useEffect(() => {
    if (activeOrgId) {
      writeStorage(ORG_STORAGE_KEY, activeOrgId);
    }
  }, [activeOrgId]);

  const branchesQuery = useQuery({
    queryKey: ['branches', activeOrgId],
    queryFn: () => listBranches(activeOrgId!),
    enabled: Boolean(activeOrgId),
  });

  const branches = useMemo(
    () => branchesQuery.data?.branches ?? [],
    [branchesQuery.data?.branches],
  );

  const activeBranch = useMemo(() => {
    if (branches.length === 0) return null;
    if (activeOrg?.branchId) {
      return branches.find((b) => b.id === activeOrg.branchId) ?? branches[0] ?? null;
    }
    if (selectedBranchId) {
      const matched = branches.find((b) => b.id === selectedBranchId);
      if (matched) return matched;
    }
    return branches[0] ?? null;
  }, [branches, activeOrg, selectedBranchId]);

  const activeBranchId = activeBranch?.id ?? null;

  useEffect(() => {
    if (activeBranchId) {
      writeStorage(BRANCH_STORAGE_KEY, activeBranchId);
    }
  }, [activeBranchId]);

  const setActiveOrgId = useCallback((organizationId: string) => {
    setSelectedOrgId(organizationId);
    setSelectedBranchId(null);
    writeStorage(ORG_STORAGE_KEY, organizationId);
    writeStorage(BRANCH_STORAGE_KEY, null);
  }, []);

  const setActiveBranchId = useCallback((branchId: string | null) => {
    setSelectedBranchId(branchId);
    writeStorage(BRANCH_STORAGE_KEY, branchId);
  }, []);

  const refreshWorkspaces = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: ['organizations'] });
    if (activeOrgId) {
      await queryClient.invalidateQueries({ queryKey: ['organization', activeOrgId] });
      await queryClient.invalidateQueries({ queryKey: ['branches', activeOrgId] });
    }
  }, [queryClient, activeOrgId]);

  const activeRole: Role | null =
    activeOrg?.role ?? (isSuperAdmin ? ROLES.PLATFORM_SUPER_ADMIN : null);
  const canAdministerOrg = Boolean(isSuperAdmin || activeRole === ROLES.ORGANIZATION_OWNER);
  const canManageOrg = Boolean(
    isSuperAdmin || activeRole === ROLES.ORGANIZATION_OWNER || activeRole === ROLES.BRANCH_MANAGER,
  );
  const canOperateDesk = Boolean(canManageOrg || activeRole === ROLES.COUNTER_OPERATOR);

  return (
    <WorkspaceContext.Provider
      value={{
        organizations,
        activeOrg,
        activeOrgDetail,
        activeIndustry,
        activeOrgId,
        activeRole,
        isSuperAdmin,
        canManageOrg,
        canAdministerOrg,
        canOperateDesk,
        branches,
        activeBranch,
        activeBranchId,
        isLoadingOrgs: orgsQuery.isLoading,
        isLoadingBranches: branchesQuery.isLoading,
        setActiveOrgId,
        setActiveBranchId,
        refreshWorkspaces,
      }}
    >
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) {
    throw new Error('useWorkspace must be used within WorkspaceProvider');
  }
  return ctx;
}
