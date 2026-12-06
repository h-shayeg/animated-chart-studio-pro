import { fireEvent, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { useAuthStore } from '../auth/store'
import i18n, { applyLanguage } from '../i18n'
import type { Project, SavedAnalysis, Usage } from '../projects/api'
import { USER, jsonResponse, renderPage, sentBody, stubApi } from '../test-utils'
import { ProjectsPage } from './ProjectsPage'

const MB = 1024 * 1024

const USAGE: Usage = {
  projects: 2,
  storage_bytes: 3 * MB,
  max_projects: 3,
  max_storage_bytes: 50 * MB,
}

const PROJECT: Project = {
  id: 'p1',
  name: 'Ni foam',
  description: null,
  created_at: '2026-12-06T08:00:00Z',
  updated_at: '2026-12-06T08:00:00Z',
  dataset_count: 2,
  analysis_count: 3,
  size_bytes: 1.5 * MB,
}

const RECENT: SavedAnalysis = {
  id: 'a1',
  project_id: 'p1',
  project_name: 'Ni foam',
  dataset_id: 'd1',
  dataset_filename: 'si.csv',
  tool: 'raman',
  name: 'Graphene bands',
  size_bytes: 900,
  created_at: '2026-12-06T08:00:00Z',
  updated_at: '2026-12-06T09:30:00Z',
}

function stubPage(
  overrides: { usage?: Usage; projects?: Project[]; recent?: SavedAnalysis[] } = {},
) {
  return {
    'GET /api/v1/usage': () => jsonResponse(overrides.usage ?? USAGE),
    'GET /api/v1/projects': () => jsonResponse(overrides.projects ?? [PROJECT]),
    'GET /api/v1/analyses?limit=10': () => jsonResponse(overrides.recent ?? [RECENT]),
  }
}

beforeEach(() => {
  useAuthStore.setState({ user: USER, status: 'signed-in' })
})

afterEach(async () => {
  vi.unstubAllGlobals()
  await i18n.changeLanguage('en')
  applyLanguage('en')
})

it('sends a visitor to sign in and back here', () => {
  useAuthStore.setState({ user: null, status: 'anonymous' })
  renderPage(<ProjectsPage />, '/projects')

  expect(screen.getByTestId('location')).toHaveTextContent('/signin?next=%2Fprojects')
})

it('lists the projects, the room left in the plan and the recent work', async () => {
  stubApi(stubPage())
  renderPage(<ProjectsPage />, '/projects')

  expect(await screen.findByRole('link', { name: 'Ni foam' })).toHaveAttribute(
    'href',
    '/projects/p1',
  )
  expect(screen.getByText('Files: 2 · Analyses: 3 · 1.5 MB')).toBeInTheDocument()
  expect(screen.getByRole('meter', { name: 'Projects: 2 of 3' })).toHaveAttribute(
    'aria-valuenow',
    '67',
  )
  expect(screen.getByRole('meter', { name: 'Storage: 3 MB of 50 MB' })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Graphene bands' })).toHaveAttribute('href', '/?open=a1')
  expect(screen.getByRole('link', { name: 'Graphene bands' }).closest('li')).toHaveTextContent(
    'Raman · Ni foam',
  )
  expect(screen.queryByText(/reached a limit/)).not.toBeInTheDocument()
})

it('tells a new account what to do and shows no limit for an unlimited plan', async () => {
  stubApi(
    stubPage({
      projects: [],
      recent: [],
      usage: { projects: 0, storage_bytes: 0, max_projects: null, max_storage_bytes: null },
    }),
  )
  renderPage(<ProjectsPage />, '/projects')

  expect(await screen.findByText(/No projects yet/)).toBeInTheDocument()
  expect(screen.getByText('Nothing is saved yet.')).toBeInTheDocument()
  expect(screen.getByRole('meter', { name: 'Projects: 0 (no limit)' })).toBeInTheDocument()
  expect(screen.getByRole('meter', { name: 'Storage: 0 bytes (no limit)' })).toBeInTheDocument()
})

it('points to the plans when a limit is reached', async () => {
  stubApi(stubPage({ usage: { ...USAGE, projects: 3 } }))
  renderPage(<ProjectsPage />, '/projects')

  expect(await screen.findByText(/You have reached a limit of your plan/)).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'See the plans' })).toHaveAttribute('href', '/pricing')
})

it('makes a project and opens it', async () => {
  const fetchMock = stubApi({
    ...stubPage(),
    'POST /api/v1/projects': () => jsonResponse({ ...PROJECT, id: 'p7', name: 'Cu foam' }, 201),
  })
  renderPage(<ProjectsPage />, '/projects')

  const name = await screen.findByLabelText('Name of a new project')
  expect(screen.getByRole('button', { name: 'Make project' })).toBeDisabled()
  fireEvent.change(name, { target: { value: '  Cu foam ' } })
  fireEvent.click(screen.getByRole('button', { name: 'Make project' }))

  expect(await screen.findByTestId('location')).toHaveTextContent('/projects/p7')
  expect(sentBody(fetchMock, 'POST /api/v1/projects')).toEqual({
    name: 'Cu foam',
    description: null,
  })
})

it('explains why a project cannot be made', async () => {
  stubApi({
    ...stubPage(),
    'POST /api/v1/projects': () =>
      jsonResponse({ detail: { code: 'project_limit', message: 'Limit.' } }, 403),
  })
  renderPage(<ProjectsPage />, '/projects')

  fireEvent.change(await screen.findByLabelText('Name of a new project'), {
    target: { value: 'Fourth' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Make project' }))

  expect(await screen.findByRole('alert')).toHaveTextContent('Your plan cannot keep more projects.')
})

it('says so when the projects cannot be loaded', async () => {
  stubApi({ ...stubPage(), 'GET /api/v1/usage': () => jsonResponse({ detail: 'x' }, 500) })
  renderPage(<ProjectsPage />, '/projects')

  expect(await screen.findByRole('alert')).toHaveTextContent('could not be loaded')
})

it('speaks Persian, with Persian digits', async () => {
  await i18n.changeLanguage('fa')
  stubApi(stubPage())
  renderPage(<ProjectsPage />, '/projects')

  expect(await screen.findByRole('heading', { name: 'پروژه‌های من' })).toBeInTheDocument()
  expect(screen.getByRole('meter', { name: 'پروژه‌ها: ۲ از ۳' })).toBeInTheDocument()
  expect(screen.getByText('فایل‌ها: ۲ · تحلیل‌ها: ۳ · ۱٫۵ مگابایت')).toBeInTheDocument()
})
