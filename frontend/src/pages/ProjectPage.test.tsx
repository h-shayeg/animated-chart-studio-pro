import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { useAuthStore } from '../auth/store'
import type { ProjectDetail } from '../projects/api'
import { USER, jsonResponse, renderPage, sentBody, sentForm, stubApi } from '../test-utils'
import { ProjectPage } from './ProjectPage'

const DETAIL: ProjectDetail = {
  id: 'p1',
  name: 'Ni foam',
  description: 'Batch 3, calcined at 400 °C',
  created_at: '2026-12-06T08:00:00Z',
  updated_at: '2026-12-06T08:00:00Z',
  dataset_count: 1,
  analysis_count: 2,
  size_bytes: 2048,
  datasets: [
    {
      id: 'd1',
      project_id: 'p1',
      project_name: 'Ni foam',
      filename: 'si.csv',
      size_bytes: 1500,
      row_count: 3000,
      has_header: true,
      columns: [],
      created_at: '2026-12-06T08:00:00Z',
    },
  ],
  analyses: [
    {
      id: 'a1',
      project_id: 'p1',
      project_name: 'Ni foam',
      dataset_id: 'd1',
      dataset_filename: 'si.csv',
      tool: 'xrd',
      name: 'Silicon peaks',
      size_bytes: 400,
      created_at: '2026-12-06T08:00:00Z',
      updated_at: '2026-12-06T09:00:00Z',
    },
    {
      id: 'a2',
      project_id: 'p1',
      project_name: 'Ni foam',
      dataset_id: null,
      dataset_filename: null,
      tool: 'raman',
      name: 'Old bands',
      size_bytes: 148,
      created_at: '2026-12-06T08:00:00Z',
      updated_at: '2026-12-06T08:30:00Z',
    },
  ],
}

function show() {
  return renderPage(<ProjectPage />, '/projects/p1', '/projects/:id')
}

beforeEach(() => {
  useAuthStore.setState({ user: USER, status: 'signed-in' })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

it('sends a visitor to sign in and back to the project', () => {
  useAuthStore.setState({ user: null, status: 'anonymous' })
  show()

  expect(screen.getByTestId('location')).toHaveTextContent('/signin?next=%2Fprojects%2Fp1')
})

it('shows the project with its files and analyses', async () => {
  stubApi({ 'GET /api/v1/projects/p1': () => jsonResponse(DETAIL) })
  show()

  expect(await screen.findByRole('heading', { name: 'Ni foam' })).toBeInTheDocument()
  expect(screen.getByText('Batch 3, calcined at 400 °C')).toBeInTheDocument()
  expect(screen.getByText(/Files: 1 · Analyses: 2 · 2 KB/)).toBeInTheDocument()
  expect(screen.getByText('si.csv', { selector: 'span' }).closest('li')).toHaveTextContent(
    '3,000 rows · 1.5 KB',
  )
  expect(screen.getByRole('link', { name: 'Open in XRD' })).toHaveAttribute(
    'href',
    '/?file=d1&tool=xrd',
  )
  expect(screen.getByRole('link', { name: 'Open in Raman' })).toHaveAttribute(
    'href',
    '/?file=d1&tool=raman',
  )
  expect(screen.getByRole('link', { name: 'Download' })).toHaveAttribute(
    'href',
    '/api/v1/datasets/d1/file',
  )
  const links = screen.getAllByRole('link', { name: 'Open' })
  expect(links.map((link) => link.getAttribute('href'))).toEqual(['/?open=a1', '/?open=a2'])
  expect(screen.getByText('Silicon peaks').closest('li')).toHaveTextContent('XRD · of si.csv')
  expect(screen.getByText('Old bands').closest('li')).toHaveTextContent(
    'Raman · its file was deleted',
  )
})

it('says so when the project does not exist', async () => {
  stubApi({
    'GET /api/v1/projects/p1': () =>
      jsonResponse({ detail: { code: 'not_found', message: 'No.' } }, 404),
  })
  show()

  expect(await screen.findByRole('alert')).toHaveTextContent('This project was not found.')
})

it('renames the project and changes its notes', async () => {
  const fetchMock = stubApi({
    'GET /api/v1/projects/p1': () => jsonResponse(DETAIL),
    'PATCH /api/v1/projects/p1': () => jsonResponse(DETAIL),
  })
  show()

  fireEvent.click(await screen.findByRole('button', { name: 'Edit' }))
  fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Ni foam, batch 3' } })
  fireEvent.change(screen.getByLabelText('Notes'), { target: { value: '   ' } })
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))

  await waitFor(() =>
    expect(sentBody(fetchMock, 'PATCH /api/v1/projects/p1')).toEqual({
      name: 'Ni foam, batch 3',
      description: null,
    }),
  )
  expect(await screen.findByRole('heading', { name: 'Ni foam' })).toBeInTheDocument()
})

it('adds a file and shows the project again', async () => {
  const fetchMock = stubApi({
    'GET /api/v1/projects/p1': () => jsonResponse(DETAIL),
    'POST /api/v1/projects/p1/datasets': () => jsonResponse(DETAIL.datasets[0], 201),
  })
  show()

  fireEvent.click(await screen.findByLabelText('First row holds the column names'))
  fireEvent.change(screen.getByLabelText('Add a file'), {
    target: { files: [new File(['1 2\n'], 'raman.txt')] },
  })

  await waitFor(() =>
    expect(fetchMock.mock.calls.filter(([url]) => url === '/api/v1/projects/p1').length).toBe(2),
  )
  expect(sentForm(fetchMock, '/api/v1/projects/p1/datasets').get('header')).toBe('false')
})

it('explains a file that cannot be saved', async () => {
  stubApi({
    'GET /api/v1/projects/p1': () => jsonResponse(DETAIL),
    'POST /api/v1/projects/p1/datasets': () => jsonResponse({ detail: 'Unsupported file.' }, 422),
  })
  show()

  fireEvent.change(await screen.findByLabelText('Add a file'), {
    target: { files: [new File(['x'], 'photo.png')] },
  })

  expect(await screen.findByRole('alert')).toHaveTextContent('This file cannot be read.')
})

it('deletes a file only after asking', async () => {
  const fetchMock = stubApi({
    'GET /api/v1/projects/p1': () => jsonResponse(DETAIL),
    'DELETE /api/v1/datasets/d1': () => jsonResponse(null, 204),
  })
  show()

  const row = (await screen.findByText('si.csv', { selector: 'span' })).closest('li') as HTMLElement
  fireEvent.click(within(row).getByRole('button', { name: 'Delete' }))
  expect(within(row).getByText(/Analyses of it keep their saved results/)).toBeInTheDocument()
  fireEvent.click(within(row).getByRole('button', { name: 'Cancel' }))
  expect(fetchMock.mock.calls.some(([url]) => url === '/api/v1/datasets/d1')).toBe(false)

  fireEvent.click(within(row).getByRole('button', { name: 'Delete' }))
  fireEvent.click(within(row).getByRole('button', { name: 'Yes, delete' }))

  await waitFor(() =>
    expect(fetchMock.mock.calls.some(([url]) => url === '/api/v1/datasets/d1')).toBe(true),
  )
})

it('renames and deletes an analysis', async () => {
  const fetchMock = stubApi({
    'GET /api/v1/projects/p1': () => jsonResponse(DETAIL),
    'PATCH /api/v1/analyses/a1': () => jsonResponse(DETAIL.analyses[0]),
    'DELETE /api/v1/analyses/a2': () => jsonResponse(null, 204),
  })
  show()

  const first = (await screen.findByText('Silicon peaks')).closest('li') as HTMLElement
  fireEvent.click(within(first).getByRole('button', { name: 'Rename' }))
  fireEvent.change(within(first).getByLabelText('Rename'), { target: { value: 'Si (111)' } })
  fireEvent.click(within(first).getByRole('button', { name: 'Save' }))
  await waitFor(() =>
    expect(sentBody(fetchMock, 'PATCH /api/v1/analyses/a1')).toEqual({ name: 'Si (111)' }),
  )

  const second = screen.getByText('Old bands').closest('li') as HTMLElement
  fireEvent.click(within(second).getByRole('button', { name: 'Delete' }))
  fireEvent.click(within(second).getByRole('button', { name: 'Yes, delete' }))
  await waitFor(() =>
    expect(fetchMock.mock.calls.some(([url]) => url === '/api/v1/analyses/a2')).toBe(true),
  )
})

it('deletes the whole project and goes back to the list', async () => {
  stubApi({
    'GET /api/v1/projects/p1': () => jsonResponse(DETAIL),
    'DELETE /api/v1/projects/p1': () => jsonResponse(null, 204),
  })
  show()

  fireEvent.click(await screen.findByRole('button', { name: 'Delete project' }))
  expect(screen.getByText(/with all its files and analyses/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Yes, delete' }))

  expect(await screen.findByTestId('location')).toHaveTextContent('/projects')
})

it('explains a project that cannot be deleted', async () => {
  stubApi({
    'GET /api/v1/projects/p1': () => jsonResponse(DETAIL),
    'DELETE /api/v1/projects/p1': () => jsonResponse({ detail: 'x' }, 500),
  })
  show()

  fireEvent.click(await screen.findByRole('button', { name: 'Delete project' }))
  fireEvent.click(screen.getByRole('button', { name: 'Yes, delete' }))

  expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong')
})
