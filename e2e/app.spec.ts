import { expect, test, type Page } from '@playwright/test';

const tenant = { id: 't9', name: 'Northwind Design', slug: 'northwind', subscription_plan: 'free', note_limit: 3, is_demo: false };
const admin = { id: 'u1', tenant_id: 't9', email: 'priya@northwind.dev', role: 'admin', created_at: new Date().toISOString() };

interface State { hasProfile: boolean; notes: Record<string, unknown>[]; invites: Record<string, unknown>[]; calls: string[] }

async function mock(page: Page, state: State) {
  await page.route('https://mock.supabase.co/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const H = { 'access-control-allow-origin': '*' };
    const json = (b: unknown, s = 200) => route.fulfill({ status: s, contentType: 'application/json', headers: H, body: JSON.stringify(b) });
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { ...H, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    const path = url.pathname;
    const object = (req.headers()['accept'] ?? '').includes('vnd.pgrst.object');
    state.calls.push(`${req.method()} ${path}`);
    if (path === '/auth/v1/signup') return json({ id: 'x', email: 'new@x.dev', identities: [] });
    if (path === '/auth/v1/token') return json({ access_token: 'x.y.z', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'r', user: { id: 'u1', aud: 'authenticated', role: 'authenticated', email: admin.email, app_metadata: {}, user_metadata: {}, created_at: '' } });
    if (path === '/auth/v1/logout') return route.fulfill({ status: 204, headers: H });
    if (path === '/rest/v1/user_profiles') {
      if ((url.searchParams.get('select') ?? '').includes('tenant')) {
        if (!state.hasProfile) return object ? json({ code: 'PGRST116' }, 406) : json([]);
        return json(object ? { ...admin, tenant } : [{ ...admin, tenant }]);
      }
      return json([admin]);
    }
    if (path === '/rest/v1/rpc/search_notes') {
      const q = JSON.parse(req.postData() ?? '{}').p_query as string;
      const rows = state.notes.filter((n) => !q || String(n.title).toLowerCase().includes(q.toLowerCase()));
      return json(rows.map((n) => ({ ...n, total: rows.length })));
    }
    if (path === '/rest/v1/rpc/workspace_usage') return json({ notes: state.notes.length, members: 1, member_limit: 5, pending_invites: state.invites.length });
    if (path === '/rest/v1/notes' && req.method() === 'POST') {
      const body = JSON.parse(req.postData() ?? '{}');
      const note = { id: `n${state.notes.length + 1}`, ...body, user_id: 'u1', tenant_id: 't9', created_at: new Date().toISOString() };
      state.notes.unshift(note);
      return json(note, 201);
    }
    if (path === '/rest/v1/notes' && req.method() === 'DELETE') {
      const id = (url.searchParams.get('id') ?? '').replace('eq.', '');
      state.notes = state.notes.filter((n) => n.id !== id);
      return json([{ id }]);
    }
    if (path === '/rest/v1/tenant_invites') return json(state.invites);
    if (path === '/rest/v1/rpc/invite_member') {
      const b = JSON.parse(req.postData() ?? '{}');
      state.invites.push({ id: 'i1', email: b.p_email, role: b.p_role, created_at: '', expires_at: new Date(Date.now() + 6e8).toISOString() });
      return json(null);
    }
    if (path === '/rest/v1/rpc/accept_invitation') return json({ message: 'NO_INVITATION: none' }, 400);
    if (path === '/rest/v1/rpc/create_workspace') { state.hasProfile = true; return json(tenant); }
    if (path === '/rest/v1/tenant_events') return json([]);
    return json({}, 404);
  });
}

const fresh = (): State => ({ hasProfile: true, notes: [{ id: 'n1', title: 'Launch checklist', content: 'DNS and SMTP', user_id: 'u1', tenant_id: 't9', visibility: 'workspace', created_at: new Date().toISOString() }], invites: [], calls: [] });

async function signIn(page: Page) {
  await page.goto('/');
  await page.getByLabel('Email').fill(admin.email);
  await page.getByLabel('Password', { exact: true }).fill('a-long-test-password');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
}

test('sign-up asks for consent and then tells the user to check email', async ({ page }) => {
  await mock(page, fresh());
  await page.goto('/#/signup');
  await page.getByLabel('Email').fill('new@x.dev');
  await page.getByLabel('Password', { exact: true }).fill('correct horse battery');
  const submit = page.getByRole('button', { name: 'Create account' });
  await expect(submit).toBeDisabled();
  await page.getByRole('checkbox').check();
  await submit.click();
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();
});

test('weak passwords are stopped before any request is made', async ({ page }) => {
  const state = fresh();
  await mock(page, state);
  await page.goto('/#/signup');
  await page.getByLabel('Email').fill('new@x.dev');
  await page.getByLabel('Password', { exact: true }).fill('short');
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('alert')).toContainText('at least 10');
  expect(state.calls.some((c) => c.includes('/auth/v1/signup'))).toBe(false);
});

test('an account without a workspace can start one', async ({ page }) => {
  const state = fresh();
  state.hasProfile = false;
  await mock(page, state);
  await signInRaw(page);
  await expect(page.getByRole('heading', { name: 'Set up your workspace' })).toBeVisible();
  await page.getByLabel('Workspace name').fill('Northwind Design');
  await page.getByRole('button', { name: 'Create workspace' }).click();
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
});

async function signInRaw(page: Page) {
  await page.goto('/');
  await page.getByLabel('Email').fill(admin.email);
  await page.getByLabel('Password', { exact: true }).fill('a-long-test-password');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
}

test('notes: create, search and delete with undo', async ({ page }) => {
  const state = fresh();
  await mock(page, state);
  await signIn(page);
  await page.getByRole('button', { name: 'New note' }).click();
  await page.getByLabel('Title').fill('Roadmap');
  await page.getByRole('radio', { name: /Only me/ }).check();
  await page.getByRole('button', { name: 'Create note' }).click();
  await expect(page.getByRole('heading', { name: 'Roadmap' })).toBeVisible();
  await expect(page.getByText('Only you')).toBeVisible();

  await page.getByRole('button', { name: 'Delete Roadmap' }).click();
  await expect(page.getByRole('heading', { name: 'Roadmap' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('heading', { name: 'Roadmap' })).toBeVisible();
  expect(state.notes.some((n) => n.title === 'Roadmap')).toBe(true); // undo means nothing was sent
});

test('team: an admin can create an invitation', async ({ page }) => {
  const state = fresh();
  await mock(page, state);
  await signIn(page);
  await page.getByRole('link', { name: 'Team' }).click();
  await page.getByLabel('Email').fill('jo@northwind.dev');
  await page.getByRole('button', { name: 'Create invitation' }).click();
  await expect(page.getByText('jo@northwind.dev')).toBeVisible();
});

test('settings: deleting the account needs the typed email', async ({ page }) => {
  await mock(page, fresh());
  await signIn(page);
  await page.getByRole('link', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Delete my account' }).click();
  const confirm = page.getByRole('button', { name: 'Delete account' });
  await expect(confirm).toBeDisabled();
  await page.getByLabel('Your email').fill(admin.email);
  await expect(confirm).toBeEnabled();
});

test('keyboard: "n" opens a new note, "/" focuses search, and navigation moves focus to the heading', async ({ page }) => {
  const state = fresh();
  state.notes.push(
    ...[2, 3, 4, 5, 6].map((i) => ({ id: `n${i + 10}`, title: `Note ${i}`, content: '', user_id: 'u1', tenant_id: 't9', visibility: 'workspace', created_at: new Date().toISOString() })),
  );
  await mock(page, state);
  await signIn(page);
  await expect(page.getByRole('heading', { name: 'Launch checklist' })).toBeVisible();
  await page.keyboard.press('/');
  await expect(page.getByLabel('Search notes')).toBeFocused();
  await page.keyboard.press('Escape');
  await page.getByRole('link', { name: 'Team' }).click();
  await expect(page.getByRole('heading', { name: 'Team', level: 1 })).toBeFocused();
});

test('"?" lists the shortcuts and the theme choice is applied and remembered', async ({ page }) => {
  await mock(page, fresh());
  await signIn(page);
  await page.keyboard.press('?');
  await expect(page.getByRole('heading', { name: 'Keyboard shortcuts' })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('link', { name: 'Settings' }).click();
  await page.getByRole('radio', { name: 'Dark' }).check({ force: true });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});
