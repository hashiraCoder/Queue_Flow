import {
  BRANCH_OPERATIONAL_STATUS,
  COUNTER_STATUS,
  INDUSTRIES,
  INDUSTRY_TEMPLATES,
  QUEUE_STATUS,
  ROLES,
  STAFF_AVAILABILITY_STATUS,
  type IndustryType,
} from '@queueflow/shared-types';
import { disconnectDatabase, getPrisma } from '../src/infrastructure/database/prisma.js';
import { hashPassword } from '../src/shared/crypto.js';

/**
 * Development-only idempotent demo seed script (QueueFlow 2.0).
 * Provisions realistic multi-industry workspaces (Education, Healthcare, Salon)
 * stored and served strictly through authoritative PostgreSQL APIs.
 */
async function ensureWeeklyHours(
  prisma: ReturnType<typeof getPrisma>,
  organizationId: string,
  branchId: string,
  sundayClosed = true,
) {
  for (let day = 0; day < 7; day++) {
    const isClosed = sundayClosed && day === 0;
    await prisma.branchOperatingHours.upsert({
      where: { branchId_dayOfWeek: { branchId, dayOfWeek: day } },
      update: {
        isClosed,
        openTime: isClosed ? null : '09:00',
        closeTime: isClosed ? null : day === 6 ? '16:00' : '18:00',
      },
      create: {
        organizationId,
        branchId,
        dayOfWeek: day,
        isClosed,
        openTime: isClosed ? null : '09:00',
        closeTime: isClosed ? null : day === 6 ? '16:00' : '18:00',
      },
    });
  }
}

async function seedIndustryStarterServices(
  prisma: ReturnType<typeof getPrisma>,
  organizationId: string,
  branchId: string,
  industry: IndustryType,
) {
  const template = INDUSTRY_TEMPLATES[industry];
  const createdServices: Array<{ id: string; code: string; name: string }> = [];

  for (const starter of template.starterServices) {
    const svc = await prisma.service.upsert({
      where: { branchId_code: { branchId, code: starter.code } },
      update: {
        slug: starter.slug,
        name: starter.name,
        category: starter.category,
        description: starter.description,
        priceMinor: starter.priceMinor,
        currency: starter.currency,
        walkInEnabled: starter.walkInEnabled,
        appointmentsEnabled: starter.appointmentsEnabled,
        allowStaffSelection: starter.allowStaffSelection,
        requiredDocuments: starter.requiredDocuments,
        customerInstructions: starter.customerInstructions,
        isActive: true,
      },
      create: {
        organizationId,
        branchId,
        code: starter.code,
        slug: starter.slug,
        name: starter.name,
        category: starter.category,
        description: starter.description,
        defaultDurationSeconds: starter.defaultDurationSeconds,
        ewmaDurationSeconds: starter.defaultDurationSeconds,
        noShowGraceSeconds: template.defaultQueuePolicy.noShowGraceSeconds,
        allowRejoinOnNoShow: template.defaultQueuePolicy.allowRejoinOnNoShow,
        oneActiveTicketPerCustomer: template.defaultQueuePolicy.oneActiveTicketPerCustomer,
        priceMinor: starter.priceMinor,
        currency: starter.currency,
        walkInEnabled: starter.walkInEnabled,
        appointmentsEnabled: starter.appointmentsEnabled,
        allowStaffSelection: starter.allowStaffSelection,
        requiredDocuments: starter.requiredDocuments,
        customerInstructions: starter.customerInstructions,
      },
    });

    for (let idx = 0; idx < starter.intakeFields.length; idx++) {
      const f = starter.intakeFields[idx]!;
      await prisma.serviceIntakeField.upsert({
        where: { serviceId_key: { serviceId: svc.id, key: f.key } },
        update: {
          label: f.label,
          fieldType: f.fieldType,
          required: f.required,
          optionsJson: f.options ?? [],
          placeholder: f.placeholder ?? null,
          helpText: f.helpText ?? null,
          sortOrder: idx,
          isActive: true,
        },
        create: {
          organizationId,
          branchId,
          serviceId: svc.id,
          key: f.key,
          label: f.label,
          fieldType: f.fieldType,
          required: f.required,
          optionsJson: f.options ?? [],
          placeholder: f.placeholder ?? null,
          helpText: f.helpText ?? null,
          sortOrder: idx,
        },
      });
    }

    const openQueue = await prisma.queue.findFirst({
      where: { serviceId: svc.id, status: QUEUE_STATUS.OPEN },
    });
    if (!openQueue) {
      await prisma.queue.create({
        data: {
          organizationId,
          branchId,
          serviceId: svc.id,
          name: `${starter.name} — Live Queue`,
          status: QUEUE_STATUS.OPEN,
          openedAt: new Date(),
        },
      });
    }

    createdServices.push({ id: svc.id, code: svc.code, name: svc.name });
  }

  return createdServices;
}

async function main() {
  const prisma = getPrisma();

  await prisma.systemSetting.upsert({
    where: { key: 'platform.version' },
    update: { value: { version: '2.0.0', phase: 1 } },
    create: { key: 'platform.version', value: { version: '2.0.0', phase: 1 } },
  });

  const ownerPassHash = await hashPassword('DemoOwner!2026');
  const opPassHash = await hashPassword('DemoOperator!2026');

  const owner = await prisma.user.upsert({
    where: { username: 'demo_owner' },
    update: { displayName: 'Campus Admin Director', isActive: true },
    create: {
      username: 'demo_owner',
      email: 'director@campusservices.local',
      displayName: 'Campus Admin Director',
      platformRole: ROLES.CUSTOMER,
    },
  });

  await prisma.authIdentity.upsert({
    where: { userId_provider: { userId: owner.id, provider: 'local' } },
    update: { passwordHash: ownerPassHash },
    create: {
      userId: owner.id,
      provider: 'local',
      subject: owner.id,
      passwordHash: ownerPassHash,
    },
  });

  const operator = await prisma.user.upsert({
    where: { username: 'demo_operator' },
    update: { displayName: 'Ananya Deshmukh', isActive: true },
    create: {
      username: 'demo_operator',
      email: 'ananya.desk@campusservices.local',
      displayName: 'Ananya Deshmukh',
      platformRole: ROLES.CUSTOMER,
    },
  });

  await prisma.authIdentity.upsert({
    where: { userId_provider: { userId: operator.id, provider: 'local' } },
    update: { passwordHash: opPassHash },
    create: {
      userId: operator.id,
      provider: 'local',
      subject: operator.id,
      passwordHash: opPassHash,
    },
  });

  // 1. EDUCATION DEMO — Campus Student Services (Lead Vertical Slice)
  const eduOrg = await prisma.organization.upsert({
    where: { slug: 'demo-campus' },
    update: {
      name: 'Campus Student Services',
      industry: INDUSTRIES.EDUCATION,
      description:
        'Centralized university administrative block for tuition fee verification, bonafide certificates, transcripts, and admissions.',
      contactPhone: '+91-20-4100-2200',
      contactEmail: 'helpdesk@campusservices.local',
      publicEnabled: true,
      onboardingCompletedAt: new Date(),
      isActive: true,
    },
    create: {
      slug: 'demo-campus',
      name: 'Campus Student Services',
      industry: INDUSTRIES.EDUCATION,
      description:
        'Centralized university administrative block for tuition fee verification, bonafide certificates, transcripts, and admissions.',
      contactPhone: '+91-20-4100-2200',
      contactEmail: 'helpdesk@campusservices.local',
      publicEnabled: true,
      onboardingCompletedAt: new Date(),
    },
  });

  const eduBranch = await prisma.branch.upsert({
    where: { slug: 'campus-admin' },
    update: {
      name: 'Student Services Block',
      operationalStatus: BRANCH_OPERATIONAL_STATUS.OPEN,
      customerInstructions: 'Bring your physical Student ID card to the desk when called.',
      isActive: true,
    },
    create: {
      organizationId: eduOrg.id,
      slug: 'campus-admin',
      name: 'Student Services Block',
      timezone: 'Asia/Kolkata',
      address: 'Academic Block A, Ground Floor',
      contactPhone: '+91-20-4100-2210',
      customerInstructions: 'Bring your physical Student ID card to the desk when called.',
      operationalStatus: BRANCH_OPERATIONAL_STATUS.OPEN,
    },
  });

  await ensureWeeklyHours(prisma, eduOrg.id, eduBranch.id, true);

  await prisma.membership.upsert({
    where: { organizationId_userId: { organizationId: eduOrg.id, userId: owner.id } },
    update: { role: ROLES.ORGANIZATION_OWNER, isActive: true },
    create: {
      organizationId: eduOrg.id,
      userId: owner.id,
      role: ROLES.ORGANIZATION_OWNER,
    },
  });

  await prisma.membership.upsert({
    where: { organizationId_userId: { organizationId: eduOrg.id, userId: operator.id } },
    update: { role: ROLES.COUNTER_OPERATOR, branchId: eduBranch.id, isActive: true },
    create: {
      organizationId: eduOrg.id,
      userId: operator.id,
      branchId: eduBranch.id,
      role: ROLES.COUNTER_OPERATOR,
    },
  });

  const eduServices = await seedIndustryStarterServices(
    prisma,
    eduOrg.id,
    eduBranch.id,
    INDUSTRIES.EDUCATION,
  );
  const feeSvc = eduServices.find((s) => s.code === 'FEE')!;
  const docSvc = eduServices.find((s) => s.code === 'DOC')!;

  const eduDesk1 = await prisma.counter.upsert({
    where: { branchId_name: { branchId: eduBranch.id, name: 'Desk 01 (Fees & Accounts)' } },
    update: { isActive: true, status: COUNTER_STATUS.AVAILABLE, activeServiceId: feeSvc.id },
    create: {
      organizationId: eduOrg.id,
      branchId: eduBranch.id,
      name: 'Desk 01 (Fees & Accounts)',
      status: COUNTER_STATUS.AVAILABLE,
      activeServiceId: feeSvc.id,
      assignedOperatorUserId: operator.id,
    },
  });

  const eduDesk2 = await prisma.counter.upsert({
    where: { branchId_name: { branchId: eduBranch.id, name: 'Desk 02 (Certificates)' } },
    update: { isActive: true, status: COUNTER_STATUS.AVAILABLE, activeServiceId: docSvc.id },
    create: {
      organizationId: eduOrg.id,
      branchId: eduBranch.id,
      name: 'Desk 02 (Certificates)',
      status: COUNTER_STATUS.AVAILABLE,
      activeServiceId: docSvc.id,
    },
  });

  for (const s of eduServices) {
    await prisma.counterService.upsert({
      where: { counterId_serviceId: { counterId: eduDesk1.id, serviceId: s.id } },
      update: {},
      create: {
        organizationId: eduOrg.id,
        branchId: eduBranch.id,
        counterId: eduDesk1.id,
        serviceId: s.id,
      },
    });
    await prisma.counterService.upsert({
      where: { counterId_serviceId: { counterId: eduDesk2.id, serviceId: s.id } },
      update: {},
      create: {
        organizationId: eduOrg.id,
        branchId: eduBranch.id,
        counterId: eduDesk2.id,
        serviceId: s.id,
      },
    });
  }

  const officer1 = await prisma.staffProfile.upsert({
    where: { organizationId_userId: { organizationId: eduOrg.id, userId: operator.id } },
    update: {
      displayName: 'Ananya Deshmukh',
      title: 'Senior Accounts Officer',
      branchId: eduBranch.id,
      assignedCounterId: eduDesk1.id,
      status: STAFF_AVAILABILITY_STATUS.AVAILABLE,
      isActive: true,
    },
    create: {
      organizationId: eduOrg.id,
      branchId: eduBranch.id,
      userId: operator.id,
      displayName: 'Ananya Deshmukh',
      title: 'Senior Accounts Officer',
      assignedCounterId: eduDesk1.id,
      status: STAFF_AVAILABILITY_STATUS.AVAILABLE,
      publicVisible: true,
    },
  });

  for (const s of eduServices) {
    await prisma.staffServiceAssignment.upsert({
      where: { staffId_serviceId: { staffId: officer1.id, serviceId: s.id } },
      update: {},
      create: {
        organizationId: eduOrg.id,
        branchId: eduBranch.id,
        staffId: officer1.id,
        serviceId: s.id,
      },
    });
  }

  // 2. HEALTHCARE DEMO — CarePoint Clinic
  const clinicOrg = await prisma.organization.upsert({
    where: { slug: 'carepoint-clinic' },
    update: {
      name: 'CarePoint Clinic',
      industry: INDUSTRIES.HEALTHCARE,
      description:
        'Outpatient family medicine, specialist consultations, and diagnostic phlebotomy with transparent turn tracking.',
      contactPhone: '+91-20-4800-1100',
      publicEnabled: true,
      onboardingCompletedAt: new Date(),
      isActive: true,
    },
    create: {
      slug: 'carepoint-clinic',
      name: 'CarePoint Clinic',
      industry: INDUSTRIES.HEALTHCARE,
      description:
        'Outpatient family medicine, specialist consultations, and diagnostic phlebotomy with transparent turn tracking.',
      contactPhone: '+91-20-4800-1100',
      publicEnabled: true,
      onboardingCompletedAt: new Date(),
    },
  });

  const clinicBranch = await prisma.branch.upsert({
    where: { slug: 'carepoint-main' },
    update: {
      name: 'CarePoint Clinic — Indiranagar',
      operationalStatus: BRANCH_OPERATIONAL_STATUS.OPEN,
      isActive: true,
    },
    create: {
      organizationId: clinicOrg.id,
      slug: 'carepoint-main',
      name: 'CarePoint Clinic — Indiranagar',
      timezone: 'Asia/Kolkata',
      address: '42 12th Main Road, Indiranagar, Bengaluru',
      customerInstructions:
        'Check in at the kiosk or on your phone; wait comfortably until your token is announced.',
      operationalStatus: BRANCH_OPERATIONAL_STATUS.OPEN,
    },
  });

  await ensureWeeklyHours(prisma, clinicOrg.id, clinicBranch.id, true);
  await prisma.membership.upsert({
    where: { organizationId_userId: { organizationId: clinicOrg.id, userId: owner.id } },
    update: { role: ROLES.ORGANIZATION_OWNER, isActive: true },
    create: {
      organizationId: clinicOrg.id,
      userId: owner.id,
      role: ROLES.ORGANIZATION_OWNER,
    },
  });

  const clinicServices = await seedIndustryStarterServices(
    prisma,
    clinicOrg.id,
    clinicBranch.id,
    INDUSTRIES.HEALTHCARE,
  );
  const clinicGen = clinicServices.find((s) => s.code === 'GEN')!;
  const clinicSpec = clinicServices.find((s) => s.code === 'SPEC')!;

  const room1 = await prisma.counter.upsert({
    where: { branchId_name: { branchId: clinicBranch.id, name: 'Consultation Room 1' } },
    update: { isActive: true, status: COUNTER_STATUS.AVAILABLE, activeServiceId: clinicGen.id },
    create: {
      organizationId: clinicOrg.id,
      branchId: clinicBranch.id,
      name: 'Consultation Room 1',
      status: COUNTER_STATUS.AVAILABLE,
      activeServiceId: clinicGen.id,
    },
  });
  const room2 = await prisma.counter.upsert({
    where: { branchId_name: { branchId: clinicBranch.id, name: 'Consultation Room 2' } },
    update: { isActive: true, status: COUNTER_STATUS.AVAILABLE, activeServiceId: clinicSpec.id },
    create: {
      organizationId: clinicOrg.id,
      branchId: clinicBranch.id,
      name: 'Consultation Room 2',
      status: COUNTER_STATUS.AVAILABLE,
      activeServiceId: clinicSpec.id,
    },
  });

  for (const s of clinicServices) {
    await prisma.counterService.upsert({
      where: { counterId_serviceId: { counterId: room1.id, serviceId: s.id } },
      update: {},
      create: {
        organizationId: clinicOrg.id,
        branchId: clinicBranch.id,
        counterId: room1.id,
        serviceId: s.id,
      },
    });
    await prisma.counterService.upsert({
      where: { counterId_serviceId: { counterId: room2.id, serviceId: s.id } },
      update: {},
      create: {
        organizationId: clinicOrg.id,
        branchId: clinicBranch.id,
        counterId: room2.id,
        serviceId: s.id,
      },
    });
  }

  const existingDoctors = await prisma.staffProfile.findMany({
    where: { organizationId: clinicOrg.id, branchId: clinicBranch.id },
  });
  if (existingDoctors.length === 0) {
    const drSharma = await prisma.staffProfile.create({
      data: {
        organizationId: clinicOrg.id,
        branchId: clinicBranch.id,
        displayName: 'Dr. Rohan Sharma',
        title: 'General Physician (MBBS, MD)',
        publicVisible: true,
        status: STAFF_AVAILABILITY_STATUS.AVAILABLE,
        assignedCounterId: room1.id,
      },
    });
    const drNair = await prisma.staffProfile.create({
      data: {
        organizationId: clinicOrg.id,
        branchId: clinicBranch.id,
        displayName: 'Dr. Meera Nair',
        title: 'Internal Medicine Specialist',
        publicVisible: true,
        status: STAFF_AVAILABILITY_STATUS.AVAILABLE,
        assignedCounterId: room2.id,
      },
    });
    for (const svc of clinicServices) {
      await prisma.staffServiceAssignment.create({
        data: {
          organizationId: clinicOrg.id,
          branchId: clinicBranch.id,
          staffId: drSharma.id,
          serviceId: svc.id,
        },
      });
      await prisma.staffServiceAssignment.create({
        data: {
          organizationId: clinicOrg.id,
          branchId: clinicBranch.id,
          staffId: drNair.id,
          serviceId: svc.id,
        },
      });
    }
  }

  // 3. SALON DEMO — The Grooming Studio
  const salonOrg = await prisma.organization.upsert({
    where: { slug: 'the-grooming-studio' },
    update: {
      name: 'The Grooming Studio',
      industry: INDUSTRIES.SALON,
      description:
        'Modern hair studio & barbershop with stylist selection, transparent pricing, and wait-free check-in.',
      contactPhone: '+91-20-4900-3300',
      publicEnabled: true,
      onboardingCompletedAt: new Date(),
      isActive: true,
    },
    create: {
      slug: 'the-grooming-studio',
      name: 'The Grooming Studio',
      industry: INDUSTRIES.SALON,
      description:
        'Modern hair studio & barbershop with stylist selection, transparent pricing, and wait-free check-in.',
      contactPhone: '+91-20-4900-3300',
      publicEnabled: true,
      onboardingCompletedAt: new Date(),
    },
  });

  const salonBranch = await prisma.branch.upsert({
    where: { slug: 'grooming-studio-koramangala' },
    update: {
      name: 'The Grooming Studio — Koramangala',
      operationalStatus: BRANCH_OPERATIONAL_STATUS.OPEN,
      isActive: true,
    },
    create: {
      organizationId: salonOrg.id,
      slug: 'grooming-studio-koramangala',
      name: 'The Grooming Studio — Koramangala',
      timezone: 'Asia/Kolkata',
      address: '18 80 Feet Road, Koramangala, Bengaluru',
      customerInstructions: 'Pick your preferred stylist or choose First Available.',
      operationalStatus: BRANCH_OPERATIONAL_STATUS.OPEN,
    },
  });

  await ensureWeeklyHours(prisma, salonOrg.id, salonBranch.id, false);
  await prisma.membership.upsert({
    where: { organizationId_userId: { organizationId: salonOrg.id, userId: owner.id } },
    update: { role: ROLES.ORGANIZATION_OWNER, isActive: true },
    create: {
      organizationId: salonOrg.id,
      userId: owner.id,
      role: ROLES.ORGANIZATION_OWNER,
    },
  });

  const salonServices = await seedIndustryStarterServices(
    prisma,
    salonOrg.id,
    salonBranch.id,
    INDUSTRIES.SALON,
  );
  const salonCut = salonServices.find((s) => s.code === 'CUT')!;

  const chairNames = ['Chair 01', 'Chair 02', 'Chair 03'];
  const chairs = [];
  for (const cName of chairNames) {
    const chair = await prisma.counter.upsert({
      where: { branchId_name: { branchId: salonBranch.id, name: cName } },
      update: { isActive: true, status: COUNTER_STATUS.AVAILABLE, activeServiceId: salonCut.id },
      create: {
        organizationId: salonOrg.id,
        branchId: salonBranch.id,
        name: cName,
        status: COUNTER_STATUS.AVAILABLE,
        activeServiceId: salonCut.id,
      },
    });
    for (const s of salonServices) {
      await prisma.counterService.upsert({
        where: { counterId_serviceId: { counterId: chair.id, serviceId: s.id } },
        update: {},
        create: {
          organizationId: salonOrg.id,
          branchId: salonBranch.id,
          counterId: chair.id,
          serviceId: s.id,
        },
      });
    }
    chairs.push(chair);
  }

  const existingStylists = await prisma.staffProfile.findMany({
    where: { organizationId: salonOrg.id, branchId: salonBranch.id },
  });
  if (existingStylists.length === 0) {
    const stylists = [
      { name: 'Priya Kapoor', title: 'Creative Director & Colorist', chair: chairs[0]!.id },
      { name: 'Vikram Singh', title: 'Master Barber', chair: chairs[1]!.id },
      { name: 'Sana Khan', title: 'Senior Stylist', chair: chairs[2]!.id },
    ];
    for (const st of stylists) {
      const sp = await prisma.staffProfile.create({
        data: {
          organizationId: salonOrg.id,
          branchId: salonBranch.id,
          displayName: st.name,
          title: st.title,
          publicVisible: true,
          status: STAFF_AVAILABILITY_STATUS.AVAILABLE,
          assignedCounterId: st.chair,
        },
      });
      for (const s of salonServices) {
        await prisma.staffServiceAssignment.create({
          data: {
            organizationId: salonOrg.id,
            branchId: salonBranch.id,
            staffId: sp.id,
            serviceId: s.id,
          },
        });
      }
    }
  }

  console.log(
    'Seeded QueueFlow 2.0 multi-industry workspaces: Campus Student Services, CarePoint Clinic, and The Grooming Studio.',
  );
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await disconnectDatabase();
  });
