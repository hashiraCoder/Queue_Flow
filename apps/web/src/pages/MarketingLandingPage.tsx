import {
  ArrowRight,
  BarChart3,
  Building2,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ClipboardList,
  GraduationCap,
  Monitor,
  QrCode,
  Scissors,
  Sparkles,
  Stethoscope,
  Ticket,
  Users,
} from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge, Card, CardContent } from '../components/ui';
import { useAuth } from '../hooks/useAuth';
import { listPublicBranches } from '../lib/api-client';

type SolutionKey = 'HEALTHCARE' | 'SALON' | 'EDUCATION';

interface SolutionProfile {
  key: SolutionKey;
  label: string;
  headline: string;
  description: string;
  demoSlug: string;
  demoOrgName: string;
  terminology: Array<{ term: string; value: string }>;
  highlights: string[];
}

const SOLUTIONS: SolutionProfile[] = [
  {
    key: 'HEALTHCARE',
    label: 'Clinics & Healthcare',
    headline: 'Administrative patient flow across doctors and consultation rooms',
    description:
      'Let walk-in patients scan a reception QR code, complete short administrative intake questions on their phone, and book follow-up consultation slots without standing at the front desk.',
    demoSlug: 'carepoint-clinic',
    demoOrgName: 'CarePoint Clinic',
    terminology: [
      { term: 'Visitor role', value: 'Patient' },
      { term: 'Specialist', value: 'Doctor' },
      { term: 'Station', value: 'Consultation Room' },
    ],
    highlights: [
      'Separate General Consultation, Diagnostics, and Follow-up queues',
      'Doctor selection and room-level check-in coordination',
      'Pre-visit checklists (referral slip, lab reports, photo ID)',
    ],
  },
  {
    key: 'SALON',
    label: 'Salons & Studios',
    headline: 'Keep stylists booked and walk-ins moving seamlessly',
    description:
      'Display clear service pricing and estimated durations up front, let clients pick their favorite stylist, and blend booked appointments cleanly into the live chair schedule.',
    demoSlug: 'the-grooming-studio',
    demoOrgName: 'The Grooming Studio',
    terminology: [
      { term: 'Visitor role', value: 'Client' },
      { term: 'Specialist', value: 'Stylist' },
      { term: 'Station', value: 'Chair' },
    ],
    highlights: [
      'Visible service pricing & duration expectations before check-in',
      'Optional stylist preference and shift availability awareness',
      'Lobby kiosk tablet check-in for walk-in studio guests',
    ],
  },
  {
    key: 'EDUCATION',
    label: 'Colleges & Campuses',
    headline: 'Eliminate peak-week crowds at fee, document, and admissions windows',
    description:
      'Guide students through document verification, certificate requests, and fee counter lines with clear pre-counter intake forms and wall-mounted lobby TV boards.',
    demoSlug: 'demo-campus',
    demoOrgName: 'Campus Student Services',
    terminology: [
      { term: 'Visitor role', value: 'Student' },
      { term: 'Specialist', value: 'Officer' },
      { term: 'Station', value: 'Service Window' },
    ],
    highlights: [
      'Structured intake fields (Student ID & required document confirmation)',
      'Cross-window ticket transfer without losing arrival context',
      'Peak-hour and wait-time visibility across campus blocks',
    ],
  },
];

const FAQS = [
  {
    q: 'Do visitors need to download an app to join a queue?',
    a: 'No. Visitors scan a branch QR code or open a shareable link in any mobile browser to take a ticket, answer short check-in prompts, and watch live turn updates.',
  },
  {
    q: 'Can one service handle both booked appointments and walk-ins?',
    a: 'Yes. Customers can book time slots in advance based on business hours and staff schedules, check in upon arrival, and move directly to the live priority tier ahead of regular walk-ins.',
  },
  {
    q: 'What happens for walk-in guests who do not have a smartphone handy?',
    a: 'Every branch includes an auto-resetting Kiosk page (/kiosk/branch-slug) designed for reception tablets, plus desk staff can create staff-assisted walk-in tickets in seconds.',
  },
  {
    q: 'Can one organization manage multiple branches and teams?',
    a: 'Yes. Organizations support multiple branches, distinct opening hours and holiday closures, staff profiles with shift rosters, and isolated permissions per branch.',
  },
];

export function MarketingLandingPage() {
  const { auth } = useAuth();
  const [selectedSolution, setSelectedSolution] = useState<SolutionKey>('HEALTHCARE');
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);
  const isUserSignedIn = Boolean(auth?.authenticated && auth.actorType === 'user');
  const activeProfile = SOLUTIONS.find((s) => s.key === selectedSolution) ?? SOLUTIONS[0]!;
  const publicBranchesQuery = useQuery({
    queryKey: ['public', 'branches'],
    queryFn: listPublicBranches,
  });
  const publicBranches = publicBranchesQuery.data?.branches ?? [];
  const hasOrgSlug = (slug: string) => publicBranches.some((b) => b.organizationSlug === slug);
  const hasBranchSlug = (slug: string) => publicBranches.some((b) => b.slug === slug);
  const hasSeededDemos =
    hasOrgSlug('carepoint-clinic') ||
    hasOrgSlug('the-grooming-studio') ||
    hasBranchSlug('campus-admin');
  const firstBranch = publicBranches[0] ?? null;

  const clinicTarget = hasOrgSlug('carepoint-clinic')
    ? '/business/carepoint-clinic'
    : firstBranch
      ? `/business/${firstBranch.organizationSlug}`
      : '/directory';
  const kioskTarget = hasBranchSlug('campus-admin')
    ? '/kiosk/campus-admin'
    : firstBranch
      ? `/kiosk/${firstBranch.slug}`
      : '/directory';
  const industryStorefrontTarget = hasOrgSlug(activeProfile.demoSlug)
    ? `/business/${activeProfile.demoSlug}`
    : firstBranch
      ? `/business/${firstBranch.organizationSlug}`
      : '/directory';

  return (
    <div className="space-y-14 pb-8">
      {/* Section Anchor Navigation */}
      <nav
        aria-label="Landing sections"
        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--qf-border)] bg-[var(--qf-surface)] px-4 py-2.5 text-xs font-medium text-[var(--qf-text-muted)]"
      >
        <div className="flex flex-wrap items-center gap-4">
          <a href="#product" className="hover:text-[var(--qf-text)]">
            Product
          </a>
          <a href="#solutions" className="hover:text-[var(--qf-text)]">
            Solutions
          </a>
          <a href="#how-it-works" className="hover:text-[var(--qf-text)]">
            How it works
          </a>
          <a href="#features" className="hover:text-[var(--qf-text)]">
            Features
          </a>
          <a href="#demo" className="hover:text-[var(--qf-text)]">
            Live demo
          </a>
          <a href="#faq" className="hover:text-[var(--qf-text)]">
            FAQ
          </a>
        </div>
        <Link
          to="/directory"
          className="inline-flex items-center gap-1 font-semibold text-[var(--qf-accent)] hover:underline"
        >
          <span>Browse active locations</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </nav>

      {/* Hero Section */}
      <section
        id="product"
        className="grid items-center gap-8 rounded-2xl border border-[var(--qf-border)] bg-[var(--qf-surface)] p-6 sm:p-10 lg:grid-cols-12"
      >
        <div className="min-w-0 space-y-5 lg:col-span-7">
          <Badge tone="accent">
            <Sparkles className="h-3 w-3" />
            <span>Service Management &amp; Virtual Queue Platform</span>
          </Badge>
          <h1 className="text-3xl font-bold tracking-tight text-[var(--qf-text)] sm:text-5xl">
            Less waiting. Better service.
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-[var(--qf-text-muted)] sm:text-base">
            Replace crowded lobbies with digital walk-in check-in, booked appointment slots, live
            lobby screens, and a calm operator desk—tailored to your clinic, salon, campus office,
            or service branch.
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Link
              to="/directory"
              className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#4F46E5] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#4338CA] dark:bg-[#818CF8] dark:text-[#0B1120] dark:hover:bg-[#6366F1]"
            >
              <span>Explore live directory</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              to={isUserSignedIn ? '/org/onboarding' : '/register'}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-[var(--qf-border)] bg-[var(--qf-surface)] px-5 text-sm font-semibold text-[var(--qf-text)] transition-colors hover:bg-[var(--qf-surface-subtle)]"
            >
              <Building2 className="h-4 w-4 text-[var(--qf-accent)]" />
              <span>{isUserSignedIn ? 'Open workspace setup' : 'Create business account'}</span>
            </Link>
          </div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-2 text-xs text-[var(--qf-text-muted)]">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
              <span>Zero app download for visitors</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
              <span>Walk-ins &amp; appointments unified</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
              <span>Live wallboards &amp; kiosk mode</span>
            </span>
          </div>
        </div>

        {/* Live Product Preview Mockup Card (Reflects actual QueueFlow screens cleanly) */}
        <div className="min-w-0 lg:col-span-5">
          <div className="rounded-2xl border border-[var(--qf-border)] bg-[var(--qf-bg)] p-5 shadow-xs">
            <div className="flex items-center justify-between border-b border-[var(--qf-border)] pb-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--qf-accent)]">
                  Live Visitor Pass Preview
                </p>
                <p className="mt-0.5 text-sm font-semibold text-[var(--qf-text)]">
                  CarePoint Clinic · Consultation Room 1
                </p>
              </div>
              <Badge tone="warning">Called</Badge>
            </div>
            <div className="my-4 flex items-center justify-between rounded-xl border border-[var(--qf-border)] bg-[var(--qf-surface)] p-4">
              <div>
                <p className="text-xs text-[var(--qf-text-muted)]">Ticket number</p>
                <p className="mt-1 font-mono text-4xl font-bold tracking-tight text-[var(--qf-accent)] tabular-nums">
                  A-104
                </p>
              </div>
              <div className="text-right text-xs text-[var(--qf-text-muted)]">
                <p className="font-semibold text-[var(--qf-text)]">Dr. Priya Nair</p>
                <p className="mt-0.5">General Consultation</p>
                <p className="mt-0.5 text-amber-600 dark:text-amber-400">Turn alerts active</p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <Link
                to={clinicTarget}
                className="flex items-center justify-between rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 py-2 font-medium text-[var(--qf-text)] hover:border-[var(--qf-accent)]"
              >
                <span>
                  {hasOrgSlug('carepoint-clinic')
                    ? 'Open clinic demo'
                    : firstBranch
                      ? 'Open live portal'
                      : 'Browse directory'}
                </span>
                <ArrowRight className="h-3.5 w-3.5 text-[var(--qf-accent)]" />
              </Link>
              <Link
                to={kioskTarget}
                className="flex items-center justify-between rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3 py-2 font-medium text-[var(--qf-text)] hover:border-[var(--qf-accent)]"
              >
                <span>
                  {hasBranchSlug('campus-admin') || firstBranch
                    ? 'Try kiosk view'
                    : 'Set up workspace'}
                </span>
                <ArrowRight className="h-3.5 w-3.5 text-[var(--qf-accent)]" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Industry Solutions */}
      <section id="solutions" className="space-y-5">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--qf-accent)]">
              Industry-adaptive workspace
            </p>
            <h2 className="mt-1 text-2xl font-bold tracking-tight text-[var(--qf-text)]">
              Built to speak your organization&apos;s language
            </h2>
          </div>
          <div className="flex flex-wrap gap-2" role="tablist" aria-label="Select industry">
            {SOLUTIONS.map((sol) => {
              const Icon =
                sol.key === 'HEALTHCARE'
                  ? Stethoscope
                  : sol.key === 'SALON'
                    ? Scissors
                    : GraduationCap;
              const active = sol.key === selectedSolution;
              return (
                <button
                  key={sol.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSelectedSolution(sol.key)}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-[#4F46E5] text-white dark:bg-[#818CF8] dark:text-[#0B1120]'
                      : 'border border-[var(--qf-border)] bg-[var(--qf-surface)] text-[var(--qf-text-muted)] hover:text-[var(--qf-text)]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{sol.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <Card className="overflow-hidden">
          <CardContent className="grid gap-6 p-6 sm:p-8 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-7">
              <Badge tone="neutral">{activeProfile.label}</Badge>
              <h3 className="text-xl font-bold text-[var(--qf-text)]">{activeProfile.headline}</h3>
              <p className="text-sm leading-relaxed text-[var(--qf-text-muted)]">
                {activeProfile.description}
              </p>
              <ul className="space-y-2 pt-1 text-sm text-[var(--qf-text)]">
                {activeProfile.highlights.map((item) => (
                  <li key={item} className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
              <div className="pt-2">
                <Link
                  to={industryStorefrontTarget}
                  className="inline-flex h-10 items-center gap-2 rounded-xl bg-[var(--qf-accent-soft)] px-4 text-xs font-semibold text-[var(--qf-accent)] hover:underline"
                >
                  <span>
                    {hasOrgSlug(activeProfile.demoSlug) || !publicBranchesQuery.isSuccess
                      ? `Visit ${activeProfile.demoOrgName} storefront`
                      : firstBranch
                        ? `Visit ${firstBranch.organizationName} storefront`
                        : 'Browse service directory'}
                  </span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>

            <div className="space-y-3 rounded-xl border border-[var(--qf-border)] bg-[var(--qf-surface-subtle)] p-5 lg:col-span-5">
              <p className="text-xs font-semibold uppercase tracking-wider text-[var(--qf-text-muted)]">
                Tailored terminology &amp; roles
              </p>
              <dl className="space-y-2.5">
                {activeProfile.terminology.map((row) => (
                  <div
                    key={row.term}
                    className="flex items-center justify-between rounded-lg border border-[var(--qf-border)] bg-[var(--qf-surface)] px-3.5 py-2.5 text-sm"
                  >
                    <dt className="text-xs text-[var(--qf-text-muted)]">{row.term}</dt>
                    <dd className="font-semibold text-[var(--qf-text)]">{row.value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </CardContent>
        </Card>
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="space-y-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--qf-accent)]">
            How it works
          </p>
          <h2 className="mt-1 text-2xl font-bold tracking-tight text-[var(--qf-text)]">
            Calm arrivals from check-in to feedback
          </h2>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          {[
            {
              step: '01',
              icon: QrCode,
              title: 'Scan QR, kiosk, or book ahead',
              desc: 'Visitors join online via branch QR codes, tap a lobby tablet kiosk, or reserve an upcoming appointment slot directly from your storefront.',
            },
            {
              step: '02',
              icon: Ticket,
              title: 'Track turns in real time',
              desc: 'Digital tickets update automatically with people ahead, ETA confidence, desk recalls, and optional audio + browser turn notifications.',
            },
            {
              step: '03',
              icon: Users,
              title: 'Serve & balance every station',
              desc: 'Staff work from a focused operator desk with keyboard shortcuts, transfers across queues, and transparent daily analytics.',
            },
          ].map((item) => (
            <Card key={item.step} className="min-w-0">
              <CardContent className="space-y-3 p-6">
                <div className="flex items-center justify-between">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--qf-accent-soft)] text-[var(--qf-accent)]">
                    <item.icon className="h-5 w-5" />
                  </div>
                  <span className="font-mono text-xs font-bold text-[var(--qf-text-muted)]">
                    STEP {item.step}
                  </span>
                </div>
                <h3 className="text-base font-bold text-[var(--qf-text)]">{item.title}</h3>
                <p className="text-xs leading-relaxed text-[var(--qf-text-muted)]">{item.desc}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      {/* Features Grid */}
      <section id="features" className="space-y-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--qf-accent)]">
            Capabilities
          </p>
          <h2 className="mt-1 text-2xl font-bold tracking-tight text-[var(--qf-text)]">
            Everything front-desk teams and managers rely on
          </h2>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[
            {
              icon: CalendarClock,
              title: 'Unified appointments & walk-ins',
              desc: 'Slot scheduling respects branch hours, holiday exceptions, and staff shifts. Checked-in bookings automatically receive priority over standard walk-ins.',
            },
            {
              icon: ClipboardList,
              title: 'Dynamic service intake forms',
              desc: 'Collect required student IDs, visit categories, or confirmation checkboxes before a visitor ever reaches the station.',
            },
            {
              icon: Monitor,
              title: 'TV display boards & kiosk stations',
              desc: 'Download high-resolution PNG QR codes, print entrance posters, run lobby screens with chime alerts, and reset kiosk tablets automatically.',
            },
            {
              icon: Users,
              title: 'Roster & single-station safety',
              desc: 'Assign staff profiles to rooms or windows with double-assignment locks and live break requests.',
            },
            {
              icon: BarChart3,
              title: 'Honest staffing analytics',
              desc: 'See percentile waits, visit channels, post-visit satisfaction ratings, and clear capacity health states with zero fabricated placeholders.',
            },
            {
              icon: Building2,
              title: 'Guided 7-step setup wizard',
              desc: 'Configure your industry template, first branch, starter services, staff roster, and QR posters in one resumable onboarding flow.',
            },
          ].map((feat) => (
            <Card key={feat.title} className="min-w-0">
              <CardContent className="space-y-2.5 p-5">
                <feat.icon className="h-5 w-5 text-[var(--qf-accent)]" />
                <h3 className="text-sm font-bold text-[var(--qf-text)]">{feat.title}</h3>
                <p className="text-xs leading-relaxed text-[var(--qf-text-muted)]">{feat.desc}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      {/* Live Demo Strip */}
      <section
        id="demo"
        className="rounded-2xl border border-[var(--qf-border)] bg-[var(--qf-surface)] p-6 sm:p-8"
      >
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--qf-accent)]">
              Live sandbox walkthrough
            </p>
            <h2 className="mt-1 text-xl font-bold text-[var(--qf-text)]">
              Explore live seeded businesses right in your browser
            </h2>
            <p className="mt-1 text-xs text-[var(--qf-text-muted)]">
              Join a sample queue as a guest visitor, view public display screens, or sign in with
              your workspace account.
            </p>
          </div>
          <Link
            to="/directory"
            className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl bg-[#4F46E5] px-4 text-xs font-semibold text-white hover:bg-[#4338CA] dark:bg-[#818CF8] dark:text-[#0B1120]"
          >
            <span>Open public directory</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {hasSeededDemos
            ? [
                {
                  title: 'CarePoint Clinic',
                  sub: 'Clinics & Doctors portal',
                  to: '/business/carepoint-clinic',
                },
                {
                  title: 'The Grooming Studio',
                  sub: 'Salons & Stylists portal',
                  to: '/business/the-grooming-studio',
                },
                {
                  title: 'Campus Display TV',
                  sub: 'Live waiting room screen',
                  to: '/display/campus-admin',
                },
                {
                  title: 'Campus Lobby Kiosk',
                  sub: 'Auto-reset check-in station',
                  to: '/kiosk/campus-admin',
                },
              ].map((link) => (
                <Link
                  key={link.to}
                  to={link.to}
                  className="flex items-center justify-between rounded-xl border border-[var(--qf-border)] bg-[var(--qf-bg)] p-3.5 transition-colors hover:border-[var(--qf-accent)]"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[var(--qf-text)]">
                      {link.title}
                    </p>
                    <p className="truncate text-xs text-[var(--qf-text-muted)]">{link.sub}</p>
                  </div>
                  <ArrowRight className="h-4 w-4 shrink-0 text-[var(--qf-accent)]" />
                </Link>
              ))
            : publicBranches.length > 0
              ? publicBranches.slice(0, 4).map((branch) => (
                  <Link
                    key={branch.id}
                    to={`/b/${branch.slug}`}
                    className="flex items-center justify-between rounded-xl border border-[var(--qf-border)] bg-[var(--qf-bg)] p-3.5 transition-colors hover:border-[var(--qf-accent)]"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-[var(--qf-text)]">
                        {branch.organizationName}
                      </p>
                      <p className="truncate text-xs text-[var(--qf-text-muted)]">{branch.name}</p>
                    </div>
                    <ArrowRight className="h-4 w-4 shrink-0 text-[var(--qf-accent)]" />
                  </Link>
                ))
              : [
                  {
                    title: isUserSignedIn ? 'Open workspace setup' : 'Create business account',
                    sub: 'Launch your branches, services & QR check-in',
                    to: isUserSignedIn ? '/org/onboarding' : '/register',
                  },
                  {
                    title: 'Service directory',
                    sub: 'Live locations appear automatically once published',
                    to: '/directory',
                  },
                ].map((link) => (
                  <Link
                    key={link.to}
                    to={link.to}
                    className="flex items-center justify-between rounded-xl border border-[var(--qf-border)] bg-[var(--qf-bg)] p-3.5 transition-colors hover:border-[var(--qf-accent)] sm:col-span-1 lg:col-span-2"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-[var(--qf-text)]">
                        {link.title}
                      </p>
                      <p className="truncate text-xs text-[var(--qf-text-muted)]">{link.sub}</p>
                    </div>
                    <ArrowRight className="h-4 w-4 shrink-0 text-[var(--qf-accent)]" />
                  </Link>
                ))}
        </div>
      </section>

      {/* FAQ Accordion */}
      <section id="faq" className="space-y-4">
        <h2 className="text-2xl font-bold tracking-tight text-[var(--qf-text)]">
          Frequently asked questions
        </h2>
        <div className="space-y-2.5">
          {FAQS.map((item, idx) => {
            const isOpen = openFaqIndex === idx;
            return (
              <div
                key={item.q}
                className="rounded-xl border border-[var(--qf-border)] bg-[var(--qf-surface)]"
              >
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpenFaqIndex(isOpen ? null : idx)}
                  className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left text-sm font-semibold text-[var(--qf-text)]"
                >
                  <span>{item.q}</span>
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 text-[var(--qf-text-muted)] transition-transform ${
                      isOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {isOpen && (
                  <p className="border-t border-[var(--qf-border)] px-4 py-3 text-xs leading-relaxed text-[var(--qf-text-muted)]">
                    {item.a}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
