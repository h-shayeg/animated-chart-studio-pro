import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import type { Dataset } from '../../api'
import { jsonResponse, stubApi } from '../../test-utils'
import { FieldInputs } from './controls'
import {
  SpectrumWorkspace,
  type ResultsProps,
  type SettingsProps,
  type SpectrumTool,
} from './SpectrumWorkspace'

// A made-up tool, to pin down what the workspace asks of every tool and what it gives back.

type Field = 'prominence'

interface Result {
  x: number[]
  peaks: { position: number }[]
}

const DATASET: Dataset = {
  filename: 'sample.csv',
  rows: 3,
  columns: [
    { name: 'wavenumber', kind: 'numeric', missing: 0 },
    { name: 'counts', kind: 'numeric', missing: 0 },
  ],
  data: [
    { wavenumber: 300, counts: 5 },
    { wavenumber: 100, counts: 1 },
    { wavenumber: 200, counts: 9 },
  ],
}

function Settings({ values, setField }: SettingsProps<{ fast: boolean }, Field>) {
  return (
    <FieldInputs
      tool="xrd"
      fields={[{ id: 'prominence', step: '1' }]}
      values={values}
      onChange={setField}
    />
  )
}

function Results({ outcome, csvName, pictureName, identification }: ResultsProps<Result, string>) {
  return (
    <p data-testid="results">
      {outcome.result.peaks.length} peaks, raw {outcome.raw.join(' ')}, {csvName}, {pictureName},
      identified as {identification ?? 'nothing'}
    </p>
  )
}

function makeTool(problems: string[] = []) {
  const tool: SpectrumTool<
    { x: string; intensity: string },
    { fast: boolean },
    Field,
    { prominence: number },
    Result,
    string
  > = {
    id: 'xrd',
    label: 'Test',
    accent: 'indigo',
    xColumn: 'x',
    text: {
      xColumn: 'xrd.angleColumn',
      intensityColumn: 'xrd.intensityColumn',
      problems: 'spectra.problems',
      empty: 'spectra.empty',
    },
    minPoints: 30,
    guessColumns: () => ({ x: 'wavenumber', intensity: 'counts' }),
    checkData: () => problems,
    restoreSettings: () => ({
      columns: null,
      choices: { fast: true },
      values: { prominence: '3' },
    }),
    settings: (state, header) => ({ header, ...state }),
    restoreResult: () => null,
    readOptions: (values) => {
      const prominence = Number(values.prominence)
      return values.prominence.trim() !== '' && Number.isFinite(prominence) ? { prominence } : null
    },
    readTolerance: () => 0.5,
    analyze: vi.fn(async (x: number[]) => ({ x, peaks: [{ position: 200 }] })),
    xValues: (result) => result.x,
    identify: vi.fn(async () => 'quartz'),
    Settings,
    Results,
  }
  return tool
}

function chooseFile() {
  const file = new File(['x'], 'sample.csv', { type: 'text/csv' })
  fireEvent.change(screen.getByLabelText('Data file'), { target: { files: [file] } })
}

afterEach(() => {
  vi.unstubAllGlobals()
})

it('analyses a file at once with the tool, sorted by x, then identifies its peaks', async () => {
  stubApi({ 'POST /api/v1/datasets/parse': () => jsonResponse(DATASET) })
  const tool = makeTool()
  render(<SpectrumWorkspace tool={tool} />)

  chooseFile()

  expect(await screen.findByTestId('results')).toHaveTextContent(
    '1 peaks, raw 1 9 5, sample-xrd-peaks.csv, sample-xrd, identified as quartz',
  )
  expect(tool.analyze).toHaveBeenCalledWith([100, 200, 300], [1, 9, 5], { prominence: 3 })
  expect(tool.identify).toHaveBeenCalledWith(
    { x: [100, 200, 300], peaks: [{ position: 200 }] },
    { prominence: 3 },
    [100, 300],
    0.5,
  )
})

it('says so, and runs nothing, when a setting is not a number', async () => {
  stubApi({ 'POST /api/v1/datasets/parse': () => jsonResponse(DATASET) })
  const tool = makeTool()
  render(<SpectrumWorkspace tool={tool} />)
  chooseFile()
  await screen.findByTestId('results')

  fireEvent.change(screen.getByLabelText('Smallest peak height (% of the tallest)'), {
    target: { value: '' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Analyze' }))

  expect(await screen.findByText('One of the fields is not a valid number.')).toBeInTheDocument()
  expect(tool.analyze).toHaveBeenCalledTimes(1)
  expect(screen.queryByTestId('results')).not.toBeInTheDocument()
})

it("lists the tool's own problems with the data and does not analyse it", async () => {
  stubApi({ 'POST /api/v1/datasets/parse': () => jsonResponse(DATASET) })
  const tool = makeTool(['points'])
  render(<SpectrumWorkspace tool={tool} />)

  chooseFile()

  expect(await screen.findByText(/at least 30 valid points/)).toBeInTheDocument()
  expect(tool.analyze).not.toHaveBeenCalled()
  expect(screen.getByRole('button', { name: 'Analyze' })).toBeDisabled()
})
