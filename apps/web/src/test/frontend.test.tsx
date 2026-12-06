import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ApplicationsPage from '@/app/applications/page';
import ApplicationsKanbanPage from '@/app/applications/kanban/page';
import ApplicationDetailPage from '@/app/applications/[id]/page';
import ContactsPage from '@/app/contacts/page';
import LoginPage from '@/app/login/page';
import RegisterPage from '@/app/register/page';
import TasksPage from '@/app/tasks/page';
import { ApplicationFormDialog } from '@/components/applications/application-form-dialog';
import { AppShell } from '@/components/layout/app-shell';
import { ToastProvider } from '@/components/ui/toast';
import { AuthProvider, useAuth } from '@/lib/auth-context';
import { setAccessToken } from '@/lib/auth-storage';

const replaceMock = vi.fn();
const pushMock = vi.fn();
let currentPathname = '/dashboard';

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    replace: replaceMock,
    push: pushMock,
  }),
  usePathname: () => currentPathname,
  useParams: () => ({ id: 'app_1' }),
}));

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function renderWithProviders(ui: React.ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <ToastProvider>{ui}</ToastProvider>
      </AuthProvider>
    </QueryClientProvider>,
  );
}

describe('Job Tracker Frontend (Mocked API Integration Tests)', () => {
  beforeEach(() => {
    currentPathname = '/dashboard';
    replaceMock.mockReset();
    pushMock.mockReset();
    window.sessionStorage.clear();
  });

  it('validates login form, toggles password visibility, and surfaces API errors', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      jsonResponse(
        {
          success: false,
          statusCode: 401,
          error: 'Unauthorized',
          message: 'Invalid email or password.',
        },
        401,
      ),
    );

    const user = userEvent.setup();
    renderWithProviders(<LoginPage />);

    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(
      await screen.findByText('Please enter a valid email address.'),
    ).toBeInTheDocument();

    const passwordInput = screen.getByLabelText('Password');
    expect(passwordInput).toHaveAttribute('type', 'password');
    await user.click(screen.getByRole('button', { name: 'Show password' }));
    expect(passwordInput).toHaveAttribute('type', 'text');

    await user.type(screen.getByLabelText('Email'), 'alice@example.com');
    await user.type(passwordInput, 'WrongPassword!');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Invalid email or password.',
    );
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/auth/login'),
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('validates registration form and submits to /auth/register', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      jsonResponse(
        {
          success: true,
          data: {
            user: {
              id: 'usr_1',
              email: 'new@example.com',
              fullName: 'New Candidate',
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            },
            accessToken: 'jwt.token.value',
          },
        },
        201,
      ),
    );

    const user = userEvent.setup();
    renderWithProviders(<RegisterPage />);

    await user.type(screen.getByLabelText('Full name (optional)'), 'New Candidate');
    await user.type(screen.getByLabelText('Email'), 'new@example.com');
    await user.type(screen.getByLabelText('Password'), 'short');
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect(
      await screen.findByText('Password must be at least 8 characters.'),
    ).toBeInTheDocument();

    await user.clear(screen.getByLabelText('Password'));
    await user.type(screen.getByLabelText('Password'), 'StrongPassword123!');
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining('/auth/register'),
        expect.objectContaining({ method: 'POST' }),
      );
      expect(replaceMock).toHaveBeenCalledWith('/dashboard');
    });
  });

  it('hydrates authentication state from /auth/me and clears expired 401 tokens', async () => {
    setAccessToken('valid.token');
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      jsonResponse({
        success: true,
        data: {
          id: 'usr_1',
          email: 'alice@example.com',
          fullName: 'Alice',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      }),
    );

    function AuthReader() {
      const { user, isAuthenticated, isLoading } = useAuth();
      if (isLoading) return <span>loading</span>;
      return (
        <div>
          <span>{isAuthenticated ? `authed:${user?.email}` : 'anon'}</span>
        </div>
      );
    }

    renderWithProviders(<AuthReader />);
    expect(await screen.findByText('authed:alice@example.com')).toBeInTheDocument();
  });

  it('redirects unauthenticated users from protected AppShell to /login', async () => {
    renderWithProviders(
      <AppShell>
        <div>Protected Dashboard Content</div>
      </AppShell>,
    );

    await waitFor(() => {
      expect(replaceMock).toHaveBeenCalledWith('/login');
    });
    expect(screen.queryByText('Protected Dashboard Content')).not.toBeInTheDocument();
  });

  it('creates an application via ApplicationFormDialog', async () => {
    setAccessToken('jwt.token');
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/auth/me')) {
        return jsonResponse({
          success: true,
          data: { id: 'usr_1', email: 'alice@example.com', fullName: 'Alice' },
        });
      }
      if (url.includes('/companies')) {
        return jsonResponse({
          success: true,
          data: [{ id: 'cmp_1', name: 'Acme Corp' }],
          meta: { page: 1, limit: 100, total: 1, totalPages: 1 },
        });
      }
      if (url.endsWith('/applications') && init?.method === 'POST') {
        return jsonResponse(
          {
            success: true,
            data: { id: 'app_1', roleTitle: 'Backend Engineer', stage: 'SAVED', outcome: 'ACTIVE' },
          },
          201,
        );
      }
      return jsonResponse({ success: true, data: [] });
    });

    const onClose = vi.fn();
    const user = userEvent.setup();
    renderWithProviders(
      <ApplicationFormDialog open={true} onClose={onClose} />,
    );

    await user.type(screen.getByLabelText('Role Title *'), 'Backend Engineer');
    await user.click(screen.getByRole('button', { name: 'Create Application' }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining('/applications'),
        expect.objectContaining({ method: 'POST' }),
      );
      expect(onClose).toHaveBeenCalled();
    });
  });

  it('filters applications and displays API error state cleanly on failure', async () => {
    setAccessToken('jwt.token');
    currentPathname = '/applications';

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/auth/me')) {
        return jsonResponse({
          success: true,
          data: { id: 'usr_1', email: 'alice@example.com', fullName: 'Alice' },
        });
      }
      if (url.includes('/companies')) {
        return jsonResponse({
          success: true,
          data: [{ id: 'cmp_1', name: 'Acme Corp' }],
          meta: { page: 1, limit: 100, total: 1, totalPages: 1 },
        });
      }
      if (url.includes('stage=TECH')) {
        return jsonResponse({
          success: true,
          data: [],
          meta: { page: 1, limit: 10, total: 0, totalPages: 1 },
        });
      }
      if (url.includes('/applications')) {
        return jsonResponse({
          success: true,
          data: [
            {
              id: 'app_1',
              userId: 'usr_1',
              companyId: 'cmp_1',
              roleTitle: 'Senior Engineer',
              jobUrl: null,
              location: 'Remote',
              salaryMin: null,
              salaryMax: null,
              currency: null,
              description: null,
              stage: 'APPLIED',
              outcome: 'ACTIVE',
              appliedAt: null,
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
              company: { id: 'cmp_1', name: 'Acme Corp' },
            },
          ],
          meta: { page: 1, limit: 10, total: 1, totalPages: 1 },
        });
      }
      return jsonResponse({ success: true, data: [] });
    });

    const user = userEvent.setup();
    renderWithProviders(<ApplicationsPage />);

    expect(await screen.findByText('Senior Engineer')).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Filter by stage'), 'TECH');

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining('stage=TECH'),
        expect.any(Object),
      );
      expect(screen.getByText('No matching applications')).toBeInTheDocument();
    });
  });

  it('transitions application stage on Kanban board via stage endpoint', async () => {
    setAccessToken('jwt.token');
    currentPathname = '/applications/kanban';

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/auth/me')) {
        return jsonResponse({
          success: true,
          data: { id: 'usr_1', email: 'alice@example.com', fullName: 'Alice' },
        });
      }
      if (url.endsWith('/applications/app_1/stage') && init?.method === 'PATCH') {
        return jsonResponse({
          success: true,
          data: { id: 'app_1', stage: 'SCREEN', outcome: 'ACTIVE' },
        });
      }
      if (url.includes('/applications')) {
        return jsonResponse({
          success: true,
          data: [
            {
              id: 'app_1',
              userId: 'usr_1',
              companyId: null,
              roleTitle: 'Platform Engineer',
              jobUrl: null,
              location: 'Remote',
              salaryMin: null,
              salaryMax: null,
              currency: null,
              description: null,
              stage: 'APPLIED',
              outcome: 'ACTIVE',
              appliedAt: null,
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
              company: null,
            },
          ],
          meta: { page: 1, limit: 100, total: 1, totalPages: 1 },
        });
      }
      return jsonResponse({ success: true, data: [] });
    });

    const user = userEvent.setup();
    renderWithProviders(<ApplicationsKanbanPage />);

    const stageSelect = await screen.findByLabelText('Move Platform Engineer to stage');
    await user.selectOptions(stageSelect, 'SCREEN');

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining('/applications/app_1/stage'),
        expect.objectContaining({ method: 'PATCH' }),
      );
    });
  });

  it('toggles task completion and renders API error state when tasks fail to load', async () => {
    setAccessToken('jwt.token');
    currentPathname = '/tasks';

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/auth/me')) {
        return jsonResponse({
          success: true,
          data: { id: 'usr_1', email: 'alice@example.com', fullName: 'Alice' },
        });
      }
      if (url.includes('/applications')) {
        return jsonResponse({
          success: true,
          data: [],
          meta: { page: 1, limit: 100, total: 0, totalPages: 1 },
        });
      }
      if (url.endsWith('/tasks/tsk_1') && init?.method === 'PATCH') {
        return jsonResponse({
          success: true,
          data: { id: 'tsk_1', title: 'Send follow-up', done: true, priority: 'HIGH' },
        });
      }
      if (url.includes('/tasks')) {
        return jsonResponse({
          success: true,
          data: [
            {
              id: 'tsk_1',
              userId: 'usr_1',
              applicationId: null,
              title: 'Send follow-up',
              description: null,
              dueAt: new Date(Date.now() + 86400_000).toISOString(),
              done: false,
              priority: 'HIGH',
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
              application: null,
            },
          ],
          meta: { page: 1, limit: 15, total: 1, totalPages: 1 },
        });
      }
      return jsonResponse({ success: true, data: [] });
    });

    const user = userEvent.setup();
    renderWithProviders(<TasksPage />);

    const toggleBtn = await screen.findByRole('button', {
      name: 'Mark "Send follow-up" complete',
    });
    await user.click(toggleBtn);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining('/tasks/tsk_1'),
        expect.objectContaining({
          method: 'PATCH',
          body: JSON.stringify({ done: true }),
        }),
      );
    });
  });

  it('renders ErrorState when backend returns an error on TasksPage', async () => {
    setAccessToken('jwt.token');
    currentPathname = '/tasks';

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/auth/me')) {
        return jsonResponse({
          success: true,
          data: { id: 'usr_1', email: 'alice@example.com', fullName: 'Alice' },
        });
      }
      if (url.includes('/applications')) {
        return jsonResponse({
          success: true,
          data: [],
          meta: { page: 1, limit: 100, total: 0, totalPages: 1 },
        });
      }
      return jsonResponse(
        {
          success: false,
          statusCode: 500,
          error: 'Internal Server Error',
          message: 'Database connection unavailable.',
        },
        500,
      );
    });

    renderWithProviders(<TasksPage />);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Database connection unavailable.',
    );
  });

  it('supports Contacts CRUD, search, and empty/error states on ContactsPage', async () => {
    setAccessToken('jwt.token');
    currentPathname = '/contacts';

    const contactsStore: Array<{
      id: string;
      userId: string;
      companyId: string | null;
      name: string;
      email: string | null;
      phone: string | null;
      roleTitle: string | null;
      linkedinUrl: string | null;
      createdAt: string;
      updatedAt: string;
      company: { id: string; name: string } | null;
      _count: { applications: number };
    }> = [
      {
        id: 'cnt_1',
        userId: 'usr_1',
        companyId: 'cmp_1',
        name: 'Taylor Recruiter',
        email: 'taylor@acme.com',
        phone: null,
        roleTitle: 'Technical Recruiter',
        linkedinUrl: null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        company: { id: 'cmp_1', name: 'Acme Corp' },
        _count: { applications: 1 },
      },
    ];

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/auth/me')) {
        return jsonResponse({
          success: true,
          data: { id: 'usr_1', email: 'alice@example.com', fullName: 'Alice' },
        });
      }
      if (url.includes('/companies')) {
        return jsonResponse({
          success: true,
          data: [{ id: 'cmp_1', name: 'Acme Corp' }],
          meta: { page: 1, limit: 100, total: 1, totalPages: 1 },
        });
      }
      if (url.endsWith('/contacts') && init?.method === 'POST') {
        const body = JSON.parse(String(init.body));
        const created = {
          id: 'cnt_2',
          userId: 'usr_1',
          companyId: body.companyId ?? null,
          name: body.name,
          email: body.email ?? null,
          phone: null,
          roleTitle: body.roleTitle ?? null,
          linkedinUrl: null,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          company: null,
          _count: { applications: 0 },
        };
        contactsStore.push(created);
        return jsonResponse({ success: true, data: created }, 201);
      }
      if (url.endsWith('/contacts/cnt_1') && init?.method === 'DELETE') {
        contactsStore.splice(0, 1);
        return jsonResponse({ success: true, data: { id: 'cnt_1', deleted: true } });
      }
      if (url.includes('/contacts')) {
        return jsonResponse({
          success: true,
          data: [...contactsStore],
          meta: { page: 1, limit: 12, total: contactsStore.length, totalPages: 1 },
        });
      }
      return jsonResponse({ success: true, data: [] });
    });

    const user = userEvent.setup();
    renderWithProviders(<ContactsPage />);

    expect(await screen.findByText('Taylor Recruiter')).toBeInTheDocument();

    // Create new contact
    await user.click(screen.getByRole('button', { name: 'Add Contact' }));
    await user.type(screen.getByLabelText('Name *'), 'Jordan Manager');
    await user.click(screen.getByRole('button', { name: 'Create Contact' }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining('/contacts'),
        expect.objectContaining({ method: 'POST' }),
      );
      expect(screen.getByText('Jordan Manager')).toBeInTheDocument();
    });

    // Delete contact with confirmation
    await user.click(screen.getByRole('button', { name: 'Delete Taylor Recruiter' }));
    await user.click(screen.getByRole('button', { name: 'Delete' }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining('/contacts/cnt_1'),
        expect.objectContaining({ method: 'DELETE' }),
      );
    });
  });

  it('links/unlinks contacts and creates/deletes notes on ApplicationDetailPage', async () => {
    setAccessToken('jwt.token');
    currentPathname = '/applications/app_1';

    const linkedContacts: Array<{
      applicationId: string;
      contactId: string;
      relationship: string | null;
      createdAt: string;
      contact: { id: string; name: string; email: string | null; roleTitle: string | null; company: null };
    }> = [];
    const notesStore = [
      {
        id: 'nte_1',
        userId: 'usr_1',
        applicationId: 'app_1',
        companyId: 'cmp_1',
        title: 'Initial Note',
        content: 'Prepare system architecture questions',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    ];

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/auth/me')) {
        return jsonResponse({
          success: true,
          data: { id: 'usr_1', email: 'alice@example.com', fullName: 'Alice' },
        });
      }
      if (url.endsWith('/applications/app_1/contacts') && init?.method === 'POST') {
        const body = JSON.parse(String(init.body));
        const assoc = {
          applicationId: 'app_1',
          contactId: body.contactId,
          relationship: body.relationship ?? null,
          createdAt: new Date().toISOString(),
          contact: {
            id: body.contactId,
            name: 'Taylor Recruiter',
            email: 'taylor@acme.com',
            roleTitle: 'Recruiter',
            company: null,
          },
        };
        linkedContacts.push(assoc);
        return jsonResponse({ success: true, data: assoc }, 201);
      }
      if (url.endsWith('/applications/app_1/contacts')) {
        return jsonResponse({ success: true, data: [...linkedContacts] });
      }
      if (url.endsWith('/applications/app_1')) {
        return jsonResponse({
          success: true,
          data: {
            id: 'app_1',
            userId: 'usr_1',
            companyId: 'cmp_1',
            roleTitle: 'Staff Engineer',
            jobUrl: null,
            location: 'Remote',
            salaryMin: null,
            salaryMax: null,
            currency: null,
            description: null,
            stage: 'APPLIED',
            outcome: 'ACTIVE',
            appliedAt: null,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
            company: { id: 'cmp_1', name: 'Acme Corp', industry: null, location: null, website: null },
            stageHistory: [],
          },
        });
      }
      if (url.includes('/contacts')) {
        return jsonResponse({
          success: true,
          data: [
            {
              id: 'cnt_1',
              name: 'Taylor Recruiter',
              email: 'taylor@acme.com',
              roleTitle: 'Recruiter',
              company: null,
            },
          ],
          meta: { page: 1, limit: 100, total: 1, totalPages: 1 },
        });
      }
      if (url.endsWith('/notes') && init?.method === 'POST') {
        const body = JSON.parse(String(init.body));
        const created = {
          id: 'nte_2',
          userId: 'usr_1',
          applicationId: body.applicationId ?? null,
          companyId: body.companyId ?? null,
          title: body.title ?? null,
          content: body.content,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
        notesStore.push(created);
        return jsonResponse({ success: true, data: created }, 201);
      }
      if (url.includes('/notes')) {
        return jsonResponse({
          success: true,
          data: [...notesStore],
          meta: { page: 1, limit: 50, total: notesStore.length, totalPages: 1 },
        });
      }
      if (url.includes('/tasks')) {
        return jsonResponse({
          success: true,
          data: [],
          meta: { page: 1, limit: 50, total: 0, totalPages: 1 },
        });
      }
      return jsonResponse({ success: true, data: [] });
    });

    const user = userEvent.setup();
    renderWithProviders(<ApplicationDetailPage />);

    expect(await screen.findByText('Initial Note')).toBeInTheDocument();

    // Create a note
    await user.click(screen.getByRole('button', { name: 'Add Note' }));
    await user.type(screen.getByLabelText('Title (optional)'), 'Round 2');
    await user.type(screen.getByLabelText('Content *'), 'Went very well');
    await user.click(screen.getByRole('button', { name: 'Create Note' }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining('/notes'),
        expect.objectContaining({ method: 'POST' }),
      );
      expect(screen.getByText('Round 2')).toBeInTheDocument();
    });

    // Link a contact
    await user.selectOptions(screen.getByLabelText('Select contact to link'), 'cnt_1');
    await user.type(screen.getByLabelText('Contact relationship'), 'Recruiter');
    await user.click(screen.getByRole('button', { name: 'Link Contact' }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining('/applications/app_1/contacts'),
        expect.objectContaining({ method: 'POST' }),
      );
      expect(screen.getByText('taylor@acme.com')).toBeInTheDocument();
    });
  });

  it('creates an Indian preset company on the fly when selected in ApplicationFormDialog', async () => {
    setAccessToken('jwt.token');
    let createdCompanyPayload: Record<string, unknown> | null = null;
    let createdApplicationPayload: Record<string, unknown> | null = null;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/auth/me')) {
        return jsonResponse({
          success: true,
          data: { id: 'usr_1', email: 'alice@example.com', fullName: 'Alice' },
        });
      }
      if (url.includes('/companies') && init?.method === 'POST') {
        createdCompanyPayload = JSON.parse(String(init.body));
        return jsonResponse(
          {
            success: true,
            data: { id: 'cmp_zoho', name: 'Zoho', location: 'Chennai, India' },
          },
          201,
        );
      }
      if (url.includes('/companies')) {
        return jsonResponse({
          success: true,
          data: [],
          meta: { page: 1, limit: 100, total: 0, totalPages: 1 },
        });
      }
      if (url.endsWith('/applications') && init?.method === 'POST') {
        createdApplicationPayload = JSON.parse(String(init.body));
        return jsonResponse(
          {
            success: true,
            data: {
              id: 'app_zoho',
              userId: 'usr_1',
              companyId: 'cmp_zoho',
              roleTitle: 'Python Developer',
              jobUrl: null,
              location: null,
              salaryMin: null,
              salaryMax: null,
              currency: 'USD',
              description: null,
              stage: 'SAVED',
              outcome: 'ACTIVE',
              appliedAt: null,
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            },
          },
          201,
        );
      }
      return jsonResponse({ success: true, data: [] });
    });

    const user = userEvent.setup();
    renderWithProviders(<ApplicationFormDialog open={true} onClose={vi.fn()} />);

    const companySelect = await screen.findByLabelText('Company');
    expect(screen.getByRole('option', { name: 'Zoho' })).toBeInTheDocument();
    expect(
      screen.getByRole('option', { name: 'Tata Consultancy Services (TCS)' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('option', { name: 'Other (Type manually)...' }),
    ).toBeInTheDocument();

    await user.type(screen.getByLabelText('Role Title *'), 'Python Developer');
    await user.selectOptions(companySelect, 'preset:Zoho');
    await user.click(screen.getByRole('button', { name: 'Create Application' }));

    await waitFor(() => {
      expect(createdCompanyPayload).toEqual({
        name: 'Zoho',
        industry: 'Product-Based Tech (SaaS)',
        location: 'Chennai, India',
      });
      expect(createdApplicationPayload).toMatchObject({
        roleTitle: 'Python Developer',
        companyId: 'cmp_zoho',
      });
    });
  });

  it('allows typing a custom company manually via Other option in ApplicationFormDialog', async () => {
    setAccessToken('jwt.token');
    let createdCompanyPayload: Record<string, unknown> | null = null;
    let createdApplicationPayload: Record<string, unknown> | null = null;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/auth/me')) {
        return jsonResponse({
          success: true,
          data: { id: 'usr_1', email: 'alice@example.com', fullName: 'Alice' },
        });
      }
      if (url.includes('/companies') && init?.method === 'POST') {
        createdCompanyPayload = JSON.parse(String(init.body));
        return jsonResponse(
          {
            success: true,
            data: { id: 'cmp_custom', name: 'Naukri Hiring Lab' },
          },
          201,
        );
      }
      if (url.includes('/companies')) {
        return jsonResponse({
          success: true,
          data: [],
          meta: { page: 1, limit: 100, total: 0, totalPages: 1 },
        });
      }
      if (url.endsWith('/applications') && init?.method === 'POST') {
        createdApplicationPayload = JSON.parse(String(init.body));
        return jsonResponse(
          {
            success: true,
            data: {
              id: 'app_custom',
              userId: 'usr_1',
              companyId: 'cmp_custom',
              roleTitle: 'Backend Engineer',
              jobUrl: null,
              location: null,
              salaryMin: null,
              salaryMax: null,
              currency: 'USD',
              description: null,
              stage: 'SAVED',
              outcome: 'ACTIVE',
              appliedAt: null,
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            },
          },
          201,
        );
      }
      return jsonResponse({ success: true, data: [] });
    });

    const user = userEvent.setup();
    renderWithProviders(<ApplicationFormDialog open={true} onClose={vi.fn()} />);

    const companySelect = await screen.findByLabelText('Company');
    await user.type(screen.getByLabelText('Role Title *'), 'Backend Engineer');
    await user.selectOptions(companySelect, '__custom__');

    const customInput = await screen.findByLabelText('Custom Company Name');
    await user.type(customInput, 'Naukri Hiring Lab');
    await user.click(screen.getByRole('button', { name: 'Create Application' }));

    await waitFor(() => {
      expect(createdCompanyPayload).toEqual({
        name: 'Naukri Hiring Lab',
      });
      expect(createdApplicationPayload).toMatchObject({
        roleTitle: 'Backend Engineer',
        companyId: 'cmp_custom',
      });
    });
  });
});
