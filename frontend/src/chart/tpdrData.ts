import type { TpdrMode } from '../api'
import type { ThermalColumns } from './thermalData'

// The columns of a TPD or TPR run are those of a thermal analysis: a temperature and a signal.
export type TpdrColumns = ThermalColumns

export {
  MIN_POINTS,
  checkThermalData as checkTpdrData,
  guessTemperatureUnit,
  guessThermalColumns as guessTpdrColumns,
} from './thermalData'

// TPD or TPR from the file's name ("NH3-TPD", "h2_tpr"), else as it was.
export function guessTpdrMode(filename: string, current: TpdrMode): TpdrMode {
  if (/tpd/i.test(filename)) return 'tpd'
  if (/tpr/i.test(filename)) return 'tpr'
  return current
}
