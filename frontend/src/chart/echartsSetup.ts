import { BarChart, CustomChart, LineChart, PieChart, ScatterChart } from 'echarts/charts'
import {
  DataZoomComponent,
  GridComponent,
  LegendComponent,
  MarkAreaComponent,
  TitleComponent,
  TooltipComponent,
  VisualMapComponent,
} from 'echarts/components'
import * as echarts from 'echarts/core'
import { LabelLayout } from 'echarts/features'
import { CanvasRenderer } from 'echarts/renderers'

import type { ChartOption } from './buildOption'

echarts.use([
  BarChart,
  CustomChart,
  LineChart,
  PieChart,
  ScatterChart,
  DataZoomComponent,
  GridComponent,
  LegendComponent,
  // Shades a range of the x axis, such as the excitation light of a PL spectrum.
  MarkAreaComponent,
  TitleComponent,
  TooltipComponent,
  VisualMapComponent,
  // Lets a series hide the labels that would fall on top of each other.
  LabelLayout,
  CanvasRenderer,
])

export { echarts }

export type ECharts = echarts.ECharts

type EChartsOption = Parameters<echarts.ECharts['setOption']>[0]

// The option is assembled from plain objects, so it is cast to the library type once, here.
export function toEChartsOption(option: ChartOption): EChartsOption {
  return option as unknown as EChartsOption
}
