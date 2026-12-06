import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { useAuthStore } from '../auth/store'
import type { Project } from '../projects/api'
import type { SavedRef } from '../projects/saved'
import { USER, jsonResponse, renderPage, sentBody, sentForm, stubApi } from '../test-utils'
import { SaveWork } from './SaveWork'

const FILE = new File(['2theta,counts\n'], 'si.csv', { type: 'text/csv' })
const PROJECT: Project = {
  id: 'p1',
  name: 'Ni foam',
  description: null,
  created_at: '2026-12-06T08:00:00Z',
  updated_at: '2026-12-06T08:00:00Z',
  dataset_count: 0,
  analysis_count: 0,
  size_bytes: 0,
}
const ANALYSIS = { id: 'a1', name: 'si (XRD)', project_id: 'p1' }
const WORK = { settings: { version: 1, header: true }, result: { outcome: { raw: [1] } } }

function Harness({
  initial = null,
  file = FILE,
}: {
  initial?: SavedRef | null
  file?: File | null
}) {
  const [saved, setSaved] = useState<SavedRef | null>(initial)
  return (
    <SaveWork
      tool="xrd"
      file={file}
      header
      defaultName="si (XRD)"
      saved={saved}
      disabled={file === null && saved === null}
      collect={() => WORK}
      onSaved={setSaved}
    />
  )
}

// The Save button inside the dialog.
function confirm() {
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Save' }))
}

beforeEach(() => {
  useAuthStore.setState({ user: USER, status: 'signed-in' })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

it('asks a visitor to sign in first and comes back afterwards', () => {
  useAuthStore.setState({ user: null, status: 'anonymous' })
  renderPage(<Harness />, '/?tab=xrd', '/')

  expect(screen.getByRole('link', { name: 'Sign in to save' })).toHaveAttribute(
    'href',
    '/signin?next=%2F%3Ftab%3Dxrd',
  )
})

it('shows nothing while it is not known who is signed in', () => {
  useAuthStore.setState({ user: null, status: 'unknown' })
  renderPage(<Harness />, '/')

  expect(screen.queryByRole('button')).not.toBeInTheDocument()
})

it('cannot save before a file is open', () => {
  renderPage(<Harness file={null} />, '/')

  expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
})

it('saves into a new project: makes it, saves the file, then the analysis', async () => {
  const fetchMock = stubApi({
    'GET /api/v1/projects': () => jsonResponse([]),
    'POST /api/v1/projects': () => jsonResponse(PROJECT, 201),
    'POST /api/v1/projects/p1/datasets': () => jsonResponse({ id: 'd1' }, 201),
    'POST /api/v1/projects/p1/analyses': () => jsonResponse(ANALYSIS, 201),
  })
  renderPage(<Harness />, '/')

  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  const dialog = await screen.findByRole('dialog', { name: 'Save your work' })
  expect(await screen.findByLabelText('Project')).toHaveValue('new')
  fireEvent.change(screen.getByLabelText('Name of the new project'), {
    target: { value: ' Ni foam ' },
  })
  expect(screen.getByLabelText('Name of this analysis')).toHaveValue('si (XRD)')
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }))

  expect(await screen.findByRole('link', { name: 'Saved in Ni foam' })).toHaveAttribute(
    'href',
    '/projects/p1',
  )
  expect(dialog).not.toBeInTheDocument()
  expect(sentBody(fetchMock, 'POST /api/v1/projects')).toEqual({
    name: 'Ni foam',
    description: null,
  })
  expect((sentForm(fetchMock, '/api/v1/projects/p1/datasets').get('file') as File).name).toBe(
    'si.csv',
  )
  expect(sentBody(fetchMock, 'POST /api/v1/projects/p1/analyses')).toEqual({
    tool: 'xrd',
    name: 'si (XRD)',
    dataset_id: 'd1',
    ...WORK,
  })
})

it('offers the newest project first and needs no new name for it', async () => {
  stubApi({
    'GET /api/v1/projects': () => jsonResponse([PROJECT, { ...PROJECT, id: 'p2', name: 'Old' }]),
    'POST /api/v1/projects/p1/datasets': () => jsonResponse({ id: 'd1' }, 201),
    'POST /api/v1/projects/p1/analyses': () => jsonResponse(ANALYSIS, 201),
  })
  renderPage(<Harness />, '/')

  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  expect(await screen.findByLabelText('Project')).toHaveValue('p1')
  expect(screen.queryByLabelText('Name of the new project')).not.toBeInTheDocument()
  confirm()

  expect(await screen.findByText('Saved in Ni foam')).toBeInTheDocument()
})

it('does not save a file again that is already in the chosen project', async () => {
  const opened: SavedRef = {
    projectId: 'p1',
    projectName: 'Ni foam',
    datasetId: 'd9',
    analysisId: null,
    analysisName: null,
  }
  const fetchMock = stubApi({
    'GET /api/v1/projects': () => jsonResponse([PROJECT]),
    'POST /api/v1/projects/p1/analyses': () => jsonResponse(ANALYSIS, 201),
  })
  renderPage(<Harness initial={opened} />, '/')

  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  await screen.findByLabelText('Project')
  confirm()

  await screen.findByText('Saved in Ni foam')
  expect(sentBody(fetchMock, 'POST /api/v1/projects/p1/analyses')).toMatchObject({
    dataset_id: 'd9',
  })
})

it('saves over the same analysis once it is saved, or as a new one when asked', async () => {
  const saved: SavedRef = {
    projectId: 'p1',
    projectName: 'Ni foam',
    datasetId: 'd1',
    analysisId: 'a1',
    analysisName: 'si (XRD)',
  }
  const fetchMock = stubApi({
    'PATCH /api/v1/analyses/a1': () => jsonResponse(ANALYSIS),
    'GET /api/v1/projects': () => jsonResponse([PROJECT]),
  })
  renderPage(<Harness initial={saved} />, '/')

  fireEvent.click(screen.getByRole('button', { name: 'Save' }))

  await waitFor(() => expect(sentBody(fetchMock, 'PATCH /api/v1/analyses/a1')).toEqual(WORK))
  fireEvent.click(screen.getByRole('button', { name: 'Save as new' }))
  expect(await screen.findByRole('dialog')).toBeInTheDocument()
  fireEvent.keyDown(document, { key: 'Escape' })
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})

it('explains a full storage and points to the plans', async () => {
  stubApi({
    'GET /api/v1/projects': () => jsonResponse([PROJECT]),
    'POST /api/v1/projects/p1/datasets': () =>
      jsonResponse({ detail: { code: 'storage_full', message: 'Full.' } }, 403),
  })
  renderPage(<Harness />, '/')

  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  await screen.findByLabelText('Project')
  confirm()

  expect(await screen.findByRole('alert')).toHaveTextContent('The storage of your plan is full.')
  expect(screen.getByRole('link', { name: 'See the plans' })).toHaveAttribute('href', '/pricing')
  expect(screen.getByRole('dialog')).toBeInTheDocument()
})

it('explains a failed save over an analysis', async () => {
  const saved: SavedRef = {
    projectId: 'p1',
    projectName: 'Ni foam',
    datasetId: 'd1',
    analysisId: 'a1',
    analysisName: 'x',
  }
  stubApi({
    'PATCH /api/v1/analyses/a1': () =>
      jsonResponse({ detail: { code: 'tool_not_in_plan', message: 'No.' } }, 403),
  })
  renderPage(<Harness initial={saved} />, '/')

  fireEvent.click(screen.getByRole('button', { name: 'Save' }))

  expect(await screen.findByRole('alert')).toHaveTextContent('Your plan does not include this tool')
})

it('says so when the projects cannot be loaded', async () => {
  stubApi({ 'GET /api/v1/projects': () => jsonResponse({ detail: 'Sign in to continue.' }, 401) })
  renderPage(<Harness />, '/')

  fireEvent.click(screen.getByRole('button', { name: 'Save' }))

  expect(await screen.findByRole('alert')).toHaveTextContent('signed out')
})
